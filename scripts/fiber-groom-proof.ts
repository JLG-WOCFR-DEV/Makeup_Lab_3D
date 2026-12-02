import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { CATALOG, createStudyLook, kitFrom, setLookFlow, type CanonicalUV } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import type { CanonicalFace } from '../packages/face-canonical/src/model';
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
  const set = (patch: Partial<StudioOptions>) => {
    options = { ...options, ...patch };
    studio.setOptions(options);
  };
  const settle = async () => {
    await wait(100);
    studio.screenshot();
    await wait(100);
  };
  const capture = () => {
    const meshes: THREE.Mesh[] = [];
    runtime.surface.root.traverse(o => {
      if (
        o instanceof THREE.Mesh &&
        (o.geometry.hasAttribute('makeupUV') || o.geometry.hasAttribute('browCanonicalUV'))
      )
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
    const empty = setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent', 'mascara-brun'])), false);
    // Réserve nulle : isoler le changement géométrique, sans aucun dépôt ni modification de couleur.
    for (const id of Object.keys(empty.brushReserves)) empty.brushReserves[id] = 0;
    await studio.load(empty);
    studio.view('eyes');
    await settle();
    const baseline = capture();
    await shot('Avant · racines et mèches au repos');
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
        event('pointermove', point, down ? 1 : 0);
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
    await shot('Sourcils · gestes vers le haut, sans produit');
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
    await shot('Sourcils et cils · coiffage au goupillon, sans dépôt');
    const groomed = capture();
    let moved = 0,
      rootError = 0;
    for (const [m, entry] of baseline.entries()) {
      const native = entry.mesh.geometry.getAttribute('uv');
      for (const ids of cardComponents(entry.mesh.geometry)) {
        const min = Math.min(...ids.map(i => native.getY(i)));
        for (const i of ids)
          for (let a = 0; a < 3; a++) {
            const delta = Math.abs(entry.position[i * 3 + a]! - groomed[m]!.position[i * 3 + a]!);
            moved = Math.max(moved, delta);
            if (Math.abs(native.getY(i) - min) < 1e-7) rootError = Math.max(rootError, delta);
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
    set({ productId: 'gel-sourcils-transparent', brushLoad: 0.65 });
    studio.refillBrush();
    await drag(browPath(runtime.face, 'rightEyebrow'));
    await settle();
    const combined = await studio.captureProject();
    report.combinedDeposit =
      combined.checkpoint.material.some(value => value > 0) && runtime.surface.groomedGuides.brows > 0;
    report.backend = snapshot!.paintingBackend;
    report.errors = errors;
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
      !errors.length;
    return report;
  } finally {
    studio.dispose();
  }
}
