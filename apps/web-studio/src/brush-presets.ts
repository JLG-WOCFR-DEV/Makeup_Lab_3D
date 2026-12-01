import { readJSONPreference, writeJSONPreference } from './preference-store';
import { catalogEntry, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { isContactBrush } from '../../../packages/domain/src/brush-contact';

/** Préréglages UI : les dix identifiants actifs référencent brush-contact-v1. */
export interface BrushSettings {
  radius: number;
  pressure: number;
  flow: number;
  brushLoad: number;
}
export type BrushShape = 'round' | 'flat' | 'angled' | 'fan' | 'point' | 'sponge' | 'spoolie' | 'pencil';
export interface BrushPreset {
  id: string;
  label: string;
  use: string;
  gesture: string;
  shape: BrushShape;
  width: number;
  depth: number;
  length: number;
  handle: number;
  settings: BrushSettings;
  families: CosmeticProduct['family'][];
  pending?: string;
}
const settings = (radius: number, pressure: number, flow: number, brushLoad: number): BrushSettings => ({
  radius,
  pressure,
  flow,
  brushLoad,
});
export const BRUSH_PRESETS: readonly BrushPreset[] = [
  {
    id: 'powder',
    label: 'Poudre',
    use: 'Poudre libre et bronzer',
    gesture: 'Balayer légèrement les grandes zones, par passages espacés.',
    shape: 'round',
    width: 0.32,
    depth: 0.29,
    length: 0.85,
    handle: 1,
    settings: settings(0.06, 0.35, 0.6, 0.6),
    families: ['powder'],
  },
  {
    id: 'kabuki',
    label: 'Kabuki',
    use: 'Fond de teint et crèmes',
    gesture: 'Petits cercles du centre du visage vers les contours.',
    shape: 'round',
    width: 0.3,
    depth: 0.29,
    length: 0.5,
    handle: 0.64,
    settings: settings(0.05, 0.65, 0.8, 0.7),
    families: ['cream', 'powder'],
  },
  {
    id: 'angled',
    label: 'Biseauté',
    use: 'Blush et contouring',
    gesture: 'Suivre la pommette et fondre vers la tempe.',
    shape: 'angled',
    width: 0.28,
    depth: 0.17,
    length: 0.65,
    handle: 1,
    settings: settings(0.035, 0.5, 0.7, 0.6),
    families: ['cream', 'powder'],
  },
  {
    id: 'fan',
    label: 'Éventail',
    use: 'Highlighter et finitions',
    gesture: 'Effleurer le haut des pommettes et les points de lumière.',
    shape: 'fan',
    width: 0.18,
    depth: 0.045,
    length: 0.7,
    handle: 1,
    settings: settings(0.025, 0.25, 0.4, 0.35),
    families: ['powder'],
  },
  {
    id: 'concealer',
    label: 'Correcteur',
    use: 'Anticernes et retouches',
    gesture: 'Petites touches localisées, puis fondre les bords.',
    shape: 'flat',
    width: 0.14,
    depth: 0.055,
    length: 0.45,
    handle: 1,
    settings: settings(0.016, 0.55, 0.65, 0.5),
    families: ['cream'],
  },
  {
    id: 'shader',
    label: 'Plat paupière',
    use: 'Fard sur paupière mobile',
    gesture: 'Poser la couleur au centre et étirer doucement vers les coins.',
    shape: 'flat',
    width: 0.15,
    depth: 0.055,
    length: 0.4,
    handle: 1,
    settings: settings(0.014, 0.6, 0.75, 0.55),
    families: ['powder', 'cream'],
  },
  {
    id: 'blending',
    label: 'Estompe yeux',
    use: 'Creux et transitions',
    gesture: 'Petits cercles sur les bords. Choisir Estomper pour prélever et redistribuer.',
    shape: 'round',
    width: 0.125,
    depth: 0.12,
    length: 0.58,
    handle: 1,
    settings: settings(0.022, 0.3, 0.45, 0.4),
    families: ['powder', 'cream'],
  },
  {
    id: 'liner',
    label: 'Liner fin',
    use: 'Ras des cils et détails',
    gesture: 'Petits traits reliés sur la peau, au ras des cils.',
    shape: 'point',
    width: 0.055,
    depth: 0.045,
    length: 0.45,
    handle: 1,
    settings: settings(0.006, 0.7, 0.5, 0.45),
    families: ['cream', 'powder'],
  },
  {
    id: 'lip',
    label: 'Lèvres',
    use: 'Contour, rouge et gloss',
    gesture: 'Dessiner le contour puis remplir du centre vers les commissures.',
    shape: 'point',
    width: 0.09,
    depth: 0.045,
    length: 0.38,
    handle: 1,
    settings: settings(0.01, 0.6, 0.7, 0.6),
    families: ['cream', 'gloss'],
  },
  {
    id: 'sponge',
    label: 'Éponge',
    use: 'Teint et fondu des crèmes',
    gesture: 'Tapoter par clics. Un glisser pose des touches espacées ; orientez la pointe vers les petites zones.',
    shape: 'sponge',
    width: 0.6,
    depth: 0.6,
    length: 1.6,
    handle: 0,
    settings: settings(0.055, 0.45, 0.55, 0.55),
    families: ['cream'],
  },
  {
    id: 'brow-pencil',
    label: 'Crayon sourcils',
    use: 'Contours et traits fins',
    gesture: 'Dessiner de petits traits dans les zones clairsemées du sourcil. Orientez la mine pour suivre les poils.',
    shape: 'pencil',
    width: 0.07,
    depth: 0.07,
    length: 0.4,
    handle: 1,
    settings: settings(0.008, 0.55, 0.5, 0.55),
    families: ['cream'],
  },
  {
    id: 'spoolie',
    label: 'Goupillon',
    use: 'Coiffage, gel et mascara',
    gesture:
      'Glissez pour courber chaque poil dans le sens du geste, racines fixes. Le gel ou le mascara déposé renforce la tenue ; à réserve vide, les poils reviennent progressivement au repos pendant la simulation.',
    shape: 'spoolie',
    width: 0.16,
    depth: 0.16,
    length: 0.85,
    handle: 1,
    settings: settings(0.02, 0.45, 0.6, 0.55),
    families: ['gloss', 'cream'],
  },
];
export const brushPreset = (id: string) => BRUSH_PRESETS.find(brush => brush.id === id);
export const brushCompatible = (brush: BrushPreset, product: CosmeticProduct) => {
  if (brush.pending || !brush.families.includes(product.family)) return false;
  if (product.surfaceCosmetic?.kind === 'mascara') return brush.id === 'spoolie';
  if (product.browCosmetic) return brush.id === (product.browCosmetic.kind === 'gel' ? 'spoolie' : 'brow-pencil');
  return brush.id !== 'brow-pencil' && brush.id !== 'spoolie';
};
export function recommendedBrush(product: CosmeticProduct): BrushPreset {
  product = catalogEntry(sourceProductId(product))?.product ?? product;
  const id = product.id;
  const selected =
    product.surfaceCosmetic?.kind === 'mascara'
      ? 'spoolie'
      : product.browCosmetic
        ? product.browCosmetic.kind === 'gel'
          ? 'spoolie'
          : 'brow-pencil'
        : product.allowedRegions.includes('upperLip')
          ? 'lip'
          : /khol|eyeliner/.test(id)
            ? 'liner'
            : /highlighter/.test(id)
              ? 'fan'
              : /anticernes|correcteur/.test(id)
                ? 'concealer'
                : product.allowedRegions.every(region => region.endsWith('Eyelid'))
                  ? 'shader'
                  : /blush|contour/.test(id)
                    ? 'angled'
                    : product.family === 'powder'
                      ? 'powder'
                      : 'kabuki';
  return brushPreset(selected)!;
}

/** Same selection for clicks, number keys and restored/imported kits. */
export function productBrushOptions(product: CosmeticProduct) {
  const preset = recommendedBrush(product),
    brush = preset.id;
  if (!isContactBrush(brush)) throw new Error('Applicateur sans contact.');
  return {
    ...(savedBrushSettings()[brush] ?? preset.settings),
    brush,
    brushAngle: savedBrushAngles()[brush] ?? 0,
    faceTarget: 'all',
  };
}
export const SETTINGS_LIMITS: Record<keyof BrushSettings, readonly [number, number]> = {
  radius: [0.006, 0.09],
  pressure: [0.05, 1],
  flow: [0.1, 2],
  brushLoad: [0.05, 1],
};
/** Préférences non fiables : refuser tout champ absent, non fini ou hors bornes. */
export function validBrushSettings(value: unknown): value is BrushSettings {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false;
  return Object.entries(SETTINGS_LIMITS).every(([key, [min, max]]) => {
    const number = (value as Record<string, unknown>)[key];
    return typeof number === 'number' && Number.isFinite(number) && number >= min && number <= max;
  });
}
const STORAGE_KEY = 'makeup-lab.brush-palette.v1';
export function savedBrushSettings(): Record<string, BrushSettings> {
  return readJSONPreference(
    STORAGE_KEY,
    value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
      return Object.fromEntries(
        Object.entries(value).filter(([id, settings]) => brushPreset(id) && validBrushSettings(settings)),
      );
    },
    () => ({}),
  );
}
export function rememberBrushSettings(id: string, settings: BrushSettings) {
  if (!brushPreset(id) || !validBrushSettings(settings)) return;
  writeJSONPreference(STORAGE_KEY, { ...savedBrushSettings(), [id]: settings });
}

const ANGLE_KEY = 'makeup-lab.brush-orientation.v1';
export function savedBrushAngles(): Record<string, number> {
  return readJSONPreference(
    ANGLE_KEY,
    value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
      return Object.fromEntries(
        Object.entries(value).filter(
          ([id, angle]) =>
            brushPreset(id) && typeof angle === 'number' && Number.isFinite(angle) && Math.abs(angle) <= Math.PI,
        ),
      );
    },
    () => ({}),
  );
}
export function rememberBrushAngle(id: string, angle: number) {
  if (!brushPreset(id) || !Number.isFinite(angle) || Math.abs(angle) > Math.PI) return;
  writeJSONPreference(ANGLE_KEY, { ...savedBrushAngles(), [id]: angle });
}
