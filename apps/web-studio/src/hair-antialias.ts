import * as THREE from 'three/webgpu';

/** hair-shading-v4 : visibilité cohérente par carte et filtrage analytique des reflets. */
export const HAIR_ANTIALIAS = {
  model: 'hair-shading-v4',
  coverageRamp: 1,
  specularVariance: 1 / 12,
  maxSpecularVariance: 0.0025,
} as const;
/** Empreinte légèrement élargie, sans échantillon ni passe supplémentaire ; v4 reste inchangé. */
export const HAIR_ANTIALIAS_V5 = { model: 'hair-shading-v5', atlasBias: 0.65, minCoverageFilter: 0.75 } as const;

/** Même seuil sur toute une carte, y compris après flexion ; les cartes superposées restent indépendantes. */
export function prepareHairCoverage(geometry: THREE.BufferGeometry) {
  if (geometry.hasAttribute('hairCoverageSeed')) return;
  const count = geometry.getAttribute('position').count,
    index = geometry.index;
  const parents = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]!]!;
      i = parents[i]!;
    }
    return i;
  };
  for (let offset = 0; offset < (index?.count ?? count); offset += 3) {
    const a = index ? index.getX(offset) : offset;
    for (let j = 1; j < 3; j++) {
      const b = index ? index.getX(offset + j) : offset + j;
      parents[find(b)] = find(a);
    }
  }
  const seeds = new Map<number, number>(),
    values = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const root = find(i);
    if (!seeds.has(root)) {
      let x = Math.imul(root + 1, 0x45d9f3b);
      x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
      x ^= x >>> 16;
      seeds.set(root, ((x >>> 0) + 0.5) / 4294967296);
    }
    values[i] = seeds.get(root)!;
  }
  geometry.setAttribute('hairCoverageSeed', new THREE.Float32BufferAttribute(values, 1));
}

/** Inverse de la moyenne de la rampe bornée : E[alpha] = couverture, même pour une fibre très fine. */
export function stableHairCoverage(fraction: number, seed: number) {
  const f = Math.min(1, Math.max(0, fraction)),
    r = HAIR_ANTIALIAS.coverageRamp;
  const centre = f < r / 2 ? Math.sqrt(2 * r * f) - r / 2 : f > 1 - r / 2 ? 1 + r / 2 - Math.sqrt(2 * r * (1 - f)) : f;
  return Math.min(1, Math.max(0, (centre - seed) / r + 0.5));
}
