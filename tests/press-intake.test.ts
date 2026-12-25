import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_RULES, StudioGate, type GateReason } from '../apps/web-studio/src/studio-gate';
import { pointer, pressIntake } from './fake-press-host';

const REASONS = Object.keys(GATE_RULES) as GateReason[];

/** Active une raison du tableau, seule ; rend de quoi la lever comme le studio le fait. */
function block({ intake, state }: ReturnType<typeof pressIntake>, reason: GateReason): () => void {
  const { gate } = intake;
  const flag = (set: (on: boolean) => void) => {
    set(true);
    return () => {
      set(false);
      intake.settle();
    };
  };
  switch (reason) {
    case 'error':
      return flag(on => (state.error = on ? 'panne' : null));
    case 'closed':
      return flag(on => (state.closed = on));
    case 'absent':
      return flag(on => (state.ready = !on));
    case 'shaders':
      return flag(on => (state.preparing = on));
    case 'operation':
      return flag(on => (gate.operations += on ? 1 : -1));
    case 'draft':
      return flag(on => {
        gate.draft = on;
        gate.operations += on ? 1 : -1;
      });
    case 'layer':
      gate.layer = Promise.resolve();
      return () => intake.layerDone(true);
    default:
      return flag(on => (gate[reason] = on));
  }
}
/** Un appui complet, tel que le studio le distribue : la retenue d'abord, puis le pinceau si le tableau l'accepte. */
function stroke({ intake }: ReturnType<typeof pressIntake>, from: number, pointerId = 1) {
  const more = { pointerId };
  const down = pointer('pointerdown', from, more),
    move = pointer('pointermove', from + 5, more),
    up = pointer('pointerup', from + 5, more);
  intake.retain(down);
  if (intake.gate.press === 'paint' || intake.gate.press === 'hold') intake.begin(down);
  intake.retainMove(move);
  if (intake.pointerId === pointerId) intake.receive(move);
  intake.retainEnd(up);
  if (intake.pointerId === pointerId) intake.end(up);
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => vi.useRealTimers());

describe('tableau des attentes', () => {
  it('chaque ligne tient sa promesse : posé après l’attente, ou refusé, jamais perdu en silence', () => {
    const outcome = Object.fromEntries(
      REASONS.map(reason => {
        const kit = pressIntake(),
          release = block(kit, reason);
        expect(kit.intake.gate.reason).toBe(reason);
        expect(kit.intake.gate.open).toBe(false);
        stroke(kit, 100);
        expect(kit.strokes, `${reason} : rien pendant l’attente`).toEqual([]);
        release();
        return [reason, kit.strokes.map(entry => entry.samples.length)];
      }),
    );
    for (const reason of REASONS)
      expect(outcome[reason], reason).toEqual(GATE_RULES[reason].press === 'refuse' ? [] : [2]);
  });

  /** Règles d'avant OP-20, recopiées de `studio.ts` : quatre calculs séparés de l'état. */
  const before = (on: Record<GateReason, boolean>) => {
    const locks = (on.operation ? 1 : 0) + (on.draft ? 1 : 0) + (on.layer ? 1 : 0),
      ready = !on.absent,
      busy = on.shaders || on.startup || on.study || locks > (on.layer ? 1 : 0),
      deferring = on.study || (on.draft ? locks === 1 && !on.layer : (on.startup || on.shaders) && !locks);
    return {
      press:
        !ready || on.error
          ? 'refuse'
          : deferring
            ? 'retain'
            : busy
              ? 'refuse'
              : on.layer
                ? 'hold'
                : ('paint' as string),
      waits: busy,
      open: ready && !on.error && !on.shaders && !on.startup && !on.study && !locks && !on.guide && !on.closed,
      refusal: on.error
        ? GATE_RULES.error.refusal
        : on.startup || on.study
          ? GATE_RULES.startup.refusal
          : locks
            ? GATE_RULES.operation.refusal
            : 'Le studio n’est pas prêt.',
    };
  };
  it('répond comme avant dans les 1 024 combinaisons, sauf deux pertes corrigées', () => {
    const changed = new Map<string, number>();
    for (let bits = 0; bits < 1 << REASONS.length; bits++) {
      const on = Object.fromEntries(REASONS.map((reason, i) => [reason, !!(bits & (1 << i))])) as Record<
          GateReason,
          boolean
        >,
        gate = new StudioGate(() => ({
          ready: !on.absent,
          error: on.error ? 'panne' : null,
          preparing: on.shaders,
          closed: on.closed,
        }));
      Object.assign(gate, {
        startup: on.startup,
        study: on.study,
        draft: on.draft,
        guide: on.guide,
        operations: (on.operation ? 1 : 0) + (on.draft ? 1 : 0),
        layer: on.layer ? Promise.resolve() : null,
      });
      const old = before(on);
      expect(gate.waits).toBe(old.waits);
      expect(gate.open).toBe(old.open);
      // Studio fermé : plus aucun écouteur, l'ancienne réponse ne servait pas.
      if (on.closed) continue;
      if (gate.press !== old.press) {
        const why = on.guide && old.press !== 'refuse' ? 'tracé guidé' : on.layer ? 'zone et autre attente' : 'autre';
        expect(gate.press, JSON.stringify(on)).toBe('retain');
        changed.set(why, (changed.get(why) ?? 0) + 1);
      }
      // Pendant le démarrage, une opération ou le brouillon annonce maintenant sa propre attente.
      if (!((on.operation || on.draft) && on.startup)) expect(gate.refusal).toBe(old.refusal);
    }
    expect([...changed.keys()].sort()).toEqual(['tracé guidé', 'zone et autre attente']);
  });
});

