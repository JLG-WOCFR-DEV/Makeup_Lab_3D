import { hasShadeSwaps, revertShadeSwap, type MakeupLook } from '../../../packages/domain/src';
import { parseLook } from '../../../packages/domain/src/parse-look';
import { faceGemsUpTo, hasMakeupFx } from '../../../packages/domain/src/makeup-fx';
import { makeupStepOf, workflowStep, type WorkflowStepId } from './workflow-steps';

/**
 * Rejeu pas à pas d'un exemple de style (`style-replay-v1`). Guide d'interface : il ne crée aucun geste et ne change ni
 * solveur ni format. Un chapitre regroupe les gestes consécutifs d'une même étape du parcours (Teint, Sculpter, Yeux…).
 * L'état montré à la fin d'un chapitre est un préfixe du journal, rejoué par le chemin d'ouverture habituel du studio :
 * mêmes gestes, mêmes nettoyages et mêmes événements d'étalement jusqu'à l'instant où le geste suivant commence.
 */
export interface ReplayChapter {
  step: WorkflowStepId;
  label: string;
  from: number;
  to: number;
}

export function replayChapters(look: MakeupLook): ReplayChapter[] {
  const chapters: ReplayChapter[] = [];
  look.strokes.forEach((stroke, index) => {
    const layer = look.layers.find(entry => entry.id === stroke.layerId);
    const product = look.products.find(entry => entry.id === layer?.productId);
    const step: WorkflowStepId = product ? makeupStepOf(product) : 'makeup';
    const last = chapters.at(-1);
    if (last && last.step === step) last.to = index + 1;
    else chapters.push({ step, label: workflowStep(step).label, from: index, to: index + 1 });
  });
  return chapters;
}

type Sample = { simulationTick?: number };
const tickOf = (sample: unknown) => (sample as Sample | undefined)?.simulationTick;

/** Look réduit à ses `count` premiers gestes, validé par `parseLook()`. `count` = tous les gestes rend le look complet. */
export function lookPrefix(look: MakeupLook, count: number): MakeupLook {
  if (count >= look.strokes.length) return structuredClone(look);
  const strokes = look.strokes.slice(0, Math.max(0, count));
  const kept = new Set(strokes.map(stroke => stroke.id));
  const next = look.strokes[strokes.length];
  const simulation =
    'simulation' in look
      ? (look as { simulation: { tick: number; flowEvents?: { tick: number }[] } }).simulation
      : undefined;
  // Instant où le geste suivant commence : c'est l'état que traverse le rejeu complet à cet endroit.
  const until = simulation ? Math.min(simulation.tick, tickOf(next?.samples[0]) ?? simulation.tick) : 0;
  const prefix = structuredClone({ ...look, strokes, checkpoints: [] }) as MakeupLook & Record<string, unknown>;
  if ('toolCleanEvents' in look) {
    prefix.toolCleanEvents = (
      look as { toolCleanEvents: { afterStrokeId: string | null; tick: number }[] }
    ).toolCleanEvents
      .filter(event => (event.afterStrokeId === null || kept.has(event.afterStrokeId)) && event.tick <= until)
      .map(event => ({ ...event }));
  }
  if (hasShadeSwaps(look)) {
    // shade-swap-v1 : les changements de teinte postérieurs au préfixe sont annulés, comme par Annuler.
    const cleans = (prefix.toolCleanEvents as unknown[] | undefined)?.length ?? 0;
    let swapped = prefix as unknown as Extract<
      MakeupLook,
      { schemaVersion: '0.23.0' | '0.24.0' | '0.25.0' | '0.26.0' }
    >;
    while (swapped.shadeSwaps.length) {
      const last = swapped.shadeSwaps.at(-1)!;
      if ((last.afterStrokeId === null || kept.has(last.afterStrokeId)) && last.cleanCount <= cleans) break;
      swapped = revertShadeSwap(swapped).look;
    }
    Object.assign(prefix, {
      products: swapped.products,
      layers: swapped.layers,
      strokes: swapped.strokes,
      shadeSwaps: swapped.shadeSwaps,
      ...('brushReserves' in swapped && { brushReserves: swapped.brushReserves }),
      toolCleanEvents: swapped.toolCleanEvents,
    });
  }
  if (hasMakeupFx(look)) {
    // face-gems-v1 : seules les gemmes posées avant la fin du préfixe restent, avec un ancrage encore cohérent.
    const cleans = (prefix.toolCleanEvents as unknown[] | undefined)?.length ?? 0,
      swaps = (prefix.shadeSwaps as unknown[] | undefined)?.length ?? 0;
    prefix.faceGems = faceGemsUpTo(look, strokes.length).filter(
      gem => gem.cleanCount <= cleans && gem.swapCount <= swaps,
    );
  }
  if (simulation) {
    prefix.simulation = {
      ...simulation,
      tick: until,
      ...(simulation.flowEvents && {
        flowEvents: simulation.flowEvents.filter(event => event.tick <= until).map(event => ({ ...event })),
      }),
    };
  }
  return parseLook(JSON.stringify(prefix));
}
