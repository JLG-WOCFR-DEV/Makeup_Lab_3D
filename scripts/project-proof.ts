import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { projectFixture } from './project-fixture';
import { decodeProject, encodeProject, type MakeupProject } from '../packages/project-io/src/archive';
import { readLocalProject, writeLocalProject, removeProofProject } from '../apps/web-studio/src/project-storage';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { unzipSync, zipSync } from 'fflate';
const options: StudioOptions = {
  tool: 'deposit',
  productId: 'blush-rose',
  radius: 0.045,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
const equalFields = (a: MakeupProject, b: MakeupProject) => {
  requireProof(JSON.stringify(a.look) === JSON.stringify(b.look), 'Look différent après restauration.');
  for (const field of ['scalar', 'material'] as const) {
    requireProof(a.checkpoint[field].length === b.checkpoint[field].length, 'Taille de champ différente.');
    for (let i = 0; i < a.checkpoint[field].length; i++)
      requireProof(a.checkpoint[field][i] === b.checkpoint[field][i], `Bits différents dans ${field}, cellule ${i}.`);
  }
};
export async function projectProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  capture: (name: string, data: string) => void,
) {
  const instance = new Studio(host, atlas, options, () => {}),
    checks: string[] = [],
    states: ReturnType<Studio['diagnostics']>[] = [];
  const key = 'proof-' + crypto.randomUUID();
  const pixels = async () => {
    const image = new Image();
    image.src = instance.screenshot();
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return { image: image.src, data: context.getImageData(0, 0, image.width, image.height).data };
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) await frame();
    const deadline = performance.now() + 15000;
    while (instance.diagnostics().gpuInspectionPending && performance.now() < deadline) await frame();
    const state = instance.diagnostics();
    requireProof(state.ready && !state.error && !state.gpuInspectionPending, state.error ?? 'Rendu non stabilisé.');
    return state;
  };
  try {
    await instance.init();
    requireProof(instance.diagnostics().ready, instance.diagnostics().error ?? 'Initialisation impossible.');
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
      mask = buildMask(canonical, 1024);
    instance.load(projectFixture(mask));
    await settle();
    const before = await instance.captureProject();
    requireProof(before.look.strokes.length === 20, 'Vingt gestes requis.');
    checks.push('Capture de vingt gestes mixtes au temps enregistré');
    for (let i = 0; i < 5; i++) await instance.undo();
    await settle();
    requireProof(instance.exportLook().strokes.length === 15, 'Annulation incorrecte.');
    for (let i = 0; i < 5; i++) await instance.redo();
    await settle();
    equalFields(before, await instance.captureProject());
    checks.push('Annuler cinq puis rétablir cinq : champs exactement identiques');
    const archive = await encodeProject(before),
      decoded = await decodeProject(archive);
    equalFields(before, decoded);
    checks.push('ZIP et SHA-256 : champs Float32 conservés sans perte');
    equalFields(before, await decodeProject(zipSync(unzipSync(archive), { level: 6 })));
    checks.push('Archive DEFLATE lue dans le worker du navigateur');
    const damaged = unzipSync(archive);
    damaged['paint.bin']![0] = damaged['paint.bin']![0]! ^ 1;
    let corruptionRefused = false;
    try {
      await decodeProject(zipSync(damaged, { level: 0 }));
    } catch {
      corruptionRefused = true;
    }
    requireProof(corruptionRefused, 'La corruption du binaire doit être refusée.');
    equalFields(before, await instance.captureProject());
    checks.push('Binaire corrompu refusé avant toute modification de l’étude');
    await writeLocalProject(archive, key);
    const stored = await readLocalProject(key);
    requireProof(!!stored, 'Écriture IndexedDB absente.');
    equalFields(before, await decodeProject(stored!));
    checks.push('IndexedDB : transaction validée, base rouverte et copie relue');
    instance.view('lips');
    await settle();
    const imageBefore = await pixels();
    capture('Avant remplacement des ressources', imageBefore.image);
    instance.clear();
    await settle();
    await instance.loadProject(decoded);
    states.push(await settle());
    equalFields(before, await instance.captureProject());
    const imageAfter = await pixels();
    capture('Après import .makeup sans rejeu', imageAfter.image);
    let maxPixelError = 0;
    for (let i = 0; i < imageBefore.data.length; i++)
      maxPixelError = Math.max(maxPixelError, Math.abs(imageBefore.data[i]! - imageAfter.data[i]!));
    requireProof(maxPixelError <= 1, 'Le rendu local a changé après reprise : ' + maxPixelError);
    checks.push('Ressources remplacées : reprise exacte depuis les champs, sans rejouer les gestes');
    const wrong = { ...decoded, maskSha256: '0'.repeat(64) };
    let refused = false;
    try {
      await instance.loadProject(wrong);
    } catch {
      refused = true;
    }
    requireProof(refused, 'Le mauvais masque doit être refusé.');
    equalFields(before, await instance.captureProject());
    checks.push('Checkpoint incompatible refusé ; étude courante conservée');
    const cpu = new PaintAtlas(1024, mask);
    cpu.restoreCheckpoint(before.look, before.checkpoint);
    const copied = cpu.checkpoint(before.look);
    equalFields(before, { ...before, checkpoint: copied });
    checks.push('Les mêmes bits de champs sont restaurables dans la référence CPU');
    const dryTick = before.checkpoint.tick + 900;
    cpu.advanceToTick(dryTick);
    await instance.advanceSimulation(30);
    states.push(await settle());
    const after = await instance.captureProject(),
      reference = cpu.checkpoint(after.look);
    let maxError = 0;
    for (let i = 0; i < reference.material.length; i++)
      maxError = Math.max(maxError, Math.abs(reference.material[i]! - after.checkpoint.material[i]!));
    requireProof(maxError < 1e-5, 'Séchage après import divergent : ' + maxError);
    checks.push('Séchage de trente secondes après reprise, comparaison à la référence CPU');
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      checks,
      states,
      archiveBytes: archive.length,
      checkpointBytes: before.checkpoint.scalar.byteLength + before.checkpoint.material.byteLength,
      checkpointCells: before.checkpoint.layout.count,
      postRestoreDryMaxError: maxError,
      restoreImageMaxError: maxPixelError,
      input: 'Vingt gestes synthétiques, dont quatre historiques ; aucune image personnelle.',
      limitations:
        'Restauration de champs numériques exacts ; aucune promesse de pixels identiques entre matériels différents ni benchmark de durée interactive.',
    };
  } finally {
    await removeProofProject(key);
    instance.dispose();
  }
}
