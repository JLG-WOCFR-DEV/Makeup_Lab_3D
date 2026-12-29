import {
  COVERAGE_LABELS,
  FINISH_LABELS,
  catalogEntry,
  sourceProductId,
  type CosmeticProduct,
} from '../../../packages/domain/src';
import { isContactBrush, type ContactBrush } from '../../../packages/domain/src/brush-contact';
import { brushPreset, validBrushSettings, type BrushSettings } from './brush-presets';
import { productGroup, productKind, productSwatch, swatchFinish } from './kit';
import { readJSONPreference, writeJSONPreference } from './preference-store';
import type { Tool } from './studio-types';
import { makeupStepOf, workflowStep, type WorkflowStepId } from './workflow-steps';

/**
 * OP-24 · Reprendre en un geste (`quick-resume-v1`) :
 * - Bascule entre les deux derniers réglages (teinte, pinceau, taille, outil) ;
 * - « Mes pinceaux » enregistrés localement (taille, pression, débit, charge, orientation) ;
 * - Mots-clés enrichis (fini, famille, sous-ton, couvrance, zone) pour la palette de commandes ⌘K.
 * Tout reste hors MakeupLook et hors projet.
 */

export interface BrushSetupSnapshot {
  step: WorkflowStepId;
  productId: string;
  productLabel: string;
  brush: ContactBrush;
  radius: number;
  pressure: number;
  flow: number;
  brushLoad: number;
  brushAngle: number;
  tool: Tool;
  swatch?: string;
}

export interface SetupPair {
  current: BrushSetupSnapshot | null;
  previous: BrushSetupSnapshot | null;
}

export const EMPTY_SETUP_PAIR: SetupPair = { current: null, previous: null };

/** Deux réglages sont distincts dès que la teinte ou le pinceau change. */
export function sameSetupIdentity(a: BrushSetupSnapshot, b: BrushSetupSnapshot): boolean {
  return a.productId === b.productId && a.brush === b.brush;
}

const sameSetup = (a: BrushSetupSnapshot, b: BrushSetupSnapshot) =>
  (Object.keys(a) as (keyof BrushSetupSnapshot)[]).every(key => a[key] === b[key]);

/**
 * Met à jour le couple `(current, previous)`.
 * Un changement de teinte ou de pinceau promeut l'ancien réglage en `previous`, avec ses dernières valeurs exactes.
 * Une taille, une pression ou une orientation modifiée suit `current` sur place : glisser le diamètre ne crée jamais un
 * « précédent » fait de deux tailles voisines. Pour garder deux tailles d'un même pinceau, il y a « Mes pinceaux ».
 */
export function recordSetup(pair: SetupPair, next: BrushSetupSnapshot): SetupPair {
  if (next.tool === 'orbit' || (pair.current && sameSetup(pair.current, next))) return pair;
  return {
    current: next,
    previous: pair.current && !sameSetupIdentity(pair.current, next) ? pair.current : pair.previous,
  };
}

/** Inverse `current` et `previous` ; rend null tant qu'il n'y a pas de réglage précédent. */
export function swapSetup(pair: SetupPair): { pair: SetupPair; target: BrushSetupSnapshot } | null {
  if (!pair.previous) return null;
  const target = pair.previous;
  return {
    target,
    pair: { current: target, previous: pair.current },
  };
}

// Mes pinceaux --------------------------------------------------------------------------------------------------------

export interface SavedBrushPreset {
  id: string;
  name: string;
  brush: ContactBrush;
  settings: BrushSettings;
  angle: number;
}

const MY_BRUSHES_KEY = 'makeup-lab.my-brushes.v1';
export const MAX_SAVED_BRUSHES = 24;

function validSavedBrush(value: unknown): value is SavedBrushPreset {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.name === 'string' &&
    entry.name.trim().length > 0 &&
    typeof entry.brush === 'string' &&
    isContactBrush(entry.brush) &&
    !!brushPreset(entry.brush) &&
    validBrushSettings(entry.settings) &&
    typeof entry.angle === 'number' &&
    Number.isFinite(entry.angle) &&
    Math.abs(entry.angle) <= Math.PI
  );
}

export function savedMyBrushes(): SavedBrushPreset[] {
  return readJSONPreference(
    MY_BRUSHES_KEY,
    value => (Array.isArray(value) ? value.filter(validSavedBrush).slice(0, MAX_SAVED_BRUSHES) : []),
    () => [],
  );
}

/** Même nom : remplace. Liste pleine : rien n'est écrit, un pinceau déjà enregistré n'est jamais effacé en silence. */
export function saveMyBrush(
  input: Omit<SavedBrushPreset, 'id' | 'brush'> & { id?: string; brush: string },
): SavedBrushPreset[] {
  const name = input.name.trim().slice(0, 32);
  if (!name || !isContactBrush(input.brush) || !brushPreset(input.brush) || !validBrushSettings(input.settings))
    return savedMyBrushes();
  const angle = Number.isFinite(input.angle) ? Math.max(-Math.PI, Math.min(Math.PI, input.angle)) : 0;
  const list = savedMyBrushes();
  const existing = list.findIndex(
    item => (input.id && item.id === input.id) || item.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'),
  );
  if (existing < 0 && list.length >= MAX_SAVED_BRUSHES) return list;
  const entry: SavedBrushPreset = {
    id: existing >= 0 ? list[existing]!.id : (input.id ?? `my-brush-${Date.now().toString(36)}-${list.length}`),
    name,
    brush: input.brush,
    settings: { ...input.settings },
    angle,
  };
  const next = existing >= 0 ? list.map((item, index) => (index === existing ? entry : item)) : [entry, ...list];
  writeJSONPreference(MY_BRUSHES_KEY, next);
  return next;
}

