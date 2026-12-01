import * as THREE from 'three/webgpu';
import { Fn, max, min, mix, passTexture, texture, uniform, uv, vec2, vec4 } from 'three/tsl';

/** hair-shading-v6 : accumulation locale, sans jitter de caméra ni baisse de résolution des mèches. */
export const HAIR_TEMPORAL = {
  model: 'hair-shading-v6',
  history: 0.85,
  maxStep: 0.1,
  shadowSize: 512,
  shadowSamples: 512,
} as const;

/** Une vue modifiée, une pause, un saut temporel ou une nouvelle coiffure repartent de l'image courante. */
export class HairTemporalState {
  private previous: { key: string; seconds: number; view: number[] } | null = null;
  reset() {
    this.previous = null;
  }
  step(key: string, seconds: number, view: readonly number[]) {
    const p = this.previous,
      delta = p ? seconds - p.seconds : 0;
    const valid =
      p &&
      p.key === key &&
      delta > 0 &&
      delta <= HAIR_TEMPORAL.maxStep &&
      view.length === p.view.length &&
      view.every((v, i) => v === p.view[i]);
    this.previous = { key, seconds, view: [...view] };
    // Même durée de mémoire à 30, 60 ou 120 Hz ; pas de longue traînée sous charge.
    return valid ? HAIR_TEMPORAL.history ** (delta * 60) : 0;
  }
}

/** Historique HDR borné aux pixels de cheveux présents dans les deux images.
 * Le voisinage courant borne la couleur passée : aucune rémanence hors de la mèche.
 * Les autres surfaces sont recopiées sans filtrage. Deux cibles échangées, aucune relecture CPU. */
export class HairTemporalNode extends THREE.TempNode<'vec4'> {
  static get type() {
    return 'HairTemporalNode';
  }
  private write = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private history = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  protected old = texture(this.history.texture);
  private result = passTexture(this as unknown as THREE.PassNode, this.write.texture);
  private material = new THREE.NodeMaterial();
  private quad = new THREE.QuadMesh(this.material);
  private size = new THREE.Vector2();
  protected inverseSize = uniform(new THREE.Vector2(1, 1));
  readonly weight = uniform(0);
  private fresh = true;
  constructor(
    protected beauty: THREE.TextureNode,
    protected mask: THREE.TextureNode,
  ) {
    super('vec4');
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;
  }
  reset() {
    this.fresh = true;
  }
  updateBefore(frame: THREE.NodeFrame) {
    const renderer = frame.renderer!;
    renderer.getDrawingBufferSize(this.size);
    if (this.write.width !== this.size.x || this.write.height !== this.size.y) {
      this.write.setSize(this.size.x, this.size.y);
      this.history.setSize(this.size.x, this.size.y);
      this.fresh = true;
    }
    this.inverseSize.value.set(1 / this.size.x, 1 / this.size.y);
    const weight = this.weight.value;
    if (this.fresh) this.weight.value = 0;
    this.result.value = this.write.texture;
    this.old.value = this.history.texture;
    const state = THREE.RendererUtils.resetRendererState(
      renderer,
      {} as Parameters<typeof THREE.RendererUtils.resetRendererState>[1],
    );
    try {
      renderer.setRenderTarget(this.write);
      this.quad.render(renderer);
    } finally {
      THREE.RendererUtils.restoreRendererState(renderer, state);
      this.weight.value = weight;
    }
    [this.write, this.history] = [this.history, this.write];
    this.fresh = false;
    return undefined;
  }
  protected resolve() {
    return Fn(() => {
      const at = uv(),
        current = this.beauty.sample(at).rgb.toVar(),
        previous = this.old.sample(at).toVar();
      const lo = current.toVar(),
        hi = current.toVar();
      for (const [x, y] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const neighbour = this.beauty.sample(at.add(vec2(x!, y!).mul(this.inverseSize))).rgb;
        lo.assign(min(lo, neighbour));
        hi.assign(max(hi, neighbour));
      }
      const mask = this.mask.sample(at).r.clamp();
      const history = previous.rgb.clamp(lo, hi);
      // Le masque sélectionne les cheveux : leur couleur contient déjà la couverture MSAA.
      // La multiplier une seconde fois par 1/4 sous-filtrait précisément les fibres les plus fines.
      const present = min(mask, previous.a).greaterThan(0).select(1, 0);
      return vec4(mix(current, history, this.weight.mul(present)), mask);
    })();
  }
  setup(builder: THREE.NodeBuilder) {
    this.material.fragmentNode = this.resolve();
    const properties = (
      builder as unknown as { getNodeProperties(node: THREE.Node): Record<string, unknown> }
    ).getNodeProperties(this);
    properties.beauty = this.beauty;
    properties.mask = this.mask;
    return this.result;
  }
  dispose() {
    super.dispose();
    this.write.dispose();
    this.history.dispose();
    this.material.dispose();
  }
}
