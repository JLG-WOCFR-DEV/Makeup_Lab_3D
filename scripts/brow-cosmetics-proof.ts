import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { type CanonicalUV } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { buildMask, parseCanonicalOBJ, regionGrid, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { decodeProject, encodeProject } from '../packages/project-io/src/archive';
import { BROW_FIXTURE_PRODUCTS, browCosmeticsFixture, browPath } from '../tests/brow-cosmetics-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const sameBits = (a: ArrayBufferView, b: ArrayBufferView) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
    y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
const sameFields = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  JSON.stringify(a.layout) === JSON.stringify(b.layout) &&
  sameBits(a.scalar, b.scalar) &&
  sameBits(a.material, b.material) &&
  sameBits(a.brush?.values ?? new Float32Array(), b.brush?.values ?? new Float32Array());
function layerPeak(checkpoint: PaintCheckpoint, id: string) {
  const tile = checkpoint.layout.tiles.find(tile => tile.id === id);
  if (!tile) return 0;
  let peak = 0;
  for (let i = tile.offset; i < tile.offset + tile.width * tile.height; i++)
    peak = Math.max(peak, checkpoint.scalar[i]!, checkpoint.material[i * 4]!, checkpoint.material[i * 4 + 1]!);
  return peak;
}
const gridsFor = (face: CanonicalFace) => (region: Parameters<typeof regionGrid>[2], resolution: number) =>
  regionGrid(face, 'p1-regions-v3', region, resolution);
function difference(a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray) {
  let maximum = 0,
    changed = 0,
    total = 0;
  for (let i = 0; i < a.length; i++)
    if (i % 4 !== 3) {
      const d = Math.abs(a[i]! - b[i]!);
      maximum = Math.max(maximum, d);
      total += d;
      if (d > 1) changed++;
    }
  return { maximum, changedChannels: changed, mean: total / ((a.length / 4) * 3) };
}
async function pixels(source: string) {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = source;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** A real Studio and synthetic projects only. No local preferences, IndexedDB or user file picker. */
export async function run(
  host: HTMLDivElement,
  atlasCanvas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, source: string) => void,
) {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink');
  const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'cpu-webgpu' : 'gpu';
  let options: StudioOptions = {
    tool: 'orbit',
    productId: BROW_FIXTURE_PRODUCTS.pencil,
    radius: 0.004,
    pressure: 0.9,
    flow: 1,
    brushLoad: 1,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    browTint: 'chestnut',
    ambientOcclusion: false,
  };
  const studio = new Studio(host, atlasCanvas, options, () => {});
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    face: CanonicalFace;
    atlas: PaintAtlas;
    gpu: GPUPaintAtlas | null;
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const failures: string[] = [],
    errors: string[] = [],
    checks: Record<string, unknown> = {};
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };
  const post = async (name: string, body: Blob | string) => {
    if (sink && /^\d{4,5}$/.test(sink)) {
      const r = await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-brow-cosmetics-${name}`, {
        method: 'POST',
        body,
      });
      if (!r.ok) throw new Error('Enregistrement de la preuve impossible.');
    }
  };
  const set = (patch: Partial<StudioOptions>) => {
    options = { ...options, ...patch };
    studio.setOptions({ ...options });
  };
  const settle = async () => {
    await wait(120);
    studio.screenshot();
    await wait(180);
    studio.screenshot();
    await wait(80);
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
  };
  let shotCount = 0;
  const shot = async (label: string) => {
    status.textContent = label;
    await settle();
    const source = studio.screenshot();
    capture(label, source);
    await post(`shot-${shotCount++}.png`, await (await fetch(source)).blob());
    return pixels(source);
  };
  const frameBrows = () => {
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.43).add(runtime.controls.target);
    runtime.camera.position.y += 3;
    runtime.controls.target.y += 3;
    runtime.controls.update();
  };
  const materialTrace = () => {
    const found: { name: string; gelModel: unknown; canonicalUV: boolean }[] = [];
    runtime.surface.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.parent?.name.startsWith('brows_')) {
        const material = mesh.material as THREE.Material;
        found.push({
          name: mesh.name,
          gelModel: material.userData.browGelModel,
          canonicalUV: Object.keys(mesh.geometry.attributes).some(name => /brow|canonical/i.test(name)),
        });
      }
    });
    return found;
  };
  try {
    status.textContent = 'Initialisation du Studio…';
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    const device = (runtime.renderer.backend as unknown as { device?: GPUDevice }).device;
    device?.addEventListener('uncapturederror', event => errors.push(event.error.message));
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    const full = browCosmeticsFixture(face),
      pencil = browCosmeticsFixture(face, 'pencil'),
      empty = browCosmeticsFixture(face, 'empty');
    await studio.load(empty);
    frameBrows();
    const bareImage = await shot('Sourcils sans cosmétiques');
    await studio.load(pencil);
    const pencilImage = await shot('Crayon sur la peau entre les poils');
    await studio.load(full);
    const gelImage = await shot('Crayon et gel sur les fibres');
    checks.pencilPixels = difference(bareImage, pencilImage);
    checks.gelPixels = difference(pencilImage, gelImage);
    check(
      (checks.pencilPixels as ReturnType<typeof difference>).changedChannels > 0,
      'Le crayon ne change aucun pixel visible.',
    );
    check(
      (checks.gelPixels as ReturnType<typeof difference>).changedChannels > 0,
      'Le gel ne change aucun pixel visible.',
    );
    checks.materials = materialTrace();
    check(
      (checks.materials as ReturnType<typeof materialTrace>).some(row => row.gelModel === 'brow-cosmetics-v1'),
      'Le shader de sourcils ne reçoit pas le gel.',
    );
    const baseline = await studio.captureProject(),
      originalLook = JSON.stringify(baseline.look);

    status.textContent = 'Annulation, rétablissement et projets sans perte…';
    await studio.undo();
    const undone = await studio.captureProject();
    check(
      undone.look.strokes.length === full.strokes.length - 1 && !sameFields(undone.checkpoint, baseline.checkpoint),
      'Annuler ne retire pas le dernier dépôt de gel.',
    );
    await studio.redo();
    const redone = await studio.captureProject();
    const undoRedo = {
      exactFields: sameFields(redone.checkpoint, baseline.checkpoint),
      exactLook: JSON.stringify(redone.look) === originalLook,
    };
    checks.undoRedo = undoRedo;
    check(
      undoRedo.exactFields && undoRedo.exactLook,
      'Annuler/rétablir ne retrouve pas exactement le look et ses champs.',
    );
    await studio.load(parseLook(originalLook));
    const imported = await studio.captureProject();
    checks.jsonReplay =
      sameFields(imported.checkpoint, baseline.checkpoint) && JSON.stringify(imported.look) === originalLook;
    check(checks.jsonReplay === true, 'Import/rejeu JSON divergent.');
    const archive = await encodeProject(baseline),
      decoded = await decodeProject(archive);
    await studio.loadProject(decoded);
    const reopened = await studio.captureProject();
    const project = {
      bytes: archive.byteLength,
      exactFields: sameFields(reopened.checkpoint, baseline.checkpoint),
      exactLook: JSON.stringify(reopened.look) === originalLook,
    };
    checks.project = project;
    check(project.exactFields && project.exactLook, 'Le projet .makeup ne conserve pas exactement les sourcils.');
    set({ before: true });
    const beforeImage = await shot('Comparaison Avant : crayon et gel masqués');
    checks.beforePixels = difference(bareImage, beforeImage);
    check(
      (checks.beforePixels as ReturnType<typeof difference>).maximum <= 2,
      'Avant ne retrouve pas le rendu sans cosmétiques.',
    );
    set({ before: false });
    await settle();

    // Compare the composition using the exact same fields; toggling gel layers must never tint the skin.
    const cpu = new PaintAtlas(1024, buildMask(face, 1024, 'p1-regions-v3'), gridsFor(face));
    cpu.restoreCheckpoint(baseline.look, baseline.checkpoint);
    const composed = cpu.compose(full, undefined, undefined, true, 'pigment-km-v1');
    const skin = [composed.color.slice(), composed.surface.slice(), composed.transmit.slice()],
      coverage = composed.brows.slice();
    const hiddenGel = structuredClone(full);
    for (const layer of hiddenGel.layers) if (layer.productId === BROW_FIXTURE_PRODUCTS.gel) layer.visible = false;
    const withoutGel = cpu.compose(hiddenGel, undefined, undefined, true, 'pigment-km-v1');
    const coveragePeak = coverage.reduce((peak, value, index) => (index % 4 === 0 ? Math.max(peak, value) : peak), 0);
    const composition = {
      gelCoveragePeak: coveragePeak,
      skinUnchanged: [withoutGel.color, withoutGel.surface, withoutGel.transmit].every((field, i) =>
        sameBits(field, skin[i]!),
      ),
    };
    checks.composition = composition;
    check(
      coveragePeak > 0 && composition.skinUnchanged,
      'Le gel est absent du champ fibres ou modifie la composition de peau.',
    );

    if (runtime.gpu) {
      status.textContent = 'Parité CPU/WebGPU des champs et de la couverture de gel…';
      const size = 128,
        small = browCosmeticsFixture(face, 'gel', size),
        mask = buildMask(face, size, 'p1-regions-v3');
      const reference = new PaintAtlas(size, mask, gridsFor(face)),
        gpu = new GPUPaintAtlas(runtime.renderer, size, mask, small, undefined, gridsFor(face));
      try {
        await gpu.warmup();
        reference.replay(small);
        gpu.replay(small);
        gpu.sync(small, false, 'pigment-km-v1');
        const expected = reference.checkpoint(small),
          actual = await gpu.checkpoint(small);
        let fieldError = 0;
        for (const [a, b] of [
          [actual.scalar, expected.scalar],
          [actual.material, expected.material],
          [actual.brush!.values, expected.brush!.values],
        ]) {
          check(a!.length === b!.length, 'Disposition de champs CPU/GPU différente.');
          for (let i = 0; i < a!.length; i++) fieldError = Math.max(fieldError, Math.abs(a![i]! - b![i]!));
        }
        const image = await gpu.preview('brows'),
          expectedImage = reference.compose(small).brows;
        const gelError = difference(image, expectedImage).maximum;
        checks.cpuGPU = { size, fieldError, gelError };
        check(
          fieldError <= 1e-5 && gelError <= 2,
          `Couverture/champs CPU-GPU divergents : ${fieldError}, ${gelError}/255.`,
        );
      } finally {
        gpu.dispose();
      }
    } else checks.cpuGPU = { skipped: 'Backend CPU : la preuve WebGPU distincte compare les solveurs.' };

    status.textContent = 'Changements de style, morphologie et avatar…';
    for (const brows of ['fine', 'natural'] as const) {
      set({ brows });
      await runtime.surface.setBrows(brows);
      await settle();
    }
    const profile = neutralFaceProfile();
    profile.parameters.eyeSpacing = 0.6;
    profile.parameters.eyeSize = 0.3;
    studio.setFaceProfile(profile);
    await shot('Gel conservé après modification du visage');
    studio.setFaceProfile(neutralFaceProfile());
    for (const id of ['zuri', 'makeup-neutral'] as const) {
      await studio.switchAvatar('metahuman', id);
      await settle();
    }
    frameBrows();
    const afterChanges = await studio.captureProject();
    const renderChanges = {
      exactLook: JSON.stringify(afterChanges.look) === originalLook,
      exactFields: sameFields(afterChanges.checkpoint, baseline.checkpoint),
      materials: materialTrace(),
    };
    checks.renderChanges = renderChanges;
    check(
      renderChanges.exactLook && renderChanges.exactFields,
      'Un changement de rendu a modifié le look ou ses champs.',
    );
    check(
      renderChanges.materials.some(row => row.gelModel === 'brow-cosmetics-v1'),
      'Le gel est débranché après changement d’avatar.',
    );

    // Actual pointer events through Studio.hit/paintPointer, on a new disposable study.
    status.textContent = 'Peinture réelle au pointeur : crayon puis goupillon…';
    await studio.load(empty);
    frameBrows();
    await settle();
    const canvas = runtime.renderer.domElement,
      captureDescriptor = Object.getOwnPropertyDescriptor(canvas, 'setPointerCapture'),
      releaseDescriptor = Object.getOwnPropertyDescriptor(canvas, 'releasePointerCapture');
    Object.defineProperty(canvas, 'setPointerCapture', { configurable: true, value: () => {} });
    Object.defineProperty(canvas, 'releasePointerCapture', { configurable: true, value: () => {} });
    const dispatch = (type: string, uv: CanonicalUV) => {
      const point = runtime.surface.worldPoint(uv);
      if (!point) throw new Error('Point sourcil non projetable.');
      const projected = point.project(runtime.camera),
        rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: 'mouse',
          pointerId: 731,
          clientX: rect.left + (projected.x + 1) * 0.5 * rect.width,
          clientY: rect.top + (1 - projected.y) * 0.5 * rect.height,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          pressure: 0.9,
        }),
      );
    };
    try {
      const path = browPath(face, 'rightEyebrow');
      for (const kind of ['pencil', 'gel'] as const) {
        set({
          tool: 'deposit',
          productId: BROW_FIXTURE_PRODUCTS[kind],
          radius: kind === 'pencil' ? 0.004 : 0.013,
          brush: kind === 'pencil' ? 'brow-pencil' : 'spoolie',
          faceTarget: 'all',
          brushAngle: 0,
        });
        dispatch('pointerdown', path[1]!);
        for (const p of path.slice(2, 4)) {
          await wait(50);
          dispatch('pointermove', p);
        }
        dispatch('pointerup', path[3]!);
        await settle();
      }
    } finally {
      if (captureDescriptor) Object.defineProperty(canvas, 'setPointerCapture', captureDescriptor);
      else delete (canvas as unknown as Record<string, unknown>).setPointerCapture;
      if (releaseDescriptor) Object.defineProperty(canvas, 'releasePointerCapture', releaseDescriptor);
      else delete (canvas as unknown as Record<string, unknown>).releasePointerCapture;
    }
    const pointer = studio.exportLook(),
      pointerProject = await studio.captureProject();
    if (pointer.schemaVersion !== '0.9.0') throw new Error('Les gestes sourcils ont perdu leur version.');
    const pointerResult = {
      version: pointer.schemaVersion,
      strokes: pointer.strokes.map(s => ({ layerId: s.layerId, contact: s.contact?.brush, samples: s.samples.length })),
      pencilPeak: layerPeak(pointerProject.checkpoint, `${BROW_FIXTURE_PRODUCTS.pencil}-rightEyebrow`),
      gelPeak: layerPeak(pointerProject.checkpoint, `${BROW_FIXTURE_PRODUCTS.gel}-rightEyebrow`),
    };
    checks.pointer = pointerResult;
    check(
      pointer.strokes.some(
        s => s.layerId === `${BROW_FIXTURE_PRODUCTS.pencil}-rightEyebrow` && s.contact?.brush === 'brow-pencil',
      ),
      'Le crayon réel n’atteint pas le sourcil.',
    );
    check(
      pointer.strokes.some(
        s => s.layerId === `${BROW_FIXTURE_PRODUCTS.gel}-rightEyebrow` && s.contact?.brush === 'spoolie',
      ),
      'Le goupillon réel n’atteint pas le sourcil.',
    );
    check(
      pointerResult.pencilPeak > 0 && pointerResult.gelPeak > 0,
      'Un des deux gestes réels ne dépose aucune matière.',
    );
    set({ tool: 'orbit' });
    frameBrows();
    await shot('Deux gestes réels : crayon et goupillon');
    await studio.loadProject(baseline);
    frameBrows();
    await shot('Étude synthétique restaurée après les contrôles');
    check(errors.length === 0, 'Erreur GPU non capturée.');
    const report = {
      passed: failures.length === 0,
      checkedAt: new Date().toISOString(),
      model: 'brow-cosmetics-v1',
      schemaVersion: full.schemaVersion,
      backend: studio.diagnostics().backend,
      paintingBackend: studio.diagnostics().paintingBackend,
      adapter: studio.diagnostics().adapter,
      strokes: full.strokes.length,
      checks,
      errors,
      failures,
      input: 'Étude synthétique dédiée ; aucune lecture/écriture IndexedDB ni sauvegarde utilisateur.',
      limitations:
        'Gel transparent sur fibres, sans brossage géométrique ni calibration matière ; parité compute isolée à 128², rendu Studio à atlas 1024².',
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
