import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CanonicalUV, MakeupLook } from '../packages/domain/src';
import { createStudyLook, deferredLayersLook } from '../packages/domain/src';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { HoverReservations } from '../apps/web-studio/src/hover-reservations';
import { applicationKit } from '../apps/web-studio/src/kit';
import { LayerSession } from '../apps/web-studio/src/layer-session';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { bareStudio } from './bare-studio';
import { pointer } from './fake-press-host';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

/** Vrai studio, vraie réception, calques à la demande ; le moteur GPU est un journal et se remplace quand on le dit. */
function harness(product: string) {
  const kit = applicationKit([product]),
    look = deferredLayersLook(createStudyLook(kit)),
    regions = new RegionMasks(face),
    painted = new Map<string, number>(),
    faults = new Set<string>();
  let plan = '',
    finish: (() => void) | null = null,
    swaps = 0;
  const studio = bareStudio({
    layerSession: new LayerSession(),
    face,
    regions,
    look,
    atlas: { mask: regions.mask(look), configureSimulation() {} },
    gpu: {
      apply(stroke: MakeupLook['strokes'][number], _product: unknown, from: number) {
        if (finish) faults.add('peinture sur un moteur remplacé');
        // Comme `FiniteBrushPlan` : le moteur ne tient le budget que d'un geste.
        if (from && plan !== stroke.id) faults.add('geste interrompu par un autre');
        plan = stroke.id;
        painted.set(stroke.id, stroke.samples.length);
        return stroke.samples.length;
      },
      configureSimulation() {},
    },
    swapPaintEngine: (next: MakeupLook) =>
      new Promise<void>(resolve => {
        if (finish) faults.add('deux remplacements ensemble');
        if (++swaps > 60) throw new Error('Les zones se redemandent sans fin.');
        finish = () => {
          finish = null;
          studio.look = next;
          resolve();
        };
      }),
    segmentStart: 0,
    activeStampCount: 0,
    refilledPress: -1,
    strokeContinuation: null,
    lateMirrors: [],
    redoStack: [],
    pressOf: new Map<string, number>(),
    hoverReservations: new HoverReservations(),
    paintingFace: { strokeReleased: 0, glancePending: false, lipFinishAt: 0 },
    faceClock: { seconds: 0 },
    snapshot: { ready: true, error: null },
    options: {
      productId: kit[0]!.id,
      tool: 'deposit',
      brush: 'kabuki',
      brushAngle: 0,
      faceTarget: 'all',
      radius: 0.02,
      pressure: 0.8,
      flow: 1,
      brushLoad: 0.65,
      brushUnlimited: true,
      brushSymmetry: true,
      brushStabilization: 'off',
      before: false,
    },
    surface: {
      setPaintUVRepair: () => false,
      setSkinBoundary() {},
      setBoundaryAccess() {},
      setOuterSkin() {},
      setGroom() {},
    },
    emit() {},
    inspectGPU() {},
    updateHover() {},
    markPaintChanged() {},
    updateBrushAfter() {},
  });
  Object.assign(studio.intake, { pointerId: 1, press: 1 });
  const idle = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  return {
    studio,
    painted,
    faults,
    idle,
    ready: async () => {
      finish?.();
      await idle();
    },
    swaps: () => swaps,
  };
}

/**
 * Symétrie sur des zones pas encore préparées. Clore un geste réserve la zone de son miroir au moment même où la suite du
 * trait réserve la sienne : préparés ensemble, les deux moteurs s'écrasaient, et un geste peint sur celui qu'on remplaçait
 * restait au journal sans être visible.
 */
