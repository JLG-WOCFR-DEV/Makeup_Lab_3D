/** hair-appearance-v1 : réglages visuels de hair-shading-v3, hors look et projet.
 * La densité est un multiplicateur optique des cartes, pas un nombre de cheveux.
 * Aucune géométrie ni aucun atlas Epic n'est réécrit. */
export const HAIR_APPEARANCE = {
  model: 'hair-appearance-v1',
  density: { min: 0.65, max: 2, default: 1.35 },
  roughness: { min: 0.22, max: 0.55, default: 0.36 },
} as const;

export function hairAppearance(density?: number, roughness?: number) {
  const bound = (value: number | undefined, range: { min: number; max: number; default: number }) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(range.max, Math.max(range.min, value))
      : range.default;
  return { density: bound(density, HAIR_APPEARANCE.density), roughness: bound(roughness, HAIR_APPEARANCE.roughness) };
}

/** Transmittances indépendantes : T^d. Zéro reste vide, un reste couvert. */
export function densityCoverage(coverage: number, density: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, coverage))) ** hairAppearance(density).density;
}
