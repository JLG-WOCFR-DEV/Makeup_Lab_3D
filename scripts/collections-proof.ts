import * as THREE from 'three/webgpu';
import { uv, vec4 } from 'three/tsl';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { applicationKit } from '../apps/web-studio/src/kit';
import { createStudyLook, setLookFlow, type CanonicalUV } from '../packages/domain/src';
import { regionGrid, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import type { LiveBrush } from '../apps/web-studio/src/live-brush';
import type { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const same = (a: Float32Array, b: Float32Array) => {
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
    y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  return x.length === y.length && x.every((value, i) => value === y[i]);
};
const sameFields = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  same(a.material, b.material) &&
  same(a.scalar, b.scalar) &&
  (a.brush && b.brush ? same(a.brush.values, b.brush.values) : a.brush === b.brush);
export async function run() {
  let snapshot: StudioSnapshot;
  let options: StudioOptions = {
    tool: 'deposit',
    productId: 'mascara-noir-free',
    brush: 'spoolie',
    radius: 0.025,
    pressure: 0.9,
    flow: 2,
    brushLoad: 1,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    ambientOcclusion: false,
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as {
    face: CanonicalFace;
    atlas: PaintAtlas;
    gpu: GPUPaintAtlas | null;
    renderer: THREE.WebGPURenderer;
    liveBrush: LiveBrush;
  };
  const report: Record<string, unknown> = {},
    errors: string[] = [];
  const shot = async (label: string) => {
    studio.screenshot();
    await wait(120);
    const figure = document.createElement('figure'),
      image = document.createElement('img'),
      caption = document.createElement('figcaption');
    image.src = studio.screenshot();
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#shots')!.append(figure);
  };
  const progress = (label: string) => {
    document.querySelector('#status')!.textContent = label;
  };
  try {
    progress('Initialisation');
    await studio.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    studio.configureReplay({ scheduler: 'timeout' });
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    await studio.load(
      setLookFlow(
        createStudyLook(applicationKit(['mascara-noir', 'blush-rose', 'lipstick-carmin', 'gloss-clear'])),
        false,
      ),
    );
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 17,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const move = (at: CanonicalUV) => {
      const point = studio.screenPoint(at);
      if (!point) throw new Error('Point non mappé.');
      event('pointermove', point);
      return point;
    };
    const paint = (at: CanonicalUV) => {
      const point = move(at);
      if (!snapshot!.hover?.allowed) throw new Error(`Zone refusée : ${snapshot!.region}`);
      event('pointerdown', point, 1);
      event('pointermove', { x: point.x + 2, y: point.y }, 1);
      event('pointerup', point);
    };
    const set = (patch: Partial<StudioOptions>) => {
      options = { ...options, ...patch };
      studio.setOptions(options);
    };
    studio.view('front');
    await wait(250);
    move({ u: 0.5, v: 0.82 });
    report.mascaraSkinAllowed = snapshot!.hover?.allowed;
    report.brushVisible = runtime.liveBrush.root.visible;
    await shot('Goupillon semi-transparent · front');
    paint({ u: 0.5, v: 0.82 });
    await shot('Mascara · dépôt sur le front');
    studio.view('neck');
    await wait(100);
    paint({ u: 0.09, v: 0.08 });
    studio.view('front');
    set({ productId: 'blush-rose-free', brush: 'angled', radius: 0.045 });
    await wait(100);
    paint({ u: 0.5, v: 0.84 });
    report.blushSkinAllowed = snapshot!.hover?.allowed;
    await shot('Blush libre · pinceau biseauté');
    for (const id of ['lipstick-carmin-free', 'gloss-clear-free']) {
      set({ productId: id, brush: 'lip' });
      move({ u: 0.5, v: 0.82 });
      if (snapshot!.hover?.allowed) throw new Error('Produit lèvres autorisé sur le front.');
      report[id] = 'front refusé';
    }
    set({ productId: 'lipstick-carmin-free', brush: 'lip', radius: 0.016 });
    studio.view('lips');
    await wait(120);
    let lipPainted = false;
    for (let y = 0.32; y <= 0.42 && !lipPainted; y += 0.01)
      for (let x = 0.46; x <= 0.54 && !lipPainted; x += 0.01) {
        move({ u: x, v: y });
        if (snapshot!.hover?.allowed) {
          paint({ u: x, v: y });
          lipPainted = true;
        }
      }
    if (!lipPainted) throw new Error('Lèvres non atteintes.');
    await shot('Pinceau lèvres · rouge');
    progress('Rejeu');
    const look = studio.exportLook();
    await studio.load(look);
    progress('Checkpoint');
    const baseline = await studio.captureProject();
    progress('Historique');
    await studio.undo();
    await studio.redo();
    const redone = await studio.captureProject();
    report.undoRedo = sameFields(baseline.checkpoint, redone.checkpoint);
    progress('Archive');
    await studio.loadProject(await decodeProject(await encodeProject(baseline)));
    const reopened = await studio.captureProject();
    report.project = sameFields(baseline.checkpoint, reopened.checkpoint);
    progress('Référence CPU');
    const cpu = new PaintAtlas(1024, runtime.atlas.mask, (region, size) =>
      regionGrid(runtime.face, 'p1-regions-v4', region, size),
    );
    cpu.replay(look);
    const reference = cpu.checkpoint(look);
    let fieldError = 0;
    for (let i = 0; i < reference.material.length; i++)
      fieldError = Math.max(fieldError, Math.abs(reference.material[i]! - baseline.checkpoint.material[i]!));
    // Qualifier séparément le gel : cinq produits dont trois de peau dépasseraient le budget d'archive.
    await studio.load(setLookFlow(createStudyLook(applicationKit(['gel-sourcils-transparent'])), false));
    set({ productId: 'gel-sourcils-transparent-free', brush: 'spoolie', radius: 0.03 });
    studio.view('front');
    await wait(100);
    paint({ u: 0.72, v: 0.52 });
    const gelLook = studio.exportLook(),
      gelCPU = new PaintAtlas(1024, runtime.atlas.mask, (region, size) =>
        regionGrid(runtime.face, 'p1-regions-v4', region, size),
      );
    gelCPU.replay(gelLook);
    const surface = gelCPU.compose(gelLook, undefined, undefined, true).surface;
    report.gelOnSkin = surface.some((value, index) => index % 4 === 0 && value > 0);
    progress('Composition du gel');
    if (runtime.gpu) {
      const target = new THREE.RenderTarget(1024, 1024, {
        type: THREE.UnsignedByteType,
        colorSpace: THREE.NoColorSpace,
      });
      const material = new THREE.MeshBasicNodeMaterial();
      material.fragmentNode = vec4(runtime.gpu.surfaceNodes(uv()).clearcoat, 0, 0, 1);
      material.toneMapped = false;
      const scene = new THREE.Scene(),
        quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      scene.add(quad);
      runtime.renderer.setRenderTarget(target);
      await runtime.renderer.renderAsync(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
      const pixels = await runtime.renderer.readRenderTargetPixelsAsync(target, 0, 0, 1024, 1024);
      runtime.renderer.setRenderTarget(null);
      let glossError = 0;
      for (let i = 0; i < pixels.length; i += 4)
        glossError = Math.max(glossError, Math.abs(Number(pixels[i]) - surface[i]!));
      report.glossError = glossError;
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
      if (glossError > 2) throw new Error(`Gel sur peau CPU/GPU : ${glossError}/255.`);
    }
    report.fieldError = fieldError;
    report.backend = snapshot!.paintingBackend;
    report.renderBackend = snapshot!.backend;
    report.errors = errors;
    report.passed =
      report.brushVisible &&
      report.mascaraSkinAllowed &&
      report.blushSkinAllowed &&
      report.gelOnSkin &&
      report.undoRedo &&
      report.project &&
      fieldError < 1e-5 &&
      !errors.length;
    if (!report.passed) throw new Error(JSON.stringify(report));
    return report;
  } finally {
    studio.dispose();
  }
}
