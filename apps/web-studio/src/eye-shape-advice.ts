/**
 * eye-shape-adapt-v1 côté interface : conseil affiché dans Styles selon la forme des yeux du visage ouvert.
 * Copie de `eyeShapes.faces` de `data/look-templates.json`, pour ne pas charger les recettes au démarrage ;
 * `tests/eye-shape-adapt.test.ts` exige l'égalité, donc toute modification se reporte des deux côtés.
 * Guide seulement : ni le look, ni le projet, ni les gestes ne changent.
 */
export type EyeShape = 'pli-couvert' | 'degagee';
export const EYE_SHAPE_FACES: Readonly<Record<string, EyeShape>> = {
  aoi: 'pli-couvert',
  aera: 'pli-couvert',
  tuya: 'pli-couvert',
  lani: 'pli-couvert',
};
export const eyeShapeOf = (face: string | undefined): EyeShape => EYE_SHAPE_FACES[face ?? ''] ?? 'degagee';

/** Conseil pour la forme du visage ouvert (yeux.md R15 et § 8) ; `null` quand la paupière est dégagée. */
export function eyeShapeAdvice(face: string | undefined): string | null {
  return eyeShapeOf(face) === 'pli-couvert'
    ? 'Paupière au pli couvert : posez la transition et le pli un peu au-dessus du repli, en regardant œil ouvert, sans monter jusqu’au sourcil. Gardez le fard nacré et le liner sur la partie visible de la paupière.'
    : null;
}
