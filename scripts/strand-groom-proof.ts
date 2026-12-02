import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  CATALOG,
  createStudyLook,
  individualGroomingLook,
  kitFrom,
  setLookFlow,
  type CanonicalUV,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { buildMask, regionGrid, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { cpuGroomCoating, gpuGroomCoating } from '../apps/web-studio/src/groom-coating';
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
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as { surface: AvatarSurface; face: CanonicalFace; renderer: THREE.WebGPURenderer };
  const errors: string[] = [],
    report: Record<string, unknown> = {};
  const pointerTimes: number[] = [];
  const set = (patch: Partial<StudioOptions>) => {
    options = { ...options, ...patch };
    studio.setOptions(options);
  };
  const settle = async () => {
    await wait(100);
    studio.screenshot();
    await wait(100);
    const start = performance.now();
    while (studio.diagnostics().gpuInspectionPending) {
      if (performance.now() - start > 15000) throw new Error('Relecture matière trop longue.');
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
  const shot = async (label: string) => {
    await settle();
    const figure = document.createElement('figure'),
      img = document.createElement('img'),
      caption = document.createElement('figcaption');
    img.src = studio.screenshot();
    caption.textContent = label;
    figure.append(img, caption);
    document.querySelector('#shots')!.append(figure);
  };
  try {
    await studio.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    const empty = individualGroomingLook(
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
      grooming: { model: 'fiber-groom-v2' },
      samples: [{ uv: origin, pressure: 1, angleRad: 0, simulationTick: 0, tMs: 0 }],
    });
    // Réserve nulle : isoler le changement géométrique, sans aucun dépôt ni modification de couleur.
    for (const id of Object.keys(empty.brushReserves)) empty.brushReserves[id] = 0;
    await studio.load(empty);
    studio.view('eyes');
    await settle();
    const baseline = capture();
    await shot('Poils individuels · au repos');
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
        event('pointermove', point, down ? 1 : 0);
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
    await shot('Juste après le goupillon · sans produit');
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
    await shot('Sans produit · après 12 secondes');
    const coated = structuredClone(saved);
    for (const stroke of coated.strokes) stroke.load = 1;
    await studio.load(coated);
    await settle();
    await studio.advanceSimulation(12);
    await settle();
    const retained = capture();
    report.coatedAfter12 = distance(baseline, retained);
    report.coatingRetains = Number(report.coatedAfter12) > Number(report.bareAfter12) * 1.1;
    await shot('Gel et mascara déposés · après 12 secondes');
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
    await studio.loadProject(await decodeProject(await encodeProject(heldProject)));
    await settle();
    report.heldProjectExact = same(retained, capture());
    set({ productId: 'gel-sourcils-transparent', brushLoad: 0.65 });
    studio.refillBrush();
    await drag(browPath(runtime.face, 'rightEyebrow'));
    await settle();
    const combined = await studio.captureProject();
    report.combinedDeposit =
      combined.checkpoint.material.some(value => value > 0) && runtime.surface.groomedGuides.brows > 0;
    report.backend = snapshot!.paintingBackend;
    report.errors = errors;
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
      !errors.length;
    return report;
  } finally {
    studio.dispose();
  }
}
