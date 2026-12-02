import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { parseLook } from '../packages/domain/src/parse-look';
import { pickupFixture, pickupStroke } from './pickup-qualification';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { decodeProject, encodeProject, type MakeupProject } from '../packages/project-io/src/archive';
import { sumMaterial } from '../packages/paint-engine/src/film';
import { toolAmount } from '../packages/paint-engine/src/pickup';
const options: StudioOptions = {
  tool: 'smudge',
  productId: 'blush-rose',
  radius: 0.025,
  pressure: 0.8,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'none',
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
function equalFields(a: MakeupProject, b: MakeupProject) {
  for (const field of ['scalar', 'material'] as const)
    requireProof(
      a.checkpoint[field].every((value, i) => value === b.checkpoint[field][i]),
      'Champ différent : ' + field,
    );
  requireProof(
    a.checkpoint.brush!.values.every((value, i) => value === b.checkpoint.brush!.values[i]),
    'Réserve différente.',
  );
}
const balance = (project: MakeupProject) =>
  Object.values(sumMaterial(project.checkpoint.material, 1024)).reduce((a, b) => a + b, 0) +
  project.checkpoint.scalar.reduce((a, b) => a + b, 0) / 1024 ** 2 +
  project.checkpoint.brush!.values.reduce((a, b) => a + b, 0);
export async function pickupStudioProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  capture: (label: string, data: string) => void,
  progress: (message: string) => void,
) {
  const studio = new Studio(host, atlas, options, () => {}),
    checks: string[] = [],
    states: ReturnType<Studio['diagnostics']>[] = [];
  const settle = async () => {
    for (let i = 0; i < 4; i++) await frame();
    const deadline = performance.now() + 20000;
    while (studio.diagnostics().gpuInspectionPending && performance.now() < deadline) await frame();
    const state = studio.diagnostics();
    requireProof(state.ready && !state.error && !state.gpuInspectionPending, state.error ?? 'Inspection incomplète.');
    return state;
  };
  try {
    progress('Préparation du vrai Studio…');
    await studio.init();
    let look = pickupFixture();
    await studio.load(look);
    await settle();
    const baseline = await studio.captureProject();
    capture('Avant le prélèvement', studio.screenshot());
    const lift = pickupStroke(look.products[0]!, 'studio-lift');
    lift.radiusUV = 0.035;
    lift.samples[0]!.uv.u = 0.7;
    lift.samples.push({ ...lift.samples[0]!, uv: { u: 0.78, v: 0.48 }, tMs: 400 });
    look.strokes.push(lift);
    progress('Prélèvement et conservation entre gestes…');
    await studio.load(look);
    states.push(await settle());
    const carried = await studio.captureProject();
    requireProof(studio.diagnostics().blenderReserve > 0, 'La réserve portée doit être visible.');
    const place = pickupStroke(look.products[0]!, 'studio-place', true);
    place.radiusUV = 0.035;
    place.samples[0]!.uv.u = 0.23;
    place.samples.push({ ...place.samples[0]!, uv: { u: 0.31, v: 0.48 }, tMs: 400 });
    look.strokes.push(place);
    await studio.load(look);
    states.push(await settle());
    const transferred = await studio.captureProject();
    capture('Après transfert vers l’autre joue', studio.screenshot());
    const tile = transferred.checkpoint.layout.tiles.find(tile => tile.id === 'blush-rose-rightCheek')!;
    requireProof(
      transferred.checkpoint.scalar
        .subarray(tile.offset, tile.offset + tile.width * tile.height)
        .some(value => value > 0),
      'Le produit historique doit aussi être redéposé.',
    );
    const conservationError = Math.abs(balance(transferred) - balance(baseline));
    requireProof(conservationError < 1e-8, 'Bilan du transfert perdu.');
    checks.push('Matière historique et nouvelle retenue entre gestes, puis redéposée sur l’autre joue');
    progress('Nettoyage, annulation et rétablissement…');
    await studio.cleanBlender();
    states.push(await settle());
    const cleaned = await studio.captureProject();
    requireProof(
      toolAmount(cleaned.checkpoint.brush!.values) === 0 && toolAmount(cleaned.checkpoint.brush!.values, 4) > 0,
      'Nettoyage sans bilan.',
    );
    requireProof(
      cleaned.checkpoint.scalar.every((value, i) => value === transferred.checkpoint.scalar[i]) &&
        cleaned.checkpoint.material.every((value, i) => value === transferred.checkpoint.material[i]),
      'Nettoyer doit laisser le visage inchangé.',
    );
    await studio.undo();
    await settle();
    equalFields(transferred, await studio.captureProject());
    await studio.redo();
    await settle();
    equalFields(cleaned, await studio.captureProject());
    await studio.undo();
    await studio.undo();
    await settle();
    requireProof(
      studio.exportLook().strokes.length === 7 && studio.diagnostics().blenderReserve > 0,
      'Deux annulations incorrectes.',
    );
    await studio.redo();
    await studio.redo();
    await settle();
    equalFields(cleaned, await studio.captureProject());
    checks.push('Nettoyage réversible ; annuler/rétablir le nettoyage puis le geste retrouve les mêmes champs');
    progress('Archive exacte avec estompeur chargé…');
    const archive = await encodeProject(transferred),
      decoded = await decodeProject(archive);
    studio.clear();
    await studio.loadProject(decoded);
    states.push(await settle());
    equalFields(transferred, await studio.captureProject());
    requireProof(studio.diagnostics().blenderReserve > 0, 'Réserve absente après import.');
    checks.push('Archive .makeup v2 : champs et réserve chargée restaurés bit pour bit');
    const corrupted = structuredClone(decoded);
    corrupted.checkpoint.brush!.values[0] = 1;
    let refused = false;
    try {
      await studio.loadProject(corrupted);
    } catch {
      refused = true;
    }
    requireProof(refused, 'Capacité corrompue non refusée.');
    equalFields(transferred, await studio.captureProject());
    checks.push('Réserve invalide refusée avant toute mutation de l’étude');
    await studio.load(parseLook(JSON.stringify(transferred.look)));
    await settle();
    equalFields(transferred, await studio.captureProject());
    checks.push('Rejeu JSON v0.5 : réserve reconstruite sans lire l’ancien checkpoint');
    await studio.loadProject(decoded);
    await studio.advanceSimulation(2);
    states.push(await settle());
    const afterTime = await studio.captureProject();
    requireProof(
      afterTime.checkpoint.brush!.values.every((value, i) => value === transferred.checkpoint.brush!.values[i]),
      'Le modèle v1 ne doit pas sécher sur l’outil.',
    );
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
      reference = new PaintAtlas(1024, buildMask(face, 1024));
    reference.restoreCheckpoint(transferred.look, transferred.checkpoint);
    reference.advanceToTick(60);
    const expected = reference.checkpoint(afterTime.look);
    let continuationError = 0;
    for (let i = 0; i < expected.material.length; i++)
      continuationError = Math.max(
        continuationError,
        Math.abs(expected.material[i]! - afterTime.checkpoint.material[i]!),
      );
    requireProof(continuationError < 1e-5, 'Séchage après reprise divergent.');
    checks.push('Le visage peut sécher après import pendant que la matière portée reste conservée');
    if (studio.diagnostics().paintingBackend === 'WebGPU compute')
      requireProof(studio.diagnostics().cpuPaintFields === 0, 'Champs CPU peints présents dans le chemin GPU.');
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      checks,
      states,
      conservationError,
      continuationError,
      archiveBytes: archive.length,
      carriedBeforeSecondStroke: Array.from(carried.checkpoint.brush!.values),
      carriedAfterSecondStroke: Array.from(transferred.checkpoint.brush!.values),
      input:
        'Six dépôts synthétiques, deux gestes d’estompe, nettoyage ; aucun portrait personnel et aucune écriture IndexedDB.',
      limitations:
        'Réserves séparées par produit ; aucun mélange chimique, géodésique ou séchage sur l’outil. Le parcours ne constitue pas un benchmark 1080p.',
    };
  } finally {
    studio.dispose();
  }
}
