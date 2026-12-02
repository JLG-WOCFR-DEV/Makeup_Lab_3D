import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { finiteBrushLook, filmLook, type CanonicalUV } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';

const initialOptions: StudioOptions = {
  tool: 'deposit',
  productId: 'blush-rose',
  radius: 0.045,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const requireCondition = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};

export async function runAvatarPaintProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: (message: string) => void,
  capture: (name: string, image: string) => void,
) {
  const response = await fetch('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/output/playwright/avatar-painted.look.json');
  if (!response.ok) throw new Error('Le geste exporté depuis le studio est absent.');
  const look = parseLook(await response.text());
  requireCondition(
    look.strokes.some(s => s.layerId === 'blush-rose-leftCheek'),
    'Le geste réel doit viser la joue gauche.',
  );
  // Additional deterministic input, separate from the gesture obtained through the real pointer.
  for (const [id, layerId, points, radius] of [
    [
      'proof-right-cheek',
      'blush-rose-rightCheek',
      [
        [0.25, 0.48],
        [0.27, 0.48],
        [0.29, 0.48],
      ],
      0.035,
    ],
    [
      'proof-upper-lip',
      'lipstick-carmin-upperLip',
      [
        [0.47, 0.335],
        [0.5, 0.335],
        [0.53, 0.335],
      ],
      0.018,
    ],
    [
      'proof-lower-lip',
      'lipstick-carmin-lowerLip',
      [
        [0.47, 0.28],
        [0.5, 0.28],
        [0.53, 0.28],
      ],
      0.018,
    ],
    [
      'proof-gloss',
      'gloss-clear-lowerLip',
      [
        [0.47, 0.28],
        [0.5, 0.28],
        [0.53, 0.28],
      ],
      0.018,
    ],
  ] as const) {
    look.strokes.push({
      id,
      layerId,
      mode: 'deposit',
      applicator: 'precision-tip',
      load: 0.65,
      seed: 92,
      radiusUV: radius,
      samples: points.map(([u, v], i) => ({ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs: i * 30 })),
    });
  }
  const finite = new URLSearchParams(location.search).has('finite');
  let prepared = finite ? finiteBrushLook(look) : look;
  if (prepared.schemaVersion === '0.2.0') {
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    const reference = new PaintAtlas(1024, buildMask(face, 1024));
    for (const stroke of prepared.strokes) {
      const layer = prepared.layers.find(layer => layer.id === stroke.layerId)!;
      const product = prepared.products.find(product => product.id === layer.productId)!;
      stroke.transfer = { model: 'finite-brush-v1', flow: 1 };
      stroke.load = prepared.brushReserves[product.id]!;
      reference.applyStroke(stroke, product, layer);
      prepared.brushReserves[product.id] = reference.lastTransfer!.remaining;
    }
  }
  const film = new URLSearchParams(location.search).has('film');
  if (film) {
    const filmed = filmLook(prepared);
    let tick = 0;
    for (const stroke of filmed.strokes) {
      stroke.material = { model: 'surface-film-v1' };
      stroke.samples = stroke.samples.map(sample => ({
        ...sample,
        simulationTick: tick + Math.round(sample.tMs * 0.03),
      }));
      tick = stroke.samples.at(-1)!.simulationTick! + 3;
    }
    filmed.simulation.tick = tick;
    prepared = filmed;
  }
  const fixture = parseLook(JSON.stringify(prepared));
  const avatarManifest = await (await fetch('/assets/avatars/makeup-neutral/manifest.json')).json();
  const expected = JSON.stringify(fixture);
  const studio = new Studio(host, atlas, initialOptions, () => {});
  const report = {
    checkedAt: new Date().toISOString(),
    checks: [] as string[],
    states: [] as ReturnType<Studio['diagnostics']>[],
    colourDeltas: {} as Record<string, number[]>,
    input: { realPointerStrokes: look.strokes.length - 4, syntheticControlStrokes: 4 },
    avatarManifest,
    finiteBrush: finite,
    surfaceFilm: film,
    limitations: [
      avatarManifest.skinTextures
        ? 'PBR couleur et rugosité ; normal maps, SSS, cornée et grooms non reproduits.'
        : 'Matériau de travail sans peau réaliste.',
      'Placement anatomique basé sur le mapping frontal expérimental.',
      'Les captures ne sont pas un benchmark de photoréalisme.',
    ],
  };
  const settle = async () => {
    const deadline = performance.now() + 15000;
    for (let i = 0; i < 4; i++) await frame();
    while (studio.diagnostics().gpuInspectionPending && performance.now() < deadline) await frame();
    const snapshot = studio.diagnostics();
    requireCondition(
      snapshot.ready && !snapshot.error && !snapshot.gpuInspectionPending,
      snapshot.error ?? 'Le moteur ne se stabilise pas.',
    );
    return snapshot;
  };
  const snapshotPixels = async () => {
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return {
      image: image.src,
      pixels: ctx.getImageData(0, 0, image.width, image.height).data,
      width: image.width,
      height: image.height,
    };
  };
  try {
    await studio.init();
    requireCondition(studio.diagnostics().ready, studio.diagnostics().error ?? 'Le studio ne démarre pas.');
    await studio.load(fixture);
    await settle();
    const originalMass = studio.diagnostics().mass;
    requireCondition(originalMass > 0, 'Le rejeu ne produit pas de pigment.');
    const anchors: CanonicalUV[] = [
      { u: 0.73, v: 0.48 },
      { u: 0.27, v: 0.48 },
      { u: 0.5, v: 0.335 },
      { u: 0.5, v: 0.28 },
    ];
    for (const avatar of ['canonical', 'metahuman', 'canonical', 'metahuman'] as const) {
      status('Vérification du look sur ' + avatar + '…');
      const switchError = await studio.switchAvatar(avatar);
      requireCondition(!switchError, switchError ?? 'Changement de surface impossible.');
      studio.setOptions(initialOptions);
      studio.view('front');
      const snapshot = await settle();
      report.states.push(snapshot);
      requireCondition(
        JSON.stringify(studio.exportLook()) === expected,
        'Le changement de surface altère le look portable.',
      );
      requireCondition(
        Math.abs(snapshot.mass - originalMass) < 1e-8,
        'Le changement de surface altère la quantité de pigment.',
      );
      if (avatar === 'metahuman')
        requireCondition(snapshot.triangles === 59426, 'Le MetaHuman attendu n’est pas rendu.');
      if (report.colourDeltas[avatar]) continue;
      const painted = await snapshotPixels();
      capture(avatar + ' — même look', painted.image);
      studio.setOptions({ ...initialOptions, before: true });
      await settle();
      const bare = await snapshotPixels();
      capture(avatar + ' — avant', bare.image);
      const rect = host.getBoundingClientRect();
      report.colourDeltas[avatar] = anchors.map(anchor => {
        const point = studio.screenPoint(anchor);
        requireCondition(!!point, 'Une région canonique ne se projette pas sur ' + avatar);
        const x = Math.round(((point!.x - rect.left) / rect.width) * painted.width);
        const y = Math.round(((point!.y - rect.top) / rect.height) * painted.height);
        let delta = 0,
          count = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const index = ((y + dy) * painted.width + x + dx) * 4;
            for (let channel = 0; channel < 3; channel++) {
              delta += Math.abs(painted.pixels[index + channel]! - bare.pixels[index + channel]!);
              count++;
            }
          }
        return delta / count;
      });
      requireCondition(
        report.colourDeltas[avatar]!.every(delta => Number.isFinite(delta) && delta > 1),
        'Une région ne montre pas le maquillage sur ' + avatar + ': ' + report.colourDeltas[avatar],
      );
      report.checks.push(avatar + ': différences avant/après mesurées sur les quatre régions');
    }
    studio.setOptions(initialOptions);
    await settle();
    await studio.undo();
    const undone = await settle();
    requireCondition(
      undone.strokes === fixture.strokes.length - 1 && undone.mass < originalMass,
      'Undo ne retire pas le dernier geste.',
    );
    await studio.redo();
    const redone = await settle();
    requireCondition(
      JSON.stringify(studio.exportLook()) === expected && Math.abs(redone.mass - originalMass) < 1e-8,
      'Redo ne restaure pas le même look.',
    );
    report.checks.push('Deux allers-retours de surface, look JSON identique et masse conservée');
    report.checks.push('Undo/redo sur MetaHuman : look et quantité restaurés');
    await studio.load(parseLook(expected));
    const reloaded = await settle();
    requireCondition(
      reloaded.avatar === 'metahuman' &&
        JSON.stringify(studio.exportLook()) === expected &&
        Math.abs(reloaded.mass - originalMass) < 1e-8,
      'Le rejeu importé sur MetaHuman diffère.',
    );
    requireCondition(
      reloaded.paintingBackend !== 'WebGPU compute' || reloaded.cpuPaintFields === 0,
      'La peinture GPU a créé des champs de peinture CPU.',
    );
    report.checks.push('Import/rejeu sur MetaHuman après remplacement des ressources de peinture');
    for (const [view, anchor] of [
      ['left', anchors[0]!],
      ['right', anchors[1]!],
      ['lips', anchors[2]!],
    ] as const) {
      studio.view(view);
      await settle();
      requireCondition(!!studio.screenPoint(anchor), 'Le point peint ne se projette pas dans la vue ' + view);
      capture('metahuman — ' + view, studio.screenshot());
    }
    report.states.push(reloaded);
    report.checks.push('Vues ¾ gauche/droite et lèvres capturées');
    if (finite) {
      const beforeRefill = studio.exportLook(),
        massBefore = studio.diagnostics().mass;
      studio.setOptions({ ...initialOptions, brushLoad: 0.9 });
      studio.refillBrush();
      await settle();
      const refilled = studio.exportLook();
      requireCondition(
        refilled.schemaVersion !== '0.1.0' && refilled.brushReserves['blush-rose'] === 0.9,
        'La recharge ne restaure pas la quantité choisie.',
      );
      requireCondition(
        JSON.stringify(refilled.strokes) === JSON.stringify(beforeRefill.strokes) &&
          Math.abs(studio.diagnostics().mass - massBefore) < 1e-8,
        'La recharge modifie la peau.',
      );
      await studio.load(parseLook(expected));
      await settle();
      requireCondition(
        JSON.stringify(studio.exportLook()) === expected,
        'L’import ne restaure pas les réserves enregistrées.',
      );
      report.checks.push('Recharge sans modifier la peau ; réserves restaurées par import');
    }
    if (film) {
      studio.view('lips');
      await settle();
      const before = studio.diagnostics();
      capture('matière — fraîche', studio.screenshot());
      await studio.advanceSimulation(30);
      const after = await settle();
      capture('matière — après 30 s', studio.screenshot());
      requireCondition(
        Math.abs(after.materialTotals.pigment - before.materialTotals.pigment) < 1e-8 &&
          Math.abs(after.materialTotals.binder - before.materialTotals.binder) < 1e-8,
        'Le séchage retire pigment ou liant.',
      );
      requireCondition(after.materialTotals.vehicle < before.materialTotals.vehicle, 'Le véhicule ne sèche pas.');
      const sum = (state: typeof before) => Object.values(state.materialTotals).reduce((a, b) => a + b, 0);
      requireCondition(Math.abs(sum(after) - sum(before)) < 1e-8, 'Le bilan matière du séchage dérive.');
      report.states.push(after);
      report.checks.push('30 secondes : pigment/liant conservés, véhicule vers matière libérée');
      await studio.load(parseLook(expected));
      await settle();
      requireCondition(JSON.stringify(studio.exportLook()) === expected, 'Le temps enregistré n’est pas restauré.');
    }
    return { ...report, passed: true };
  } catch (error) {
    throw Object.assign(new Error(error instanceof Error ? error.message : String(error)), {
      proof: { ...report, passed: false, currentState: studio.diagnostics() },
    });
  } finally {
    studio.dispose();
  }
}
