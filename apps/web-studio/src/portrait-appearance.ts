import type { StudioOptions } from './studio-types';
import { rememberHair } from './avatar-hair';
import { rememberBrows, rememberBrowTint } from './brows';
import { isFibreModel } from './hair-shading';
import { rememberEyeColor, rememberHairShading, rememberHairTint } from './render-preferences';

export type PortraitAppearance = Required<
  Pick<StudioOptions, 'hairStyle' | 'hairTint' | 'brows' | 'browTint' | 'eyeColor'>
>;
export type PortraitAppearancePatch = PortraitAppearance & Pick<StudioOptions, 'hairShading'>;
/** Associations artistiques aux portraits ; préférences de rendu, hors profil et MakeupLook. */
export const PORTRAIT_APPEARANCE = {
  model: 'portrait-appearance-v4',
  portraits: {
    elise: {
      description: 'Mi-long souple blond, sourcils légèrement arqués châtain clair, iris verts.',
      options: { hairStyle: 'waves', hairTint: 'blond', brows: 'arch', browTint: 'chestnut', eyeColor: 'green' },
    },
    clara: {
      description: 'Cheveux longs blonds, sourcils naturels bruns, iris bleus.',
      options: { hairStyle: 'long-straight', hairTint: 'blond', brows: 'natural', browTint: 'brown', eyeColor: 'blue' },
    },
    maelle: {
      description: 'Carré court brun, sourcils fins bruns, iris gris.',
      options: { hairStyle: 'bob', hairTint: 'brown', brows: 'fine', browTint: 'brown', eyeColor: 'grey' },
    },
    ines: {
      description: 'Carré bouclé auburn, sourcils fournis châtain clair, iris noisette.',
      options: { hairStyle: 'bob-curly', hairTint: 'auburn', brows: 'full', browTint: 'chestnut', eyeColor: 'hazel' },
    },
    'sydney-2026': {
      description:
        'Longues ondulations blond beige, raie de côté, sourcils fournis bruns et iris gris, d’après la photo fournie.',
      options: {
        hairStyle: 'long-side-waves',
        hairTint: 'beige-blond',
        brows: 'full',
        browTint: 'brown',
        eyeColor: 'grey',
      },
    },
    'scarlett-2010': {
      description:
        'Mi-long souple auburn, sourcils arqués bruns, iris verts. Interprétation rousse de Black Widow ; les boucles du film ne sont pas reproduites à l’identique.',
      options: { hairStyle: 'waves', hairTint: 'auburn', brows: 'arch', browTint: 'brown', eyeColor: 'green' },
    },
  },
} as const satisfies { model: string; portraits: Record<string, { description: string; options: PortraitAppearance }> };
export function portraitAppearance(id: string) {
  return Object.hasOwn(PORTRAIT_APPEARANCE.portraits, id)
    ? PORTRAIT_APPEARANCE.portraits[id as keyof typeof PORTRAIT_APPEARANCE.portraits]
    : null;
}
/** Appel explicite uniquement : jamais à l’import d’un projet ou lors d’un réglage fin. */
export function portraitAppearancePatch(
  id: string,
  current: Pick<StudioOptions, 'hairShading'>,
): PortraitAppearancePatch | null {
  const preset = portraitAppearance(id);
  if (!preset) return null;
  // Le matériau historique ne colore pas les mèches. Garder tout choix de fibres déjà actif.
  const fallback =
    current.hairShading && !isFibreModel(current.hairShading) ? { hairShading: 'hair-shading-v4' as const } : {};
  return { ...preset.options, ...fallback };
}
export function rememberPortraitAppearance(patch: PortraitAppearancePatch) {
  rememberHair(patch.hairStyle);
  rememberHairTint(patch.hairTint);
  rememberBrows(patch.brows);
  rememberBrowTint(patch.browTint);
  rememberEyeColor(patch.eyeColor);
  if (patch.hairShading) rememberHairShading(patch.hairShading);
}
