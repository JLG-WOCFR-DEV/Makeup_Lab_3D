import * as THREE from 'three/webgpu';
import { uv } from 'three/tsl';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { CATALOG, createStudyLook, kitFrom, setLookFlow, type CanonicalUV } from '../packages/domain/src';
import { regionGrid, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const same = (a: Float32Array, b: Float32Array) => {
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
    y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};
export async function run() {
  let snapshot: StudioSnapshot;
  let options: StudioOptions = {
    tool: 'deposit',
    productId: 'teint-cou-clair',
    radius: 0.018,
    pressure: 0.9,
    flow: 2,
    brushLoad: 1,
    brush: 'kabuki',
    brushAngle: 0.2,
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
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    face: CanonicalFace;
    atlas: PaintAtlas;
    gpu: GPUPaintAtlas | null;
    renderer: THREE.WebGPURenderer;
  };
  const report: Record<string, unknown> = {},
    errors: string[] = [];
  const shot = async (label: string) => {
    await wait(180);
    studio.screenshot();
    await wait(80);
    const figure = document.createElement('figure'),
      image = document.createElement('img'),
      caption = document.createElement('figcaption');
    image.src = studio.screenshot();
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#shots')!.append(figure);
  };
  try {
    await studio.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    const device = (runtime.renderer.backend as unknown as { device?: GPUDevice }).device;
    device?.addEventListener('uncapturederror', event => errors.push(event.error.message));
    await studio.load(
      setLookFlow(
        createStudyLook(
          kitFrom(CATALOG, ['teint-cou-clair', 'voile-duvet', 'mascara-brun', 'gel-sourcils-transparent']),
        ),
        false,
      ),
    );
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const paint = (at: CanonicalUV, required: string) => {
      const point = studio.screenPoint(at);
      if (!point) return false;
      event('pointermove', point);
      if (!snapshot!.hover?.allowed || snapshot!.region !== required) return false;
      event('pointerdown', point, 1);
      event('pointermove', { x: point.x + 2, y: point.y }, 1);
      event('pointerup', { x: point.x + 2, y: point.y });
      return true;
    };
    const set = (patch: Partial<StudioOptions>) => {
      options = { ...options, ...patch };
      studio.setOptions(options);
    };
    set({ faceTarget: 'neck' });
    studio.view('neck');
    await shot('Cou · avant');
    if (!paint({ u: 0.09, v: 0.08 }, 'Cou')) throw new Error('Le pointeur ne rejoint pas le cou.');
    await shot('Cou · fond de teint');
    set({ productId: 'voile-duvet', faceTarget: 'all', brush: 'powder', radius: 0.06 });
    studio.view('front');
    if (!paint({ u: 0.72, v: 0.52 }, 'Joue gauche')) throw new Error('Le voile de duvet ne reçoit pas le pointeur.');
    await shot('Duvet · poudre');
    set({ productId: 'mascara-brun', brush: 'spoolie', radius: 0.024 });
    studio.view('eyes');
    await shot('Cils · avant');
    let lashes = 0;
    for (const side of [0, 1]) {
      set({ faceTarget: side ? 'leftEyelashes' : 'rightEyelashes' });
      let painted = false;
      for (let y = 1; y < 5 && !painted; y++)
        for (let x = 2; x < 17 && !painted; x++)
          painted = paint(
            { u: 0.8 + x * 0.01, v: (side ? 0.08 : 0.01) + y * 0.01 },
            side ? 'Cils gauches' : 'Cils droits',
          );
      if (painted) lashes++;
    }
    if (lashes !== 2) throw new Error(`Goupillon : ${lashes}/2 franges de cils atteintes.`);
    await shot('Cils · mascara brun');
    const look = studio.exportLook();
    report.gestures = look.strokes.map(s => ({ layer: s.layerId, contact: 'contact' in s ? s.contact : null }));
    await studio.load(look);
    const baseline = await studio.captureProject();
    await studio.undo();
    await studio.redo();
    const redone = await studio.captureProject();
    report.undoRedo =
      same(baseline.checkpoint.material, redone.checkpoint.material) &&
      same(baseline.checkpoint.scalar, redone.checkpoint.scalar) &&
      same(baseline.checkpoint.brush!.values, redone.checkpoint.brush!.values);
    const archived = await decodeProject(await encodeProject(baseline));
    await studio.loadProject(archived);
    const reopened = await studio.captureProject();
    report.project = same(baseline.checkpoint.material, reopened.checkpoint.material);
    const grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
      regionGrid(runtime.face, 'p1-regions-v4', region, resolution);
    const cpu = new PaintAtlas(1024, runtime.atlas.mask, grids);
    cpu.replay(look);
    const expected = cpu.checkpoint(look);
    let fieldError = 0;
    for (let i = 0; i < expected.material.length; i++)
      fieldError = Math.max(fieldError, Math.abs(expected.material[i]! - baseline.checkpoint.material[i]!));
    report.fieldError = fieldError;
    if (runtime.gpu) {
      // Read the exact GPU fuzz output at atlas texel centres; no lighting or colour management.
      const target = new THREE.RenderTarget(1024, 1024, {
        type: THREE.UnsignedByteType,
        colorSpace: THREE.NoColorSpace,
      });
      const material = new THREE.MeshBasicNodeMaterial();
      material.fragmentNode = runtime.gpu.fuzzNode(uv());
      material.toneMapped = false;
      const scene = new THREE.Scene(),
        quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      scene.add(quad);
      runtime.renderer.setRenderTarget(target);
      await runtime.renderer.renderAsync(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
      const pixels = await runtime.renderer.readRenderTargetPixelsAsync(target, 0, 0, 1024, 1024);
      runtime.renderer.setRenderTarget(null);
      const reference = cpu.compose(look, undefined, undefined, true).fuzz;
      let fuzzError = 0;
      for (let i = 0; i < pixels.length; i++)
        fuzzError = Math.max(fuzzError, Math.abs(Number(pixels[i]) - reference[i]!));
      report.fuzzError = fuzzError;
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
      if (fuzzError > 2) throw new Error(`Duvet CPU/GPU : ${fuzzError}/255.`);
    }
    report.errors = errors;
    report.backend = snapshot!.paintingBackend;
    report.passed = report.undoRedo && report.project && fieldError < 1e-5 && errors.length === 0;
    if (!report.passed) throw new Error(JSON.stringify(report));
    return report;
  } finally {
    studio.dispose();
  }
}
