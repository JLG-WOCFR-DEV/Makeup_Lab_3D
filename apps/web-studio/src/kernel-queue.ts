import type * as THREE from 'three/webgpu';

/**
 * kernel-queue-v1 : un même noyau lancé des centaines de fois de suite, avec des réglages différents, en un seul envoi.
 *
 * `renderer.compute()` ouvre et ferme une commande par lancement : c'est là que passait l'essentiel du temps d'un tracé
 * guidé, pas dans le calcul. Ici chaque lancement garde son programme, son pipeline et ses réglages, au bit près ; seuls
 * les réglages sont rangés côte à côte dans un tampon, et les lancements partagent la même passe. WebGPU exécute les
 * lancements d'une passe dans l'ordre et chacun voit ce que le précédent a écrit.
 *
 * Ne jamais fondre les empreintes dans une boucle du programme : le compilateur réordonne alors les calculs et les
 * anciens gestes ne se rejouent plus au bit près (essai du 29 décembre 2026).
 */
const SLOTS = 512,
  /** `GPUBufferUsage.UNIFORM | COPY_DST` : ces noms ne sont pas déclarés pour TypeScript ici. */
  UNIFORM_COPY_DST = 0x40 | 0x8;

interface Binding {
  isUniformBuffer?: boolean;
  isStorageBuffer?: boolean;
  attribute: object;
  buffer: Float32Array;
  update(): boolean;
  clearUpdateRanges(): void;
}
/** Ce que Three garde pour un noyau ; lu, jamais modifié. */
interface Internals {
  backend: {
    device: GPUDevice;
    get(key: object): { buffer?: GPUBuffer; pipeline?: GPUComputePipeline };
    updateBinding(binding: Binding): void;
  };
  _nodes?: { updateForCompute(kernel: THREE.ComputeNode): void };
  _bindings?: { getForCompute(kernel: THREE.ComputeNode): { bindings: Binding[] }[] };
  _pipelines?: { getForCompute(kernel: THREE.ComputeNode, bindings: unknown): object };
}
interface Prepared {
  kernel: THREE.ComputeNode;
  pipeline: GPUComputePipeline;
  uniforms: Binding;
  stride: number;
  ring: GPUBuffer;
  staging: Float32Array<ArrayBuffer>;
  /** Un groupe par place du tampon, créé à sa première utilisation. */
  groups: GPUBindGroup[];
  storage: GPUBuffer[];
}

export class KernelQueue {
  private prepared = new Map<THREE.ComputeNode, Prepared | null>();
  private open: Prepared | null = null;
  private sizes: number[] = [];
  private running = false;
  /** Lancements partis en groupe depuis l'ouverture ; lu par les contrôles. */
  grouped = 0;
  /** À `false`, un envoi par lancement comme avant : la référence des contrôles. */
  enabled = true;
  constructor(private renderer: THREE.WebGPURenderer) {}

  /** Regroupe les lancements demandés par `work` ; tout est parti quand la fonction rend la main. */
  run(work: () => void) {
    this.running = this.enabled;
    try {
      work();
    } finally {
      this.running = false;
      this.flush();
      this.open = null;
    }
  }
  /** Lance `kernel` avec les réglages du moment. Le premier d'une suite passe par Three, qui met tout à jour. */
  compute(kernel: THREE.ComputeNode) {
    if (this.open?.kernel === kernel) return this.add(this.open, kernel.count as number);
    this.flush();
    this.renderer.compute(kernel);
    this.open = this.running ? this.prepare(kernel) : null;
  }
  private add(open: Prepared, count: number) {
    // Three tient lui-même certains réglages, dont le nombre de cellules lancées : sans cet appel, il resterait à celui
    // du lancement précédent et les dernières cellules seraient sautées.
    (this.renderer as unknown as Internals)._nodes!.updateForCompute(open.kernel);
    open.uniforms.update();
    open.staging.set(open.uniforms.buffer, this.sizes.length * open.stride);
    this.sizes.push(count);
    if (this.sizes.length === SLOTS) this.flush();
  }
  private flush() {
    const { open, sizes } = this;
    if (!open || !sizes.length) return;
    const { backend } = this.renderer as unknown as Internals,
      { device } = backend;
    device.queue.writeBuffer(open.ring, 0, open.staging, 0, sizes.length * open.stride);
    const encoder = device.createCommandEncoder(),
      pass = encoder.beginComputePass(),
      most = device.limits.maxComputeWorkgroupsPerDimension,
      size = (open.kernel.workgroupSize as number[]).reduce((product, side) => product * side, 1);
    pass.setPipeline(open.pipeline);
    sizes.forEach((count, slot) => {
      // Même découpage que Three : une rangée de groupes, repliée au-delà de la limite de la carte.
      const wanted = Math.ceil(count / size);
      pass.setBindGroup(0, (open.groups[slot] ??= this.groupAt(open, slot)));
      pass.dispatchWorkgroups(Math.min(wanted, most), Math.ceil(wanted / most));
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
    this.grouped += sizes.length;
    sizes.length = 0;
    // Three croit ses propres réglages à jour : son tampon reçoit les derniers.
    open.uniforms.clearUpdateRanges();
    backend.updateBinding(open.uniforms);
  }
  private groupAt(open: Prepared, slot: number) {
    const { backend, _bindings } = this.renderer as unknown as Internals;
    return backend.device.createBindGroup({
      layout: open.pipeline.getBindGroupLayout(0),
      entries: _bindings!.getForCompute(open.kernel)[0]!.bindings.map((entry, binding) => ({
        binding,
        resource:
          entry === open.uniforms
            ? { buffer: open.ring, offset: slot * open.stride * 4, size: open.uniforms.buffer.byteLength }
            : { buffer: backend.get(entry.attribute).buffer! },
      })),
    });
  }
  /** `null` si le noyau n'a pas la forme attendue : ses lancements partent alors un par un, sans autre effet. */
  private prepare(kernel: THREE.ComputeNode): Prepared | null {
    const known = this.prepared.get(kernel);
    if (known === null) return null;
    const { backend, _nodes, _bindings, _pipelines } = this.renderer as unknown as Internals,
      groups = _bindings?.getForCompute?.(kernel),
      entries = groups?.length === 1 ? groups[0]!.bindings : [],
      uniforms = entries.filter(entry => entry.isUniformBuffer),
      stored = entries.filter(entry => entry.isStorageBuffer),
      storage = stored.map(entry => backend.get(entry.attribute).buffer!);
    if (known && known.uniforms === uniforms[0] && storage.every((buffer, i) => buffer === known.storage[i]))
      return known;
    known?.ring.destroy();
    const pipeline = groups && _nodes && _pipelines && backend.get(_pipelines.getForCompute(kernel, groups)).pipeline;
    if (!pipeline || uniforms.length !== 1 || stored.length + 1 !== entries.length || !storage.every(Boolean)) {
      this.prepared.set(kernel, null);
      return null;
    }
    const { device } = backend,
      align = device.limits.minUniformBufferOffsetAlignment,
      stride = (Math.ceil(uniforms[0]!.buffer.byteLength / align) * align) / 4;
    const made: Prepared = {
      kernel,
      pipeline,
      uniforms: uniforms[0]!,
      stride,
      ring: device.createBuffer({
        size: SLOTS * stride * 4,
        usage: UNIFORM_COPY_DST,
      }),
      staging: new Float32Array(SLOTS * stride),
      groups: [],
      storage,
    };
    this.prepared.set(kernel, made);
    return made;
  }
  dispose() {
    for (const entry of this.prepared.values()) entry?.ring.destroy();
    this.prepared.clear();
    this.open = null;
  }
}
