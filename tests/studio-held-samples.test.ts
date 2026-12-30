import { expect, it, vi } from 'vitest';
import { bareStudio } from './bare-studio';
import { pointer, pressIntake } from './fake-press-host';

/** File d'une zone en préparation : chaque appui reste un geste, avec ses options, et un appui annulé ne dépose rien. */
function harness() {
  const kit = pressIntake(),
    { intake, host } = kit;
  intake.gate.layer = Promise.resolve();
  const down = (press: number, start: number, productId: string) => {
    Object.assign(intake, { press, strokeStart: start, pointerId: 1 });
    host.options = { ...host.options, productId };
  };
  const hold = (x: number, at: number, uv?: { u: number; v: number }) =>
    intake.hold(pointer('pointermove', x), host.hit(x, 0)!, at, uv);
  return { ...kit, down, hold };
}

it('deux appuis rapides sous allocation restent deux gestes, chacun avec sa teinte', () => {
  const { intake, host, log, down, hold } = harness();
  down(1, 100, 'a');
  hold(1, 110);
  hold(2, 120);
  intake.holdEnd(false);
  down(2, 200, 'b');
  hold(3, 205);
  const flush = vi.spyOn(intake, 'flush');
  intake.layerDone(true);
  // Aucune clôture du rejeu ne vide le tampon tactile de l'appui en cours (arbitrage de 80 ms).
  expect(flush).not.toHaveBeenCalled();
  expect(log).toEqual(['g1a:1@10', 'g1a:2@20', 'fin g1a', 'g2b:3@5']);
  // L'appui en cours garde son origine et ses options.
  expect(intake.press).toBe(2);
  expect(intake.strokeStart).toBe(200);
  expect(host.options.productId).toBe('b');
});

it('un appui annulé pendant l’allocation ne dépose pas ses échantillons en attente', () => {
  const { intake, log, down, hold } = harness();
  down(1, 0, 'a');
  hold(1, 5);
  intake.holdEnd(true);
  intake.pointerId = null;
  intake.layerDone(true);
  expect(log).toEqual([]);
});

it('une allocation échouée abandonne la file', () => {
  const { intake, log, down, hold } = harness();
  down(1, 0, 'a');
  hold(1, 5);
  intake.layerDone(false);
  expect(log).toEqual([]);
  expect(intake.held).toEqual([]);
});

it('un changement de produit entre deux échantillons du même appui clôt le geste, et l’UV reçue est celle rejouée', () => {
  const { intake, host, log, strokes, down, hold } = harness();
  down(1, 0, 'a');
  hold(1, 5, { u: 0.1, v: 0.2 });
  host.options = { ...host.options, productId: 'b' };
  hold(2, 9, { u: 0.3, v: 0.2 });
  intake.layerDone(true);
  expect(log).toEqual(['g1a:1@5', 'fin g1a', 'g1b:2@9']);
  expect(strokes.map(stroke => stroke.samples.map(sample => sample.uv.u))).toEqual([[0.1], [0.3]]);
});

function steadyHarness() {
  const kit = pressIntake({ brushStabilization: 'steady' });
  kit.intake.gate.layer = Promise.resolve();
  Object.assign(kit.intake, { press: 1, pointerId: 1 });
  for (let i = 0; i <= 12; i++) kit.intake.receive(pointer('pointermove', 300 + i * 3), undefined, 10 + i * 16);
  return kit;
}

it('un trait stabilisé pendant l’allocation est retenu lissé, mené jusqu’au pointeur, puis clos', () => {
  const { intake } = steadyHarness();
  intake.end(pointer('pointerup', 336));
  const samples = intake.held.filter(entry => entry.kind === 'sample');
  expect(intake.held.at(-1)!.kind).toBe('end');
  expect(intake.held.filter(entry => entry.kind === 'end')).toHaveLength(1);
  expect(samples.at(-1)!.uv!.u).toBeCloseTo(0.336, 12);
  // Un seul trait : positions et heures avancent toujours, aucun retour vers une ancienne position.
  for (let i = 1; i < samples.length; i++) {
    expect(samples[i]!.uv!.u).toBeGreaterThan(samples[i - 1]!.uv!.u);
    expect(samples[i]!.at).toBeGreaterThan(samples[i - 1]!.at);
  }
});

