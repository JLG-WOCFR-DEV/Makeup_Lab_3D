import { expect, it } from 'vitest';
import { Studio } from '../apps/web-studio/src/studio';

/** File de layerJob : chaque appui reste un geste, avec ses options, et un appui annulé ne dépose rien. */
function harness() {
  const log: string[] = [];
  const studio = Object.assign(Object.create(Studio.prototype), {
    heldSamples: [],
    pressOf: new Map<string, number>(),
    active: null,
    disposed: false,
    ioLocks: 1,
    layerJob: Promise.resolve(),
    press: 0,
    strokeStart: 0,
    pointerId: null as number | null,
    options: { productId: 'a' },
    strokeContinuation: null,
    simulationFrame: 0,
    hoverRegion: null,
    updateHover() {},
    emit() {},
    finishStroke(this: { active: { id: string } | null }, _keep = false, keepTouch = false) {
      if (!keepTouch) log.push('tampon tactile vidé');
      if (this.active) log.push(`fin ${this.active.id}`);
      this.active = null;
    },
    paintPointer(
      this: {
        press: number;
        strokeStart: number;
        options: { productId: string };
        active: { id: string; n?: number } | null;
        pressOf: Map<string, number>;
      },
      e: { x: number },
      _hit: unknown,
      at: number,
      uv?: { u: number } | null,
    ) {
      if (!this.active) {
        this.active = { id: `g${this.press}${this.options.productId}` };
        this.pressOf.set(this.active.id, this.press);
      }
      log.push(`${this.active.id}:${this.options.productId}:${e.x}@${at - this.strokeStart}${uv ? `:u${uv.u}` : ''}`);
    },
  }) as unknown as Record<string, unknown> & {
    hold(e: unknown, hit: unknown, at: number): void;
    holdEnd(cancelled: boolean): void;
    releaseLayerJob(done: boolean): void;
  };
  const down = (press: number, start: number, productId: string) =>
    Object.assign(studio, { press, strokeStart: start, pointerId: 1, options: { productId } });
  return { studio, log, down };
}

it('deux appuis rapides sous allocation restent deux gestes, chacun avec sa teinte', () => {
  const { studio, log, down } = harness();
  down(1, 100, 'a');
  studio.hold({ x: 1 }, null, 110);
  studio.hold({ x: 2 }, null, 120);
  studio.holdEnd(false);
  down(2, 200, 'b');
  studio.hold({ x: 3 }, null, 205);
  studio.releaseLayerJob(true);
  // Aucune clôture du rejeu ne vide le tampon tactile de l'appui en cours (arbitrage de 80 ms).
  expect(log).toEqual(['g1a:a:1@10', 'g1a:a:2@20', 'fin g1a', 'g2b:b:3@5']);
  // L'appui en cours garde son origine et ses options.
  expect(studio.press).toBe(2);
  expect(studio.strokeStart).toBe(200);
  expect((studio.options as { productId: string }).productId).toBe('b');
});

it('un appui annulé pendant l’allocation ne dépose pas ses échantillons en attente', () => {
  const { studio, log, down } = harness();
  down(1, 0, 'a');
  studio.hold({ x: 1 }, null, 5);
  studio.holdEnd(true);
  studio.pointerId = null;
  studio.releaseLayerJob(true);
  expect(log).toEqual([]);
});

it('une allocation échouée abandonne la file', () => {
  const { studio, log, down } = harness();
  down(1, 0, 'a');
  studio.hold({ x: 1 }, null, 5);
  studio.releaseLayerJob(false);
  expect(log).toEqual([]);
  expect(studio.heldSamples).toEqual([]);
});

it('un changement de produit entre deux échantillons du même appui clôt le geste, et l’UV reçue est celle rejouée', () => {
  const { studio, log, down } = harness();
  type Hold = (e: unknown, hit: unknown, at: number, uv?: { u: number; v: number } | null) => void;
  down(1, 0, 'a');
  (studio.hold as Hold)({ x: 1 }, null, 5, { u: 0.1, v: 0.2 });
  studio.options = { productId: 'b' };
  (studio.hold as Hold)({ x: 2 }, null, 9, { u: 0.3, v: 0.2 });
  studio.releaseLayerJob(true);
  expect(log).toEqual(['g1a:a:1@5:u0.1', 'fin g1a', 'g1b:b:2@9:u0.3']);
});
