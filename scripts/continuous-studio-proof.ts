// Parcours réel sans IndexedDB : dépôt/estompe entre zones, allocation différée et historique.
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { applicationKit } from '../apps/web-studio/src/kit';
import { type CanonicalUV, type MakeupLook } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { decodeProject, encodeProject } from '../packages/project-io/src/archive';
import type { RegionMasks } from '../apps/web-studio/src/region-masks';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function same(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return false;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
    y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
const sameFields = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  same(a.scalar, b.scalar) &&
  same(a.material, b.material) &&
  !!a.brush &&
  !!b.brush &&
  same(a.brush.values, b.brush.values);
const require = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
function difference(a: Float32Array, b: Float32Array) {
  let count = 0,
    max = 0;
  const first: unknown[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if (!Object.is(a[i], b[i])) {
      count++;
      max = Math.max(max, Math.abs((a[i] ?? NaN) - (b[i] ?? NaN)));
      if (first.length < 6) first.push([i, a[i], b[i]]);
    }
  return { count, max, first, lengths: [a.length, b.length] };
}

export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'fond-teint-dore-free',
    brush: 'kabuki',
    radius: 0.045,
    pressure: 0.65,
    flow: 0.8,
    brushLoad: 0.7,
    brushUnlimited: true,
    before: false,
    view: 'material',
    lighting: 'ringlight',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'none',
    ambientOcclusion: false,
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as {
    face: CanonicalFace;
    atlas: PaintAtlas;
    gpu: unknown;
    renderer: THREE.WebGPURenderer;
    layerJob: Promise<void> | null;
    regions: RegionMasks;
    pressOf: Map<string, number>;
    lastReplay: unknown;
  };
  const report: Record<string, unknown> = {},
    errors: string[] = [];
  const progress = (label: string) => {
    document.querySelector('#status')!.textContent = label;
    console.log(label);
  };
  const set = (patch: Partial<StudioOptions>) => {
    Object.assign(options, patch);
    studio.setOptions({ ...options });
  };
  const settled = async () => {
    const until = performance.now() + 120_000;
    await wait(100);
    while (!studio.canMutate() || runtime.layerJob) {
      if (snapshot!.error) throw new Error(snapshot!.error);
      if (performance.now() > until) throw new Error('Le studio ne redevient pas disponible.');
      await wait(30);
    }
  };
  try {
    progress('Initialisation');
    await studio.init();
    await settled();
    studio.configureReplay({ scheduler: 'timeout' });
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    await studio.setKit(applicationKit(['fond-teint-dore', 'lipstick-carmin']));
    await settled();
    const emptyLook = studio.exportLook();
    studio.pinFaceMotion(new Float32Array(16));
    studio.view('front');
    await wait(200);
    const canvas = runtime.renderer.domElement;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 27,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const path: CanonicalUV[] = Array.from({ length: 35 }, (_, i) => ({ u: 0.24 + i * 0.005, v: 0.4 }));
    const gesture = async (points: CanonicalUV[], delay = 16) => {
      await settled();
      const screens = points.map(uv => studio.screenPoint(uv));
      require(screens.every(Boolean), 'Trajectoire non projetable.');
      const before = studio.exportLook().strokes.length;
      event('pointermove', screens[0]!);
      require(snapshot!.hover?.allowed, `Premier point refusé : ${snapshot!.hover?.label}`);
      event('pointerdown', screens[0]!, 1);
      for (let i = 1; i < screens.length; i++) {
        await wait(delay);
        event('pointermove', screens[i]!, 1);
      }
      event('pointerup', screens.at(-1)!);
      await settled();
      return studio.exportLook().strokes.slice(before);
    };
    progress('Premier dépôt avec allocations pendant l’appui');
    const deposited = await gesture(path);
    const look = studio.exportLook();
    parseLook(JSON.stringify(look));
    report.schema = look.schemaVersion;
    report.depositionStrokes = deposited.length;
    report.continuations = deposited.filter(stroke => stroke.surface?.continuation).length;
    const participating = [...new Set(deposited.flatMap(stroke => stroke.surface?.layerIds ?? []))];
    report.regions = look.layers.filter(layer => participating.includes(layer.id)).map(layer => layer.region);
    require(look.schemaVersion === '0.21.0' &&
      deposited.length > 0 &&
      deposited.every(
        stroke =>
          stroke.surface?.response === 'cosmetic-surface-v1' &&
          stroke.surface.boundary === 'skin-boundary-v1' &&
          stroke.transfer?.model === 'finite-brush-v2',
      ), 'Le geste doit utiliser la surface continue avec finition des bords.');
    require((report.regions as string[]).includes('faceSkin') &&
      (report.regions as string[]).some(region => region.endsWith('Cheek')), 'Le dépôt doit traverser peau et joue.');
    const beforeBlend = await studio.captureProject();
    const positive = beforeBlend.checkpoint.layout.tiles.filter(tile =>
      beforeBlend.checkpoint.material
        .subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4)
        .some(value => value > 0),
    );
    report.paintedLayers = positive.length;
    require(positive.length >= 2, 'Les deux côtés doivent recevoir de la matière.');
    progress('Estompe dans les deux sens');
    set({ tool: 'smudge', brush: 'blending', radius: 0.055, pressure: 0.7 });
    const blended = await gesture([...path].reverse(), 8);
    require(blended.some(
      stroke => (stroke.surface?.layerIds.length ?? 0) >= 2 && stroke.pickup?.model === 'brush-pickup-v2',
    ), 'Estompe non partagée.');
    const afterBlend = await studio.captureProject();
    report.blendChanged = !sameFields(beforeBlend.checkpoint, afterBlend.checkpoint);
    require(report.blendChanged, 'L’estompe doit déplacer la matière.');
    progress('Rejeu et annulation/rétablissement exacts');
    const blendedLook = studio.exportLook();
    report.blendedLook = blendedLook;
    report.pressOf = [...runtime.pressOf];
    await studio.load(blendedLook);
    await settled();
    const replayed = await studio.captureProject();
    await settled();
    await studio.undo();
    await settled();
    const undone = await studio.captureProject();
    require(undone.look.strokes.length < replayed.look.strokes.length, 'La première annulation doit retirer un appui.');
    report.undo1 = {
      strokes: undone.look.strokes.map(s => s.id),
      tick: undone.checkpoint.tick,
      replay: runtime.lastReplay,
    };
    await settled();
    await studio.redo();
    await settled();
    const redone = await studio.captureProject();
    report.redoneStrokes = redone.look.strokes.map(s => s.id);
    report.redoExact = sameFields(replayed.checkpoint, redone.checkpoint);
    require(report.redoExact, 'Rétablissement différent du rejeu.');
    await settled();
    await studio.undo();
    await settled();
    const undone2 = await studio.captureProject();
    report.undo2 = {
      strokes: undone2.look.strokes.map(s => s.id),
      tick: undone2.checkpoint.tick,
      replay: runtime.lastReplay,
    };
    report.undoDifference = {
      scalar: difference(undone.checkpoint.scalar, undone2.checkpoint.scalar),
      material: difference(undone.checkpoint.material, undone2.checkpoint.material),
      brush: difference(undone.checkpoint.brush!.values, undone2.checkpoint.brush!.values),
    };
    report.undoRepeatable = sameFields(undone.checkpoint, undone2.checkpoint);
    require(report.undoRepeatable, 'Annulation non répétable.');
    await settled();
    await studio.load(undone.look);
    await settled();
    report.undoReplayExact = sameFields(undone.checkpoint, (await studio.captureProject()).checkpoint);
    require(report.undoReplayExact, 'Annulation différente du rejeu complet.');
    progress('Archive et référence CPU');
    await studio.loadProject(await decodeProject(await encodeProject(replayed)));
    await settled();
    report.archiveExact = sameFields(replayed.checkpoint, (await studio.captureProject()).checkpoint);
    require(report.archiveExact, 'Archive non exacte.');
    const cpu = new PaintAtlas(1024, runtime.regions.mask(blendedLook), runtime.regions.gridsFor(blendedLook));
    cpu.replay(blendedLook);
    const reference = cpu.checkpoint(blendedLook);
    let fieldError = 0,
      brushError = 0;
    for (let i = 0; i < reference.material.length; i++)
      fieldError = Math.max(fieldError, Math.abs(reference.material[i]! - replayed.checkpoint.material[i]!));
    for (let i = 0; i < reference.brush!.values.length; i++)
      brushError = Math.max(brushError, Math.abs(reference.brush!.values[i]! - replayed.checkpoint.brush!.values[i]!));
    report.fieldError = fieldError;
    report.brushError = brushError;
    require(fieldError < 1e-5 && brushError < 1e-5, 'Écart CPU/GPU trop grand.');
    progress('Survol après réouverture de la même étude vide');
    set({ tool: 'deposit', brush: 'kabuki', radius: 0.045, brushSymmetry: true });
    const hoverAfterRestore = async () => {
      await studio.load(emptyLook);
      await settled();
      const cheek = studio.screenPoint(path[0]!)!;
      event('pointermove', cheek);
      await settled();
      return studio.exportLook().layers.map(layer => layer.region);
    };
    const firstHover = await hoverAfterRestore(),
      secondHover = await hoverAfterRestore();
    require(firstHover.includes('rightCheek') &&
      firstHover.includes('leftCheek'), 'Les deux joues doivent être préparées au survol miroir.');
    require(JSON.stringify(secondHover) ===
      JSON.stringify(firstHover), 'Le même survol après restauration doit préparer les mêmes calques.');
    report.restoredHover = secondHover;
    await studio.loadProject(replayed);
    await settled();
    report.backend = snapshot!.paintingBackend;
    report.renderBackend = snapshot!.backend;
    report.errors = errors;
    require(!errors.length, 'Erreur GPU.');
    report.passed = true;
    // Le pilote capture le rendu avant de libérer la scène.
    (window as unknown as { proofStudio: Studio; proofLook: MakeupLook }).proofStudio = studio;
    (window as unknown as { proofLook: MakeupLook }).proofLook = blendedLook;
    return report;
  } catch (error) {
    studio.dispose();
    return { ...report, passed: false, error: String(error) };
  }
}
