import type { BufferGeometry } from 'three/webgpu';

/** Brins guidés par les cartes Epic, pas les courbes du groom Unreal. Unités : mètres. */
export const EYELASH_FIBRES_V2 = {
  model: 'eyelash-fibres-v2',
  sections: 18,
  sides: 3,
  upperRadius: 0.000043,
  lowerRadius: 0.000028,
  doubleWidth: 0.0005,
  maxFibresPerCard: 2,
  taperStart: 0,
  taperPower: 0.65,
} as const;
/** Après comparaison photographique : corps plus plein, effilement réservé à la pointe. */
export const EYELASH_FIBRES_V3 = {
  ...EYELASH_FIBRES_V2,
  model: 'eyelash-fibres-v3',
  upperRadius: 0.000065,
  lowerRadius: 0.00004,
  taperStart: 0.45,
  taperPower: 0.9,
} as const;

/** Regroupement historique des sommets de carte par coordonnée V arrondie. */
export function legacyFiberGuideRows(geometry: BufferGeometry, ids: number[]) {
  const uv = geometry.getAttribute('uv');
  const rows = new Map<number, number[]>();
  for (const id of ids) {
    const key = Math.round(uv.getY(id) * 1e5);
    const row = rows.get(key) ?? [];
    row.push(id);
    rows.set(key, row);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, row]) => row.sort((a, b) => uv.getX(a) - uv.getX(b)));
}
