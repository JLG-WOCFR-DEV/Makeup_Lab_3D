import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { createPickupLook, type BrushStroke, type PickupLook } from '../packages/domain/src';
import type { MakeupProject } from '../packages/project-io/src/archive';
import { REPLAY_CACHE_DEFAULTS } from '../packages/paint-engine/src/replay-cache';
const options: StudioOptions = {
  tool: 'deposit',
  productId: 'gloss-clear',
  radius: 0.012,
  pressure: 0.7,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'none',
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
const LAYERS = [
  ['blush-rose-leftCheek', 0.73, 0.48],
  ['lipstick-carmin-upperLip', 0.47, 0.335],
  ['gloss-clear-lowerLip', 0.47, 0.28],
  ['blush-rose-rightCheek', 0.27, 0.48],
  ['lipstick-carmin-lowerLip', 0.5, 0.285],
  ['gloss-clear-upperLip', 0.52, 0.34],
] as const;

/** Forty synthetic gestures over a minute of active flow, with smudges and cleans. No personal study. */
export function historyFixture(count = 40): PickupLook {
  const look = createPickupLook();
  look.title = `Historique synthétique · ${count} gestes`;
  for (let i = 0; i < count; i++) {
    const [layerId, u, v] = LAYERS[i % LAYERS.length]!,
      smudge = i % 7 === 6,
      tick = i * 45;
    const stroke: BrushStroke = {
      id: `history-${i}`,
      layerId,
      mode: smudge ? 'smudge' : 'deposit',
      radiusUV: smudge ? 0.02 : 0.014,
      load: 0.65,
      seed: 41,
      applicator: layerId.startsWith('blush') ? 'soft-brush' : 'precision-tip',
      material: { model: 'surface-film-v1' },
      ...(smudge
        ? { pickup: { model: 'brush-pickup-v1' as const } }
        : { transfer: { model: 'finite-brush-v1' as const, flow: 1 } }),
      // Forty samples in a short zigzag, about forty stamps: a brush stroke, not a dab.
      samples: Array.from({ length: 40 }, (_, j) => ({
        uv: { u: u + ((j % 10) - 4.5) * 0.004, v: v + (Math.floor(j / 10) - 1.5) * 0.003 + ((i % 3) - 1) * 0.002 },
        pressure: 0.7,
        angleRad: 0,
        tMs: j * 16,
        simulationTick: tick + Math.floor(j / 2),
      })),
    };
    look.strokes.push(stroke);
    if (smudge)
      look.toolCleanEvents.push({
        id: `clean-${i}`,
        productId: layerId.split('-').slice(0, 2).join('-'),
        afterStrokeId: stroke.id,
        tick: tick + 20,
      });
  }
  look.simulation.tick = count * 45 + 60;
  return look;
}
type Config = { name: string; cacheBytes: number; scheduler: 'adaptive' | 'task' | 'timeout'; seedFromLoad?: boolean };
const CONFIGS: Config[] = [
  { name: 'avant · rejeu complet, setTimeout(0)', cacheBytes: 0, scheduler: 'timeout' },
  { name: 'rejeu complet, tâche postée', cacheBytes: 0, scheduler: 'task' },
  { name: 'cache vide après peinture', cacheBytes: REPLAY_CACHE_DEFAULTS.budgetBytes, scheduler: 'adaptive' },
  {
    name: 'cache amorcé par l’ouverture',
    cacheBytes: REPLAY_CACHE_DEFAULTS.budgetBytes,
    scheduler: 'adaptive',
    seedFromLoad: true,
  },
];
const STEPS = ['undo', 'undo', 'undo', 'undo', 'undo', 'undo', 'undo', 'undo', 'redo', 'redo', 'redo'] as const;

export async function historyProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  progress: (message: string) => void,
  gestures = 40,
) {
  const studio = new Studio(host, atlas, options, () => {});
  const settle = async () => {
    for (let i = 0; i < 3; i++) await frame();
    const deadline = performance.now() + 20000;
    while (studio.diagnostics().gpuInspectionPending && performance.now() < deadline) await frame();
    const state = studio.diagnostics();
    requireProof(state.ready && !state.error, state.error ?? 'Studio indisponible.');
    return state;
  };
  const fields = (project: MakeupProject) => [
    project.checkpoint.scalar,
    project.checkpoint.material,
    project.checkpoint.brush?.values ?? new Float32Array(),
  ];
  const runs: {
    config: string;
    steps: {
      action: string;
      ms: number;
      maxFrameGapMs: number;
      fromBoundary: number;
      replayedStrokes: number;
      ticks: number;
      captured: number;
      strokes: number;
    }[];
    cache: unknown;
  }[] = [];
  let reference: Float32Array[][] | null = null;
  try {
    progress('Chargement du vrai Studio…');
    await studio.init();
    await settle();
    const fixture = historyFixture(gestures);
    for (const config of CONFIGS) {
      progress(`Parcours : ${config.name}…`);
      studio.configureReplay({ cacheBytes: config.seedFromLoad ? config.cacheBytes : 0, scheduler: config.scheduler });
      await studio.load(structuredClone(fixture));
      await settle();
      if (!config.seedFromLoad) studio.configureReplay({ cacheBytes: config.cacheBytes });
      const steps: (typeof runs)[number]['steps'] = [],
        results: Float32Array[][] = [];
      for (const action of STEPS) {
        let gap = 0,
          last = performance.now(),
          watching = true;
        const watch = (now: number) => {
          gap = Math.max(gap, now - last);
          last = now;
          if (watching) requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
        const started = performance.now();
        await (action === 'undo' ? studio.undo() : studio.redo());
        const ms = performance.now() - started;
        watching = false;
        await settle();
        const replay = studio.diagnostics().replay.last!;
        steps.push({
          action,
          ms: Math.round(ms),
          maxFrameGapMs: Math.round(gap),
          fromBoundary: replay.fromBoundary,
          replayedStrokes: replay.replayedStrokes,
          ticks: replay.ticks,
          captured: replay.captured,
          strokes: replay.strokes,
        });
        results.push(fields(await studio.captureProject()));
      }
      if (!reference) reference = results;
      else
        results.forEach((step, i) =>
          step.forEach((field, f) =>
            requireProof(
              field.length === reference![i]![f]!.length && field.every((value, j) => value === reference![i]![f]![j]),
              `${config.name} : champs différents du rejeu complet à l’étape ${i + 1}.`,
            ),
          ),
        );
      runs.push({ config: config.name, steps, cache: studio.diagnostics().replay });
    }
    const total = (run: (typeof runs)[number]) => run.steps.reduce((sum, step) => sum + step.ms, 0);
    const state = studio.diagnostics();
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: state.backend,
      paintingBackend: state.paintingBackend,
      adapter: state.adapter,
      avatar: state.avatar,
      gpuCells: state.gpuCells,
      fixture: {
        strokes: fixture.strokes.length,
        cleans: fixture.toolCleanEvents.length,
        ticks: fixture.simulation.tick,
      },
      totalsMs: Object.fromEntries(runs.map(run => [run.config, total(run)])),
      runs,
      checks: [
        'Onze annulations/rétablissements : champs, réserves et estompeur identiques bit pour bit au rejeu complet, pour chaque configuration',
      ],
      input: 'Gestes synthétiques, aucune étude personnelle, aucune écriture IndexedDB.',
      limitations: 'Durées murales sur ce Mac et ce parcours, panneau visible ; pas une mesure GPU pure.',
    };
  } finally {
    studio.dispose();
  }
}
