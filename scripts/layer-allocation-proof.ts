// Preuve isolée de layer-allocation-v1 sur le vrai moteur : aucune lecture ni écriture IndexedDB.
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { applicationKit } from '../apps/web-studio/src/kit';
import {
  STUDY_CAPACITY_V2,
  studyCapacity,
  type CanonicalUV,
  type FaceRegion,
  type CosmeticProduct,
} from '../packages/domain/src';
import { regionAt, type CanonicalFace } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { decodeProject, encodeProject } from '../packages/project-io/src/archive';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const same = (a: Float32Array, b: Float32Array, length = a.length) => {
  const x = new Uint32Array(a.buffer, a.byteOffset, length),
    y = new Uint32Array(b.buffer, b.byteOffset, length);
  for (let i = 0; i < length; i++) if (x[i] !== y[i]) return false;
  return true;
};
const sameFields = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  a.scalar.length === b.scalar.length &&
  same(a.scalar, b.scalar) &&
  same(a.material, b.material) &&
  (!a.brush || !b.brush || same(a.brush.values, b.brush.values));
const free = (id: string) => applicationKit([id])[0]!;

export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'blush-rose-free',
    brush: 'angled',
    radius: 0.03,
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
    gpu: unknown;
    renderer: THREE.WebGPURenderer;
    layerJob: Promise<void> | null;
    lastReplay: { fromBoundary: number } | null;
    regions: { mask(look: unknown): Uint8Array; gridsFor(look: unknown): ConstructorParameters<typeof PaintAtlas>[2] };
    extendStudy(product: CosmeticProduct, regions: readonly FaceRegion[]): Promise<void>;
  };
  const report: Record<string, unknown> = {},
    errors: string[] = [];
  const progress = (label: string) => {
    document.querySelector('#status')!.textContent = label;
  };
  const set = (patch: Partial<StudioOptions>) => {
    Object.assign(options, patch);
    studio.setOptions({ ...options });
  };
  const settled = async () => {
    while (runtime.layerJob) await runtime.layerJob.catch(() => undefined);
    await wait(60);
    while (!studio.canMutate()) {
      if (snapshot!.error) throw new Error(snapshot!.error);
      await wait(30);
    }
  };
  const add = async (product: CosmeticProduct) => {
    await settled();
    await studio.addProduct(product);
    await settled();
  };
  try {
    progress('Initialisation');
    await studio.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    studio.configureReplay({ scheduler: 'timeout' });
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    await studio.setKit(applicationKit(['blush-rose', 'lipstick-carmin']));
    await settled();
    report.startLayers = studio.getLayers().length;
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 23,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    /** Point visible au centre de la région, trouvé sur le masque du look. */
    const pointOf = (region: FaceRegion): CanonicalUV => {
      const candidates: CanonicalUV[] = [];
      for (let u = 0.02; u < 1; u += 0.01)
        for (let v = 0.02; v < 1; v += 0.01)
          if (regionAt(runtime.face, { u, v }, 'p1-regions-v5') === region && studio.screenPoint({ u, v }))
            candidates.push({ u, v });
      if (!candidates.length) throw new Error(`Région introuvable : ${region}`);
      return candidates[candidates.length >> 1]!;
    };
    const stroke = async (region: FaceRegion, held = false) => {
      await settled();
      const at = pointOf(region),
        point = studio.screenPoint(at)!;
      event('pointermove', point);
      if (!snapshot.hover?.allowed) throw new Error(`Zone refusée : ${snapshot.hover?.label}`);
      const before = studio.exportLook().strokes.length;
      event('pointerdown', point, 1);
      const preparing = !!runtime.layerJob,
        interactive = snapshot.interactive;
      for (let i = 1; i <= 8; i++) {
        event('pointermove', { x: point.x + i * 2.5, y: point.y + i }, 1);
        if (!held) await wait(4);
      }
      event('pointerup', { x: point.x + 20, y: point.y + 8 });
      await settled();
      const look = studio.exportLook();
      return {
        preparing,
        interactive,
        added: look.strokes.length - before,
        samples: look.strokes.at(-1)?.samples.length ?? 0,
        layer: look.strokes.at(-1)?.layerId,
      };
    };
    studio.view('front');
    await wait(300);
    progress('Geste sur une zone d’usage');
    report.primary = await stroke('rightCheek');
    progress('Ajout en cours d’étude');
    const before = await studio.captureProject();
    let started = performance.now();
    await add(free('fard-taupe'));
    report.addMs = Math.round(performance.now() - started);
    const added = await studio.captureProject();
    report.fieldsIntact =
      same(added.checkpoint.scalar, before.checkpoint.scalar, before.checkpoint.scalar.length) &&
      same(added.checkpoint.material, before.checkpoint.material, before.checkpoint.material.length);
    report.reserveIntact = same(
      added.checkpoint.brush!.values,
      before.checkpoint.brush!.values,
      before.checkpoint.brush!.values.length,
    );
    set({ productId: 'fard-taupe-free' });
    await wait(50);
    report.addedStroke = await stroke('rightEyelid');
    progress('Contact sur une zone non réservée');
    set({ productId: 'blush-rose-free' });
    await wait(50);
    report.contactStroke = await stroke('leftEyelid', true);
    report.contactKept = report.contactStroke as {
      added: number;
      samples: number;
      preparing: boolean;
      interactive: boolean;
    };
    progress('Historique exact après ajout');
    const look = studio.exportLook();
    await studio.load(look);
    await add(free('fard-prune'));
    set({ productId: 'fard-prune-free' });
    await wait(50);
    await stroke('leftEyelid');
    await studio.undo();
    report.undoFromBoundary = runtime.lastReplay?.fromBoundary;
    report.strokesBeforeAdd = look.strokes.length;
    const undone = await studio.captureProject();
    await studio.redo();
    const redone = await studio.captureProject();
    await studio.undo();
    report.undoRepeatable = sameFields(undone.checkpoint, (await studio.captureProject()).checkpoint);
    await studio.load(studio.exportLook());
    const replayed = await studio.captureProject();
    report.undoMatchesFullReplay = sameFields(undone.checkpoint, replayed.checkpoint);
    report.redoKept = redone.look.strokes.length === undone.look.strokes.length + 1;
    progress('Archive');
    await studio.loadProject(await decodeProject(await encodeProject(replayed)));
    report.archiveExact = sameFields(replayed.checkpoint, (await studio.captureProject()).checkpoint);
    progress('Référence CPU');
    // Mêmes masque et grilles que le studio pour ce look (v5 à la création du banc, v8 depuis la queue des sourcils).
    const reference = new PaintAtlas(
      1024,
      runtime.regions.mask(replayed.look),
      runtime.regions.gridsFor(replayed.look),
    );
    reference.replay(replayed.look);
    const cpu = reference.checkpoint(replayed.look);
    let fieldError = 0;
    for (let i = 0; i < cpu.material.length; i++)
      fieldError = Math.max(fieldError, Math.abs(cpu.material[i]! - replayed.checkpoint.material[i]!));
    report.fieldError = fieldError;
    progress('Capacité');
    let added8 = 0,
      refusal = '';
    const addTimes: number[] = [];
    for (const id of [
      'poudre-libre-transparente',
      'fond-teint-clair',
      'mascara-noir',
      'crayon-sourcils-brun',
      'fard-bronze',
      'gloss-clear',
      'fond-teint-dore',
      'highlighter-champagne',
      'bronzer-poudre-terre',
    ]) {
      try {
        started = performance.now();
        await add(free(id));
        addTimes.push(Math.round(performance.now() - started));
        added8++;
      } catch (error) {
        refusal = error instanceof Error ? error.message : String(error);
        break;
      }
    }
    report.preparedProducts = added8;
    report.preparationRefusal = refusal;
    for (const id of ['fond-teint-clair', 'fond-teint-dore', 'highlighter-champagne', 'fard-prune']) {
      await settled();
      const product = free(id);
      await runtime.extendStudy(product, product.allowedRegions);
    }
    await settled();
    report.products = studio.getProducts().length;
    report.layers = studio.getLayers().length;
    report.cells = (await studio.captureProject()).checkpoint.layout.count;
    report.schema = studio.exportLook().schemaVersion;
    report.addTimes = addTimes;
    const full = await studio.captureProject();
    await studio.loadProject(await decodeProject(await encodeProject(full)));
    report.fullStudyArchived = sameFields(full.checkpoint, (await studio.captureProject()).checkpoint);
    report.backend = snapshot!.paintingBackend;
    report.renderBackend = snapshot!.backend;
    report.errors = errors;
    const contact = report.contactStroke as { added: number; samples: number; interactive: boolean },
      addedStroke = report.addedStroke as { added: number };
    const gpu = !!runtime.gpu;
    report.passed =
      report.startLayers === 0 &&
      report.fieldsIntact &&
      report.reserveIntact &&
      addedStroke.added === 1 &&
      contact.added === 1 &&
      contact.samples >= 2 &&
      contact.interactive &&
      (!gpu || (report.contactStroke as { preparing: boolean }).preparing) &&
      report.undoFromBoundary === look.strokes.length &&
      report.undoRepeatable &&
      report.undoMatchesFullReplay &&
      report.redoKept &&
      report.archiveExact &&
      fieldError < 1e-5 &&
      added8 === 9 &&
      !refusal &&
      studyCapacity({ schemaVersion: String(report.schema) } as Parameters<typeof studyCapacity>[0]) ===
        STUDY_CAPACITY_V2 &&
      Number(report.layers) > 32 &&
      Number(report.cells) > 2_000_000 &&
      report.fullStudyArchived &&
      !errors.length;
    if (!report.passed) throw new Error(JSON.stringify(report));
    return report;
  } finally {
    studio.dispose();
  }
}
