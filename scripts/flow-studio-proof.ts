import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { createFilmLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { advanceTimelineAsync, sumMaterial } from '../packages/paint-engine/src/film';
import { flowEvents } from '../packages/paint-engine/src/flow';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { decodeProject, encodeProject, type MakeupProject } from '../packages/project-io/src/archive';
const options: StudioOptions = {
  tool: 'deposit',
  productId: 'gloss-clear',
  radius: 0.012,
  pressure: 0.7,
  before: false,
  view: 'material',
  lighting: 'raking',
  hairStyle: 'none',
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const yieldWork = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
const equalFields = (a: MakeupProject, b: MakeupProject) => {
  for (const name of ['scalar', 'material'] as const)
    requireProof(
      a.checkpoint[name].every((value, i) => value === b.checkpoint[name][i]),
      'Champs modifiés : ' + name,
    );
};
export function flowStudioFixture() {
  const look = createFilmLook();
  look.title = 'Étalement synthétique · six gestes';
  for (let i = 0; i < 6; i++) {
    const id = ['blush-rose-leftCheek', 'lipstick-carmin-upperLip', 'gloss-clear-lowerLip'][i % 3]!;
    const u = i % 3 === 0 ? 0.73 : 0.5,
      v = i % 3 === 0 ? 0.48 : i % 3 === 1 ? 0.335 : 0.28;
    const stroke: BrushStroke = {
      id: 'flow-studio-' + i,
      layerId: id,
      mode: 'deposit',
      radiusUV: 0.012,
      load: 0.65,
      seed: 41,
      applicator: 'precision-tip',
      transfer: { model: 'finite-brush-v1', flow: 1 },
      material: { model: 'surface-film-v1' },
      samples: [{ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs: 0, simulationTick: 0 }],
    };
    look.strokes.push(stroke);
  }
  look.simulation.tick = 300;
  return look;
}
function moment(project: MakeupProject, id: string) {
  const tile = project.checkpoint.layout.tiles.find(tile => tile.id === id)!;
  let mass = 0,
    radial = 0;
  for (let y = 0; y < tile.height; y++)
    for (let x = 0; x < tile.width; x++) {
      const b = project.checkpoint.material[(tile.offset + y * tile.width + x) * 4 + 1]!;
      mass += b;
      radial += b * ((tile.x + x + 0.5 - 0.5 * 1024) ** 2 + (tile.y + y + 0.5 - 0.72 * 1024) ** 2);
    }
  return radial / mass;
}
function fieldImage(project: MakeupProject) {
  const tile = project.checkpoint.layout.tiles.find(tile => tile.id === 'gloss-clear-lowerLip')!;
  const canvas = document.createElement('canvas');
  canvas.width = tile.width * 4;
  canvas.height = tile.height * 4;
  const context = canvas.getContext('2d')!,
    small = document.createElement('canvas');
  small.width = tile.width;
  small.height = tile.height;
  const pixels = new ImageData(tile.width, tile.height);
  for (let i = 0; i < tile.width * tile.height; i++) {
    const amount = project.checkpoint.material[(tile.offset + i) * 4 + 1]!;
    const value = Math.min(1, Math.sqrt(amount / 0.06));
    pixels.data.set(
      [Math.round(245 - value * 110), Math.round(243 - value * 193), Math.round(237 - value * 144), 255],
      i * 4,
    );
  }
  small.getContext('2d')!.putImageData(pixels, 0, 0);
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
export async function flowStudioProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  capture: (name: string, data: string) => void,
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
    requireProof(state.ready && !state.error && !state.gpuInspectionPending, state.error ?? 'Inspection non terminée.');
    return state;
  };
  const compareReference = async (actual: MakeupProject) => {
    const reference = new PaintAtlas(1024, mask);
    reference.restoreCheckpoint(initial.look, initial.checkpoint);
    reference.configureSimulation(actual.look);
    await advanceTimelineAsync(reference, actual.checkpoint.tick, flowEvents(actual.look), yieldWork);
    const expected = reference.checkpoint(actual.look);
    let maxError = 0;
    for (let i = 0; i < expected.material.length; i++)
      maxError = Math.max(maxError, Math.abs(expected.material[i]! - actual.checkpoint.material[i]!));
    requireProof(maxError < 1e-5, 'Référence CPU divergente : ' + maxError);
    return maxError;
  };
  let initial: MakeupProject;
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
    mask = buildMask(face, 1024);
  try {
    progress('Chargement du vrai Studio à 1024²…');
    await studio.init();
    await studio.load(flowStudioFixture());
    states.push(await settle());
    requireProof(
      !studio.diagnostics().surfaceFlowEnabled,
      'Une ancienne étude ne doit pas être étalée automatiquement.',
    );
    initial = await studio.captureProject();
    const oldJSON = JSON.stringify(initial.look);
    await studio.setSurfaceFlow(true);
    const activated = await studio.captureProject();
    equalFields(initial, activated);
    requireProof(
      activated.look.schemaVersion === '0.4.0' && activated.look.simulation.flowEvents[0]?.tick === 300,
      'Activation rétroactive.',
    );
    requireProof(JSON.stringify(initial.look) === oldJSON, 'Le look source a été modifié.');
    checks.push('v0.3 chargée inchangée ; activation explicite au temps courant sans modifier les champs');
    studio.view('lips');
    await settle();
    capture('Film à 10 s · avant activation', studio.screenshot());
    capture('Liant du gloss · avant', fieldImage(activated));
    const beforeMoment = moment(activated, 'gloss-clear-lowerLip');
    progress('Trente secondes de transport et séchage…');
    const start = performance.now(),
      advancing = studio.advanceSimulation(30);
    requireProof(studio.diagnostics().busy, 'Le rejeu doit verrouiller les commandes pendant l’avance.');
    await advancing;
    const advanceMs = performance.now() - start;
    states.push(await settle());
    const spread = await studio.captureProject(),
      afterMoment = moment(spread, 'gloss-clear-lowerLip');
    const initialTotals = sumMaterial(activated.checkpoint.material, 1024),
      spreadTotals = sumMaterial(spread.checkpoint.material, 1024);
    const total = (value: typeof initialTotals) => value.pigment + value.binder + value.vehicle + value.released;
    const conservationError = Math.max(
      Math.abs(total(initialTotals) - total(spreadTotals)),
      Math.abs(initialTotals.binder - spreadTotals.binder),
      Math.abs(initialTotals.pigment - spreadTotals.pigment),
    );
    requireProof(conservationError < 1e-8, 'Bilan de transport perdu.');
    requireProof(afterMoment > beforeMoment * 1.1, 'Le gloss humide ne s’étale pas.');
    capture('Film à 40 s · après étalement', studio.screenshot());
    capture('Liant du gloss · après 30 s', fieldImage(spread));
    const referenceError = await compareReference(spread);
    checks.push('Trente secondes : gloss étalé, bilan et champs comparés à la référence CPU');
    progress('Annulation et rétablissement asynchrones…');
    await studio.undo();
    requireProof(studio.exportLook().strokes.length === 5, 'Annulation incorrecte.');
    await studio.redo();
    await settle();
    const redone = await studio.captureProject();
    let replayError = 0;
    for (let i = 0; i < spread.checkpoint.material.length; i++)
      replayError = Math.max(replayError, Math.abs(spread.checkpoint.material[i]! - redone.checkpoint.material[i]!));
    requireProof(replayError < 1e-5, 'Historique divergent.');
    checks.push('Annuler/rétablir rejoue la physique et conserve la pause');
    const journal = parseLook(JSON.stringify(studio.exportLook()));
    await studio.load(journal);
    await settle();
    const jsonRestored = await studio.captureProject();
    equalFields(redone, jsonRestored);
    checks.push('JSON v0.4 rejoué sans bloquer tout l’intervalle sur un seul tour');
    progress('Archive exacte et reprise des champs…');
    const archive = await encodeProject(jsonRestored),
      decoded = await decodeProject(archive);
    studio.clear();
    await studio.loadProject(decoded);
    states.push(await settle());
    equalFields(jsonRestored, await studio.captureProject());
    checks.push('Archive .makeup : événements et champs restaurés bit pour bit');
    await studio.setSurfaceFlow(false);
    await studio.advanceSimulation(2);
    const stopped = await studio.captureProject();
    requireProof(
      moment(stopped, 'gloss-clear-lowerLip') === moment(jsonRestored, 'gloss-clear-lowerLip'),
      'Le liant se déplace alors que l’étalement est arrêté.',
    );
    await studio.setSurfaceFlow(true);
    await studio.advanceSimulation(2);
    const continued = await studio.captureProject();
    const continuationError = await compareReference(continued);
    states.push(await settle());
    checks.push('Arrêt/reprise après import : liant immobile à l’arrêt, séchage continu, continuation vérifiée');
    const current = studio.exportLook();
    requireProof(
      !studio.diagnostics().busy && !studio.diagnostics().simulationPlaying,
      'Verrou ou lecture resté actif.',
    );
    const gpu = studio.diagnostics().paintingBackend === 'WebGPU compute';
    if (gpu) requireProof(studio.diagnostics().cpuPaintFields === 0, 'Champs CPU peints présents dans le chemin GPU.');
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      checks,
      states,
      atlas: 1024,
      advanceMs,
      beforeMoment,
      afterMoment,
      referenceError,
      replayError,
      continuationError,
      conservationError,
      initialTotals,
      spreadTotals,
      archiveBytes: archive.length,
      flowEvents: current.schemaVersion === '0.4.0' ? current.simulation.flowEvents : [],
      input:
        'Six gestes synthétiques sur poudre/crème/gloss standard, aucun portrait personnel, aucune écriture IndexedDB.',
      limitations:
        'Durée d’avance mesurée sur ce parcours, pas une mesure GPU pure ou une cadence garantie ; coefficients UV non calibrés.',
    };
  } finally {
    studio.dispose();
  }
}