describe('attentes qui se chevauchent', () => {
  it('l’appui retenu attend la dernière, quel que soit l’ordre des fins', () => {
    for (const [first, second] of [
      ['shaders', 'layer'],
      ['layer', 'shaders'],
      ['study', 'shaders'],
      ['shaders', 'study'],
      ['draft', 'shaders'],
      ['guide', 'shaders'],
    ] as const) {
      const kit = pressIntake(),
        ends = { [first]: block(kit, first), [second]: block(kit, second) };
      stroke(kit, 100);
      ends[first]!();
      expect(kit.strokes, `${first} puis ${second}`).toEqual([]);
      ends[second]!();
      expect(
        kit.strokes.map(entry => entry.samples.length),
        `${first} puis ${second}`,
      ).toEqual([2]);
      expect(kit.notices).toEqual([]);
    }
  });

  it('une opération qui prend la suite annule l’appui et le dit', () => {
    const kit = pressIntake(),
      endShaders = block(kit, 'shaders');
    stroke(kit, 100);
    block(kit, 'operation');
    endShaders();
    expect(kit.strokes).toEqual([]);
    expect(kit.notices).toEqual(['Geste annulé : le studio était occupé.']);
  });

  it('un appui reçu avant une zone et un autre pendant les shaders se posent dans l’ordre', () => {
    const kit = pressIntake(),
      endLayer = block(kit, 'layer');
    stroke(kit, 100);
    const endShaders = block(kit, 'shaders');
    stroke(kit, 300, 2);
    endShaders();
    endLayer();
    expect(kit.strokes.map(entry => entry.samples[0]!.uv.u)).toEqual([0.1, 0.3]);
    expect(new Set(kit.strokes.map(entry => entry.press)).size).toBe(2);
  });
});

describe('appuis retenus', () => {
  it('garde l’heure du geste, et continue un appui encore posé', () => {
    const kit = pressIntake(),
      { intake, log } = kit,
      release = block(kit, 'startup');
    intake.retain(pointer('pointerdown', 100));
    vi.advanceTimersByTime(30);
    intake.retainMove(pointer('pointermove', 110));
    vi.advanceTimersByTime(500);
    release();
    expect(log).toEqual(['g1a:100@0', 'g1a:110@30']);
    expect(intake.pointerId).toBe(1);
    intake.receive(pointer('pointermove', 120));
    intake.end(pointer('pointerup', 120));
    expect(log.slice(2)).toEqual(['g1a:120@530', 'fin g1a']);
  });

  it('refuse à voix haute : réglages changés, rotation, attente trop longue, neuvième appui, second doigt', () => {
    const attempt = (act: (kit: ReturnType<typeof pressIntake>, release: () => void) => void) => {
      const kit = pressIntake(),
        release = block(kit, 'shaders');
      act(kit, release);
      expect(kit.strokes).toEqual([]);
      return kit.notices;
    };
    expect(
      attempt((kit, release) => {
        stroke(kit, 100);
        kit.host.options = { ...kit.host.options, productId: 'b' };
        release();
      }),
    ).toEqual(['Geste annulé pendant le chargement : le contexte a changé.']);
    expect(
      attempt((kit, release) => {
        stroke(kit, 100);
        kit.flags.paints = false;
        release();
      }),
    ).toEqual(['Geste annulé pendant le chargement : le contexte a changé.']);
    expect(
      attempt((kit, release) => {
        stroke(kit, 100);
        vi.advanceTimersByTime(10_500);
        release();
      }),
    ).toEqual(['Geste annulé pendant le chargement : la préparation a duré trop longtemps.']);
    expect(
      attempt(kit => {
        for (let i = 0; i < 9; i++) stroke(kit, 100 + i);
      }),
    ).toEqual(['Geste annulé pendant le chargement : trop de gestes en attente.']);
    expect(
      attempt((kit, release) => {
        kit.intake.retain(pointer('pointerdown', 100, { pointerType: 'touch' }));
        kit.intake.retain(pointer('pointerdown', 200, { pointerType: 'touch', pointerId: 2 }));
        release();
      }),
    ).toEqual(['Geste annulé pendant le chargement : geste tactile interrompu.']);
  });
});

it('un second doigt pendant une zone en préparation retire l’appui de la file', () => {
  const kit = pressIntake(),
    { intake } = kit,
    release = block(kit, 'layer');
  intake.begin(pointer('pointerdown', 100));
  intake.receive(pointer('pointermove', 110));
  expect(intake.held).toHaveLength(2);
  expect(intake.abandon()).toBe(false);
  release();
  expect(kit.strokes).toEqual([]);
});

it('une tape garée attend la fin d’une opération au lieu d’être perdue', () => {
  const kit = pressIntake(),
    { intake } = kit;
  intake.setGestures({ tapMs: 280, doubleTapMs: 320, slop: 10, doubleTapSlop: 32 });
  const touch = { pointerType: 'touch' };
  intake.begin(pointer('pointerdown', 100, touch));
  vi.advanceTimersByTime(40);
  intake.end(pointer('pointerup', 100, touch));
  const release = block(kit, 'operation');
  vi.advanceTimersByTime(1000);
  expect(kit.strokes).toEqual([]);
  release();
  vi.advanceTimersByTime(60);
  expect(kit.log).toEqual(['g1a:100@0', 'fin g1a']);
});