export function deleteMyBrush(id: string): SavedBrushPreset[] {
  const next = savedMyBrushes().filter(item => item.id !== id);
  writeJSONPreference(MY_BRUSHES_KEY, next);
  return next;
}

// Recherche ⌘K enrichie (fini, famille, sous-ton) ---------------------------------------------------------------------

export type ShadeUndertone = 'chaud' | 'froid' | 'neutre';

const FAMILY_LABELS: Record<CosmeticProduct['family'], string> = {
  powder: 'Poudre',
  cream: 'Crème',
  gloss: 'Gloss',
};

const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055);

/** Estimation simple du sous-ton d'une teinte à partir de sa couleur optique linéaire (sans toucher au solveur). */
export function productUndertone(product: CosmeticProduct): ShadeUndertone | null {
  if (product.family === 'gloss') return null;
  const [lr, lg, lb] = product.parameters.opticalTintLinear;
  const r = toSrgb(lr),
    g = toSrgb(lg),
    b = toSrgb(lb);
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    chroma = max - min;
  if (chroma < 0.06) return 'neutre';
  // Bleu/prune/framboise/mauve : composante bleue élevée par rapport au vert (ou proche du rouge).
  const warmth = r - b + 0.5 * (g - b);
  if (b > g + 0.035 && b >= r * 0.42) return 'froid';
  if (warmth > 0.24 && g >= b + 0.015) return 'chaud';
  if (b >= r * 0.72) return 'froid';
  return 'neutre';
}

export function productSearchMeta(product: CosmeticProduct): { keywords: string; meta: string } {
  const entry = catalogEntry(sourceProductId(product));
  const family = FAMILY_LABELS[product.family];
  const finish = entry ? FINISH_LABELS[entry.finish] : null;
  const visualFinish = swatchFinish(product);
  const coverage = entry ? COVERAGE_LABELS[entry.coverage] : null;
  const kind = productKind(product);
  const group = productGroup(product);
  const stepLabel = workflowStep(makeupStepOf(product)).label;
  const undertone = productUndertone(product);

  const finishWords = [
    finish,
    visualFinish === 'glitter' ? 'pailleté irisé scintillant' : null,
    visualFinish === 'gloss' ? 'brillant gloss humide' : null,
    visualFinish === 'satin' ? 'satiné lumineux' : null,
    visualFinish === 'matte' ? 'mat velouté' : null,
    product.fx?.duochrome ? 'duochrome' : null,
  ].filter(Boolean);

  const undertoneWords = undertone ? [undertone, `sous-ton ${undertone}`] : [];
  const metaParts = [
    finish ?? (visualFinish === 'glitter' ? 'Pailleté' : visualFinish === 'gloss' ? 'Brillant' : 'Mat'),
    family,
  ];
  if (undertone) metaParts.push(undertone[0]!.toUpperCase() + undertone.slice(1));

  return {
    meta: metaParts.join(' · '),
    keywords: [kind, family, group, stepLabel, coverage, ...finishWords, ...undertoneWords, entry?.description ?? '']
      .filter(Boolean)
      .join(' '),
  };
}

const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Correspondance multi-mots sans accents sur le libellé, les métadonnées et les mots-clés. */
export function matchesCommandQuery(
  command: { label: string; keywords?: string; meta?: string },
  query: string,
): boolean {
  const tokens = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const haystack = normalizeSearch(`${command.label} ${command.meta ?? ''} ${command.keywords ?? ''}`);
  return tokens.every(token => haystack.includes(token));
}

export function brushSetupSummary(setup: Pick<BrushSetupSnapshot, 'productLabel' | 'brush'>): string {
  const brushLabel = brushPreset(setup.brush)?.label ?? setup.brush;
  return `${setup.productLabel} · ${brushLabel}`;
}

export function myBrushMeta(entry: SavedBrushPreset): string {
  const brushLabel = brushPreset(entry.brush)?.label ?? entry.brush;
  const dia = Math.round(entry.settings.radius * 2000);
  const press = Math.round(entry.settings.pressure * 100);
  return `${brushLabel} · ⌀${dia} · P${press}% · D${entry.settings.flow.toFixed(1)}`;
}

export function createSetupSnapshot(
  step: WorkflowStepId,
  product: CosmeticProduct,
  options: {
    brush?: ContactBrush;
    radius: number;
    pressure: number;
    flow?: number;
    brushLoad?: number;
    brushAngle?: number;
    tool: Tool;
  },
): BrushSetupSnapshot {
  return {
    step,
    productId: product.id,
    productLabel: product.label,
    brush: options.brush ?? 'kabuki',
    radius: options.radius,
    pressure: options.pressure,
    flow: options.flow ?? 1,
    brushLoad: options.brushLoad ?? 0.65,
    brushAngle: options.brushAngle ?? 0,
    tool: options.tool,
    swatch: productSwatch(product),
  };
}