it('prépare une zone à la fois et ne peint jamais sur un moteur en cours de remplacement', async () => {
  const { studio, painted, faults, idle, ready, swaps } = harness('blush-rose'),
    { intake } = studio;
  // De la joue au front, par la paupière et le sourcil : leurs zones manquent des deux côtés au passage du trait.
  const track: CanonicalUV[] = Array.from({ length: 8 }, (_, i) => ({ u: 0.3 + (i % 5) * 0.01, v: 0.42 + i * 0.054 }));
  for (const [i, uv] of track.entries()) {
    intake.receive(pointer('pointermove', 0), null, (i + 1) * 16, uv);
    await idle();
    if (i % 2) await ready();
  }
  intake.end(pointer('pointerup', 0));
  for (let i = 0; i < 12; i++) await ready();

  const { strokes, layers } = studio.look as MakeupLook;
  expect([...faults]).toEqual([]);
  expect(swaps()).toBeGreaterThan(1);
  expect(intake.gate.open).toBe(true);
  expect(intake.held).toEqual([]);
  // Chaque geste du journal vise un calque présent, et il est peint en entier.
  for (const stroke of strokes) {
    expect(layers.some(layer => layer.id === stroke.layerId)).toBe(true);
    expect(painted.get(stroke.id)).toBe(stroke.samples.length);
  }
  // Un miroir de chaque côté.
  const left = strokes.filter(stroke => stroke.samples[0]!.uv.u < 0.5).length;
  expect(left).toBeGreaterThan(1);
  expect(strokes.length - left).toBe(left);
});

it('met la suite en file quand clore le geste vient de réserver une zone', async () => {
  const { studio, faults, ready } = harness('blush-rose'),
    { intake } = studio;
  const cheek = { u: 0.3, v: 0.42 };
  intake.receive(pointer('pointermove', 0), null, 16, cheek);
  await ready();
  expect((studio.look as MakeupLook).strokes).toHaveLength(1);
  // Le trait a quitté ce calque : clore le geste ouvert lance ici une préparation.
  const { finishStroke } = studio;
  studio.active = { ...studio.active, layerId: 'autre', surface: undefined };
  studio.finishStroke = () => {
    studio.finishStroke = finishStroke;
    studio.active = null;
    intake.gate.layer = Promise.resolve();
  };
  intake.receive(pointer('pointermove', 0), null, 32, { u: 0.32, v: 0.43 });
  expect(intake.held).toHaveLength(1);
  expect((studio.look as MakeupLook).strokes).toHaveLength(1);
  intake.layerDone(true);
  expect(intake.held).toEqual([]);
  expect((studio.look as MakeupLook).strokes).toHaveLength(2);
  expect([...faults]).toEqual([]);
});

it('un trait commencé juste après une tape garde son début', async () => {
  const { studio, ready } = harness('blush-rose'),
    { intake } = studio;
  studio.options.brushSymmetry = false;
  intake.pointerId = null;
  intake.setGestures({ tapMs: 280, doubleTapMs: 320, slop: 10, doubleTapSlop: 32 });
  studio.hit = (x: number, y: number) => ({ x, y });
  studio.surface.paintUV = ({ x, y }: { x: number; y: number }) => ({ u: x / 1000, v: y / 1000 });
  Object.assign(studio, {
    openPoseGate: () => null,
    hideChallengeHeatmap() {},
    endLayerPreview() {},
    pointerPressure: () => 0.8,
    renderer: { domElement: { setPointerCapture() {} } },
  });
  const finger = (type: string, x: number) =>
    pointer(type, x, { clientY: 420, pointerType: 'touch', timeStamp: performance.now() });
  const down = (x: number) => {
    const e = finger('pointerdown', x);
    intake.approach(e);
    intake.touch.down(e, true);
    intake.begin(e);
  };
  const up = (x: number) => {
    const e = finger('pointerup', x);
    intake.end(e);
    intake.touch.end(e, true);
  };
  down(300);
  up(300);
  // Le doigt repart au même endroit, dans la fenêtre du double tap, puis glisse : la tape se pose d'abord.
  down(302);
  for (const x of [306, 311, 316, 321]) intake.pending.append(finger('pointermove', x));
  up(321);
  for (let i = 0; i < 6; i++) await ready();
  const xs = (studio.look as MakeupLook).strokes.map(stroke =>
    stroke.samples.map(sample => Math.round(sample.uv.u * 1000)),
  );
  expect(xs).toEqual([[300], [302, 306, 311, 316, 321]]);
});
