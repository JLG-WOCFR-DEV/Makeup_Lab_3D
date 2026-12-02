import * as THREE from 'three/webgpu';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  CATALOG,
  createStudyLook,
  interactiveGroomingLook,
  kitFrom,
  setLookFlow,
  type CanonicalUV,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { buildMask, regionGrid, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { cpuGroomCoating, gpuGroomCoating } from '../apps/web-studio/src/groom-coating';
import { GroomSystem } from '../apps/web-studio/src/groom-system';
import { StrandGroom } from '../apps/web-studio/src/strand-groom';
import { FiberReconstruction } from '../apps/web-studio/src/fiber-reconstruction';
import { FiberInteractions } from '../apps/web-studio/src/fiber-interactions';
import { cardComponents } from '../apps/web-studio/src/fiber-groom';
import { browPath } from '../tests/brow-cosmetics-fixture';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';
const sameBits = (a: Float32Array, b: Float32Array) => {
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
    y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  return x.length === y.length && x.every((value, i) => value === y[i]);
};

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run() {
  const dense = new URLSearchParams(location.search).has('dense');
  const lani = new URLSearchParams(location.search).has('lani');
  let snapshot: StudioSnapshot;
  let options: StudioOptions = {
    tool: 'deposit',
    productId: 'gel-sourcils-transparent',
    radius: 0.035,
    pressure: 1,
    flow: 1,
    brushLoad: 0,
    brush: 'spoolie',
    brushAngle: 0,
    faceTarget: 'all',
    before: false,
    view: 'material',
    lighting: 'softbox',
    ambientOcclusion: false,
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    skinShading: true,
    ...(lani ? { metahumanFace: 'lani' as const } : {}),
    ...(dense ? { eyelashes: { style: 'volume' as const, length: 1, thickness: 1.6, density: 1.8 } } : {}),
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    face: CanonicalFace;
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
  };
  const errors: string[] = [],
    report: Record<string, unknown> = {};
  let timingPointer = false;
  const reconstructionBackends: Record<string, number> = {};
  const phases: Record<string, number[]> = {},
    restoreTimers: (() => void)[] = [];
  if (lani)
    for (const [prototype, method, name] of [
      [Studio.prototype, 'hit', 'raycast'],
      [GroomSystem.prototype, 'update', 'groom'],
      [StrandGroom.prototype, 'update', 'individual'],
      [StrandGroom.prototype, 'segment', 'segment'],
      [StrandGroom.prototype, 'deform', 'deform'],
      [FiberInteractions.prototype, 'update', 'contacts'],
      [FiberInteractions.prototype, 'apply', 'apply'],
      [FiberReconstruction.prototype, 'apply', 'reconstruction'],
    ] as const) {
      const object = prototype as unknown as Record<string, (...args: unknown[]) => unknown>,
        original = object[method]!;
      object[method] = function (...args: unknown[]) {
        const start = performance.now();
        try {
          const result = original.apply(this, args);
          if (name === 'reconstruction')
            reconstructionBackends[String(result)] = (reconstructionBackends[String(result)] ?? 0) + 1;
          return result;
        } finally {
          if (timingPointer) (phases[name] ??= []).push(performance.now() - start);
        }
      };
      restoreTimers.push(() => {
        object[method] = original;
      });
    }
  const pointerTimes: number[] = [],
    contactLatencies: number[] = [];
  const NativeWorker = window.Worker;
  if (lani)
    window.Worker = class extends NativeWorker {
      private sent = 0;
      private contact: boolean;
      constructor(url: string | URL, settings?: WorkerOptions) {
        super(url, settings);
        this.contact = String(url).includes('fiber-contact-worker');
        this.addEventListener('message', () => {
          if (this.contact && this.sent) contactLatencies.push(performance.now() - this.sent);
        });
      }
      override postMessage(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
        if (this.contact) this.sent = performance.now();
        super.postMessage(message, options as StructuredSerializeOptions);
      }
    };
  const set = (patch: Partial<StudioOptions>) => {
    options = { ...options, ...patch };
    studio.setOptions(options);
  };
  const settle = async () => {
    await wait(100);
    studio.screenshot();
    await wait(100);
    const start = performance.now();
    while (studio.diagnostics().gpuInspectionPending || runtime.surface.fiberContactsPending) {
      if (performance.now() - start > 15000) throw new Error('Matière ou contacts non stabilisés.');
      await wait(50);
    }
  };
  const capture = () => {
    const meshes: THREE.Mesh[] = [];
    runtime.surface.root.traverse(o => {
      if (o instanceof THREE.Mesh && (o.geometry.hasAttribute('makeupUV') || o.geometry.userData.browFibres))
        meshes.push(o);
    });
    return meshes.map(mesh => ({
      mesh,
      position: Float32Array.from(mesh.geometry.getAttribute('position').array),
      normal: Float32Array.from(mesh.geometry.getAttribute('normal').array),
    }));
  };
  const same = (a: ReturnType<typeof capture>, b: ReturnType<typeof capture>) =>
    a.length === b.length &&
    a.every((entry, i) => sameBits(entry.position, b[i]!.position) && sameBits(entry.normal, b[i]!.normal));
  let eyeTarget: THREE.Vector3 | null = null;
  const shot = async (label: string) => {
    await settle();
    studio.view('eyes');
    if (!eyeTarget) {
      let nearest = Infinity;
      runtime.surface.root.traverse(o => {
        if (!(o instanceof THREE.Mesh) || !o.geometry.hasAttribute('makeupUV')) return;
        const uv = o.geometry.getAttribute('makeupUV'),
          p = o.geometry.getAttribute('position');
        for (let i = 0; i < uv.count; i++) {
          const d = (uv.getX(i) - 0.9) ** 2 + (uv.getY(i) - 0.035) ** 2;
          if (d < nearest) {
            nearest = d;
            eyeTarget = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
          }
        }
      });
    }
    const camera = runtime.camera,
      controls = runtime.controls,
      previous = camera.position.clone(),
      target = controls.target.clone(),
      minimum = controls.minDistance;
    if (eyeTarget) {
      controls.minDistance = 3;
      camera.position.copy(eyeTarget).add(new THREE.Vector3(0, 0.1, 7));
      controls.target.copy(eyeTarget);
      controls.update();
    }
    studio.screenshot();
    await wait(50);
    const figure = document.createElement('figure'),
      img = document.createElement('img'),
      caption = document.createElement('figcaption');
    img.src = studio.screenshot();
    caption.textContent = label;
    figure.append(img, caption);
    document.querySelector('#shots')!.append(figure);
    controls.minDistance = minimum;
    camera.position.copy(previous);
    controls.target.copy(target);
    controls.update();
  };
  try {
    await studio.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    const empty = interactiveGroomingLook(
      setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent', 'mascara-brun'])), false),
    );
    const origin = browPath(runtime.face, 'rightEyebrow')[2]!;
    empty.strokes.push({
      id: 'activate-individual',
      layerId: empty.layers.find(l => l.region === 'rightEyebrow')!.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: 0.035,
      load: 0,
      seed: 1,
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
      grooming: { model: 'fiber-groom-v3' },
      samples: [{ uv: origin, pressure: 1, angleRad: 0, simulationTick: 0, tMs: 0 }],
    });
    // Réserve nulle : isoler le changement géométrique, sans aucun dépôt ni modification de couleur.
    for (const id of Object.keys(empty.brushReserves)) empty.brushReserves[id] = 0;
    await studio.load(empty);
    studio.view('eyes');
    await settle();
    set({ before: true });
    await settle();
    const baseline = capture();
    report.fiberVertices = baseline.reduce((sum, entry) => sum + entry.position.length / 3, 0);
    report.reconstructionBackends = reconstructionBackends;
    await shot('Avant coiffage');
    set({ before: false });
    await settle();
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 4,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const drag = async (path: CanonicalUV[]) => {
      let down = false;
      for (const uv of path) {
        const point = studio.screenPoint(uv);
        if (!point) continue;
        const started = performance.now();
        timingPointer = down;
        event('pointermove', point, down ? 1 : 0);
        timingPointer = false;
        if (down) pointerTimes.push(performance.now() - started);
        if (!down && snapshot!.hover?.allowed) {
          event('pointerdown', point, 1);
          down = true;
        }
        await wait(20);
      }
      event('pointerup', { x: 0, y: 0 });
    };
    for (const region of ['rightEyebrow', 'leftEyebrow'] as const)
      for (const centre of browPath(runtime.face, region)) {
        await drag([-0.006, -0.003, 0, 0.003, 0.006].map(v => ({ u: centre.u, v: centre.v + v })));
      }
    await settle();
    report.brows = runtime.surface.groomedGuides.brows;
    if (!report.brows) throw new Error('Aucun sourcil coiffé par le pointeur.');
    if (lani && new URLSearchParams(location.search).has('profile')) {
      report.pointerPhasesMs = phases;
      report.pointerTimesMs = pointerTimes;
      report.contactLatenciesMs = contactLatencies;
      report.contacts = structuredClone(runtime.surface.fiberContacts);
      report.face = 'lani';
      report.workerErrors = runtime.surface.fiberContactErrors;
      report.passed =
        runtime.surface.fiberContacts.brows?.remainingContacts === 0 &&
        runtime.surface.fiberContacts.brows?.backend === 'wasm' &&
        !runtime.surface.fiberContactErrors.length &&
        contactLatencies.length > 0;
      await shot('Lani · sourcils coiffés');
      return report;
    }

    // La comparaison réunit sourcils et cils dans le même cadrage.
    set({ productId: 'mascara-brun', radius: 0.03 });
    for (const side of [0, 1])
      for (const x of [0.84, 0.87, 0.9, 0.93]) {
        const base = side ? 0.08 : 0.01;
        for (const y of [0.015, 0.025, 0.035])
          await drag([0, 0.003, 0.006, 0.009].map(d => ({ u: x + d, v: base + y + d * 0.4 })));
      }
    await settle();
    report.lashes = runtime.surface.groomedGuides.lashes;
    if (!report.lashes) throw new Error('Aucun cil coiffé par le pointeur.');
    await shot('Goupillon · sans mascara');
    report.bareContacts = structuredClone(runtime.surface.fiberContacts);
    const groomed = capture();
    let moved = 0,
      rootError = 0;
    for (const [m, entry] of baseline.entries()) {
      const native = entry.mesh.geometry.getAttribute('fiberT') ?? entry.mesh.geometry.getAttribute('uv');
      const rootValue = (i: number) => (native.itemSize === 1 ? native.getX(i) : native.getY(i));
      for (const ids of cardComponents(entry.mesh.geometry)) {
        const min = Math.min(...ids.map(i => rootValue(i)));
        for (const i of ids)
          for (let a = 0; a < 3; a++) {
            const delta = Math.abs(entry.position[i * 3 + a]! - groomed[m]!.position[i * 3 + a]!);
            moved = Math.max(moved, delta);
            if (Math.abs(rootValue(i) - min) < 1e-7) rootError = Math.max(rootError, delta);
          }
      }
    }
    report.geometryMoved = moved > 0;
    report.rootError = rootError;
    const saved = parseLook(JSON.stringify(studio.exportLook()));
    report.version = saved.schemaVersion;
    report.strokes = saved.strokes.length;
    set({ before: true });
    await settle();
    report.beforeExact = same(baseline, capture());
    set({ before: false });
    await settle();
    report.afterExact = same(groomed, capture());
    await studio.load(saved);
    await settle();
    const replayed = capture();
    report.replayExact = same(groomed, replayed);
    const project = await studio.captureProject();
    report.noDeposit = project.checkpoint.material.every(v => v === 0) && project.checkpoint.scalar.every(v => v === 0);
    await studio.undo();
    await settle();
    await studio.redo();
    await settle();
    report.historyExact = same(replayed, capture());
    const archived = await decodeProject(await encodeProject(project));
    await studio.loadProject(archived);
    await settle();
    report.projectExact = same(replayed, capture());
    const profile = neutralFaceProfile();
    profile.parameters.eyeSize = 0.35;
    profile.parameters.eyeTilt = 0.4;
    studio.setFaceProfile(profile);
    await settle();
    report.morphChangesGeometry = !same(replayed, capture());
    studio.setFaceProfile(neutralFaceProfile());
    await settle();
    report.morphReturnExact = same(replayed, capture());
    set({ brows: 'full' });
    while (snapshot!.browLoading) await wait(50);
    await settle();
    report.newStyleGroomed = runtime.surface.groomedGuides.brows > 0;
    set({ brows: 'natural' });
    while (snapshot!.browLoading) await wait(50);
    await settle();
    report.styleReturnExact = same(replayed, capture());
    const distance = (a: ReturnType<typeof capture>, b: ReturnType<typeof capture>) =>
      a.reduce((sum, entry, i) => {
        let d = 0;
        for (let k = 0; k < entry.position.length; k++) d += (entry.position[k]! - b[i]!.position[k]!) ** 2;
        return sum + d;
      }, 0);
    report.initialBend = distance(baseline, replayed);
    await studio.advanceSimulation(12);
    await settle();
    report.bareAfter12 = distance(baseline, capture());
    const light = structuredClone(saved);
    for (const stroke of light.strokes) stroke.load = 0.18;
    await studio.load(light);
    await settle();
    await studio.advanceSimulation(12);
    await settle();
    report.lightContacts = structuredClone(runtime.surface.fiberContacts);
    await shot('Mascara léger · 12 secondes');
    const coated = structuredClone(saved);
    for (const stroke of coated.strokes) stroke.load = 1;
    await studio.load(coated);
    await settle();
    await studio.advanceSimulation(12);
    await settle();
    const retained = capture();
    report.coatedAfter12 = distance(baseline, retained);
    report.coatingRetains = Number(report.coatedAfter12) > Number(report.bareAfter12) * 1.1;
    report.loadedContacts = structuredClone(runtime.surface.fiberContacts);
    await shot('Mascara chargé · 12 secondes');
    const heldProject = await studio.captureProject();
    const reference = new PaintAtlas(1024, buildMask(runtime.face, 1024, 'p1-regions-v4'), (region, size) =>
      regionGrid(runtime.face, 'p1-regions-v4', region, size),
    );
    reference.replay(heldProject.look);
    const cpuCoating = cpuGroomCoating(heldProject.look, reference),
      gpuCoating = gpuGroomCoating(
        heldProject.look,
        heldProject.checkpoint.layout,
        heldProject.checkpoint.scalar,
        heldProject.checkpoint.material,
      );
    let coatingError = 0;
    for (const { mesh } of retained) {
      const uv = mesh.geometry.getAttribute('makeupUV') ?? mesh.geometry.getAttribute('browCanonicalUV');
      for (let i = 0; i < uv.count; i += 31) {
        const point = { u: uv.getX(i), v: uv.getY(i) };
        for (const region of ['rightEyebrow', 'leftEyebrow', 'rightEyelashes', 'leftEyelashes'] as const) {
          const a = cpuCoating(point, region),
            b = gpuCoating(point, region);
          coatingError = Math.max(coatingError, Math.abs(a.coverage - b.coverage), Math.abs(a.dry - b.dry));
        }
      }
    }
    report.coatingCpuGpuMaxError = coatingError;
    report.heldBeforeArchiveExact = same(retained, capture());
    await studio.loadProject(await decodeProject(await encodeProject(heldProject)));
    await settle();
    report.heldProjectExact = same(retained, capture());
    report.heldContacts = structuredClone(runtime.surface.fiberContacts);
    report.heldDifferences = capture().map((entry, i) => {
      let p = 0,
        n = 0;
      for (let k = 0; k < entry.position.length; k++) {
        p = Math.max(p, Math.abs(entry.position[k]! - retained[i]!.position[k]!));
        n = Math.max(n, Math.abs(entry.normal[k]! - retained[i]!.normal[k]!));
      }
      return { mesh: entry.mesh.name, p, n };
    });
    set({ productId: 'gel-sourcils-transparent', brushLoad: 0.65 });
    studio.refillBrush();
    await drag(browPath(runtime.face, 'rightEyebrow'));
    await settle();
    const combined = await studio.captureProject();
    report.combinedDeposit =
      combined.checkpoint.material.some(value => value > 0) && runtime.surface.groomedGuides.brows > 0;
    report.workerErrors = runtime.surface.fiberContactErrors;
    report.backend = snapshot!.paintingBackend;
    report.errors = errors;
    report.dense = dense;
    report.pointerPhasesMs = phases;
    report.contactLatenciesMs = contactLatencies;
    report.face = lani ? 'lani' : 'makeup-neutral';
    report.contactsSeparated = [report.bareContacts, report.lightContacts, report.loadedContacts].every(value =>
      Object.values(value as typeof runtime.surface.fiberContacts).every(
        contact => !contact || (contact.remainingContacts === 0 && contact.maxPenetration === 0),
      ),
    );
    pointerTimes.sort((a, b) => a - b);
    report.pointerCpuMs = {
      median: pointerTimes[Math.floor(pointerTimes.length * 0.5)],
      p95: pointerTimes[Math.floor(pointerTimes.length * 0.95)],
      samples: pointerTimes.length,
    };
    report.passed =
      report.geometryMoved &&
      rootError === 0 &&
      report.beforeExact &&
      report.afterExact &&
      report.replayExact &&
      report.noDeposit &&
      report.historyExact &&
      report.projectExact &&
      report.morphChangesGeometry &&
      report.morphReturnExact &&
      report.newStyleGroomed &&
      report.styleReturnExact &&
      report.combinedDeposit &&
      report.coatingRetains &&
      report.heldProjectExact &&
      coatingError < 1e-5 &&
      !errors.length &&
      !runtime.surface.fiberContactErrors.length &&
      Number((report.loadedContacts as typeof runtime.surface.fiberContacts).lashes?.groups) > 0;
    report.passed = report.passed && report.contactsSeparated;
    return report;
  } finally {
    restoreTimers.forEach(restore => restore());
    window.Worker = NativeWorker;
    studio.dispose();
  }
}
