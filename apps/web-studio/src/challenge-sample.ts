import { ATLAS, sourceProductId, type CosmeticProduct, type MakeupLook } from '../../../packages/domain/src';
import { catalogEntry } from '../../../packages/domain/src/catalog';
import { PaintAtlas } from '../../../packages/paint-engine/src/atlas';
import { validateCheckpoint, type PaintCheckpoint } from '../../../packages/paint-engine/src/checkpoint';
import { atlasMasks } from '../../../packages/paint-engine/src/density';
import { replayFilmTimelineAsync } from '../../../packages/paint-engine/src/film';
import { buildPaintLayout } from '../../../packages/paint-engine/src/layout';
import { challengeGrid, type ChallengeGrid } from '../../../packages/paint-engine/src/challenge-score';
import type { RegionMasks } from './region-masks';

/**
 * Mode Défi (lot 29) : composition CPU des looks comparés, dans un atlas jetable. Rien n'est écrit dans l'étude ni dans
 * le projet. Le rejeu d'une cible cède la main au navigateur (`replayFilmTimelineAsync`) ; seule la composition de
 * l'atlas (environ une seconde) reste d'un tenant. Un worker dédié a été écarté : il dupliquait moteur, catalogue et
 * validateurs (88 Ko gzip) et dépassait le budget de JS total de `check:performance`.
 */
export interface ChallengeSource {
  regions: RegionMasks;
  signal?: AbortSignal;
}

/** Teintes de la cible adaptées à la carnation : seuls les paramètres optiques changent, le placement vient du rejeu. */
export function withShades(look: MakeupLook, substitutes: Readonly<Record<string, string>>): MakeupLook {
  if (!Object.keys(substitutes).length) return look;
  const products = look.products.map((product): CosmeticProduct => {
    const replacement = substitutes[sourceProductId(product)],
      entry = replacement ? catalogEntry(replacement) : undefined;
    return entry && entry.product.family === product.family
      ? { ...product, parameters: structuredClone(entry.product.parameters) }
      : product;
  });
  return { ...look, products } as MakeupLook;
}

const nextTask = (signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => setTimeout(() => (signal?.aborted ? reject(signal.reason) : resolve()), 0));

/** Grille de défi d'un look : depuis son checkpoint s'il en a un, sinon par rejeu de son journal. */
export async function challengeSample(
  look: MakeupLook,
  checkpoint: PaintCheckpoint | undefined,
  { regions, signal }: ChallengeSource,
  substitutes: Readonly<Record<string, string>> = {},
): Promise<ChallengeGrid> {
  const mask = regions.mask(look),
    atlas = new PaintAtlas(ATLAS.width, mask, regions.gridsFor(look));
  atlas.configureSimulation(look);
  if (checkpoint) atlas.restoreCheckpoint(look, checkpoint);
  else await replayFilmTimelineAsync(look, atlas, () => nextTask(signal));
  // Une image avant la composition : le message d'attente a le temps de s'afficher.
  await nextTask(signal);
  const { color, transmit, surface } = atlas.compose(
    withShades(look, substitutes),
    undefined,
    undefined,
    true,
    'pigment-km-v1',
  );
  return challengeGrid({ size: ATLAS.width, mask, color, transmit, surface });
}

const checkAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Opération annulée.', 'AbortError');
};

/** Cible lue d'un fichier `.makeup` ou de gestes JSON : mêmes contrôles qu'une ouverture de projet. */
export async function fileTarget(bytes: Uint8Array, source: ChallengeSource) {
  checkAborted(source.signal);
  const { openProject, sha256 } = await import('../../../packages/project-io/src/archive');
  checkAborted(source.signal);
  const project = await openProject(bytes);
  checkAborted(source.signal);
  const { look, checkpoint } = project;
  if (checkpoint) {
    const mask = source.regions.mask(look);
    if (project.maskSha256 !== (await sha256(mask))) throw new Error('Ce fichier utilise un autre masque anatomique.');
    checkAborted(source.signal);
    validateCheckpoint(
      checkpoint,
      look,
      buildPaintLayout(
        ATLAS.width,
        mask,
        look.layers,
        atlasMasks(look, ATLAS.width, mask, source.regions.gridsFor(look)).density,
      ),
    );
  }
  return { grid: await challengeSample(look, checkpoint, source), title: look.title };
}

/** Cible d'un exemple de style, rejoué depuis son journal publié. */
export async function styleTarget(url: string, substitutes: Readonly<Record<string, string>>, source: ChallengeSource) {
  checkAborted(source.signal);
  const [{ parseLook }, response] = await Promise.all([
    import('../../../packages/domain/src/parse-look'),
    fetch(url, { signal: source.signal }),
  ]);
  checkAborted(source.signal);
  if (!response.ok) throw new Error(`Téléchargement de la cible impossible (HTTP ${response.status}).`);
  const text = await response.text();
  checkAborted(source.signal);
  const look = parseLook(text);
  return { grid: await challengeSample(look, undefined, source, substitutes), title: undefined };
}