it('un appui annulé ne prolonge pas le trait stabilisé', () => {
  const { intake } = steadyHarness();
  intake.end(pointer('pointercancel', 336));
  expect(intake.held).toEqual([]);
});

/** Vrai studio : seuls la visée et le dépôt sont journalisés. */
function draftStudio() {
  const log: string[] = [];
  const studio = bareStudio({
    snapshot: { ready: true, error: null, preparingShaders: false },
    options: { tool: 'deposit', productId: 'a' },
    look: { strokes: [] },
    recoveryKey: () => (studio.intake.pointerId === null ? 'k' : null),
    commitFaceEdit() {},
    previewShade() {},
    hideLiveBrush() {},
    hideChallengeHeatmap() {},
    endLayerPreview() {},
    finishStroke() {},
    hit: () => null,
    deposit: (e: PointerEvent) => log.push(`${e.clientX}:${studio.intake.gate.draft}`),
    emit() {},
  });
  return { studio, log };
}

it('le brouillon automatique ne coupe pas un appui en cours et rejoue celui reçu pendant sa lecture', async () => {
  const { studio, log } = draftStudio(),
    { intake } = studio;
  let locked = false;
  studio.captureProject = () =>
    studio.withProjectIO(async () => {
      expect(intake.gate.reason).toBe('draft');
      intake.retain(pointer('pointerdown', 40));
      intake.retainMove(pointer('pointermove', 44));
      intake.retainEnd(pointer('pointerup', 44));
      if (locked) intake.gate.operations++;
      return 'projet';
    });
  intake.pointerId = 1;
  expect(await studio.captureDraft()).toBeNull();
  expect(log).toEqual([]);
  intake.pointerId = null;
  expect(await studio.captureDraft()).toBe('projet');
  expect(log).toEqual(['40:false', '44:false']);
  // Une autre opération a pris la suite : l'appui est abandonné, et c'est dit.
  locked = true;
  await studio.captureDraft();
  expect(log).toHaveLength(2);
  expect(intake.retained.active).toBe(false);
  expect(studio.snapshot.region).toBe('Geste annulé : le studio était occupé.');
});

it('le brouillon automatique laisse changer d’outil, sauf si un appui attend déjà', async () => {
  const { studio } = draftStudio(),
    { intake } = studio,
    seen: boolean[] = [];
  studio.captureProject = () =>
    studio.withProjectIO(async () => {
      expect(studio.canMutate()).toBe(false);
      seen.push(studio.canAdjust());
      intake.retain(pointer('pointerdown', 40));
      seen.push(studio.canAdjust());
      intake.retainEnd(pointer('pointerup', 40));
      seen.push(studio.canAdjust());
    });
  await studio.captureDraft();
  expect(seen).toEqual([true, false, false]);
  expect(studio.canAdjust()).toBe(true);
  // Un enregistrement demandé, ou une opération pendant le brouillon, fige toujours les réglages.
  await studio.withProjectIO(async () => expect(studio.canAdjust()).toBe(false));
  studio.captureProject = () =>
    studio.withProjectIO(() => studio.withProjectIO(async () => expect(studio.canAdjust()).toBe(false)));
  await studio.captureDraft();
  studio.snapshot.ready = false;
  expect(studio.canAdjust()).toBe(false);
});

it('garde les appuis du chargement jusqu’à l’ouverture de l’étude enregistrée', () => {
  const { studio, log } = draftStudio(),
    { intake } = studio;
  studio.expectStudy();
  // Le pinceau ne se dit pas prêt : une étude ouverte ensuite aurait remplacé ou coupé le geste.
  expect(studio.canMutate()).toBe(false);
  intake.retain(pointer('pointerdown', 40));
  intake.retainEnd(pointer('pointerup', 40));
  expect(log).toEqual([]);
  studio.studyOpened();
  expect(studio.canMutate()).toBe(true);
  expect(log).toEqual(['40:false']);
  // Un second signal, ou un studio ouvert sans interface, ne rejoue rien.
  studio.studyOpened();
  expect(log).toHaveLength(1);
});
