/**
 * hair-strand-coverage-v1 : anti-scintillement directionnel des mèches fines sous MSAA 4× (`alphaToCoverage`),
 * utilisant la projection exacte du carré pixel 1×1 sur la normale écran du ruban (`|cx| + |cy|`, d'après
 * EddizEge/nobody `src/kil/kapsama.ts`, licence MIT) et la rampe non biaisée de `hair-antialias.ts`.
 *
 * Un ruban incliné à 45° projette un pixel sur `√2 ≈ 1,414` unités perpendiculaires contre `1,0` à 0°/90°.
 * Élargir le plancher à `minPixels × (|cx| + |cy|)` (en caméra perspective uniquement, hors passe d'ombre) donne
 * la même garde anti-repliement dans toutes les directions, tandis que `strandCover = width / drawn` et la rampe
 * non biaisée conservent exactement l'espérance de couverture moyenne (`E[alpha] = strandCover`).
 */
import type * as THREE from 'three/webgpu';
import { abs, float, max, select, sqrt } from 'three/tsl';

export const HAIR_STRAND_COVERAGE = {
  model: 'hair-strand-coverage-v1',
  /** Largeur minimale en empreintes de pixel (`1,0` horizontal/vertical, `√2` à 45°), hors passe d'ombre. */
  minFootprints: 1.7,
  /** Largeur de la rampe stochastique non biaisée pour les mèches sous le plancher (`0 < ramp <= 1`). */
  ramp: 0.3,
  /** 1 = hair-strand-coverage-v1 actif ; 0 = repli exact sur hair-strands-v1. */
  defaultMode: 1,
} as const;

type FloatNode = THREE.Node<'float'>;
type Vec2Node = THREE.Node<'vec2'>;

/** Emprise complète du carré pixel 1×1 projeté perpendiculairement à la direction écran `(cx, cy)` (`1` à `√2`). */
export function pixelFootprint(cx: number, cy: number) {
  const len = Math.hypot(cx, cy);
  if (!(len > 1e-9)) return 1;
  return (Math.abs(cx) + Math.abs(cy)) / len;
}

/** Inverse CPU de la rampe bornée de largeur `ramp ∈ (0, 1]` : `E_seed[alpha] = fraction` pour toute fraction `[0, 1]`. */
export function unbiasedStrandAlpha(fraction: number, seed: number, ramp: number = HAIR_STRAND_COVERAGE.ramp) {
  const f = Math.min(1, Math.max(0, fraction)),
    r = Math.min(1, Math.max(1e-4, ramp)),
    half = r * 0.5;
  const centre = f < half ? Math.sqrt(2 * r * f) - half : f > 1 - half ? 1 + half - Math.sqrt(2 * r * (1 - f)) : f;
  return Math.min(1, Math.max(0, (centre - seed) / r + 0.5));
}

/** Nœud TSL : emprise directionnelle `|cx| + |cy|` d'une direction écran unitaire (`[1, √2]`). */
export function pixelFootprintNode(axis: Vec2Node): FloatNode {
  const a = abs(axis);
  return max(a.x.add(a.y), float(1)) as unknown as FloatNode;
}

/** Nœud TSL : rampe non biaisée de largeur `ramp`, identique à `unbiasedStrandAlpha`. */
export function unbiasedStrandAlphaNode(coverage: FloatNode, seed: FloatNode, ramp: FloatNode): FloatNode {
  const f = coverage.clamp(),
    r = ramp.clamp(1e-4, 1),
    half = r.mul(0.5),
    centre = select(
      f.lessThan(half),
      sqrt(f.mul(r).mul(2)).sub(half),
      select(
        f.greaterThan(float(1).sub(half)),
        float(1)
          .add(half)
          .sub(sqrt(f.oneMinus().mul(r).mul(2))),
        f,
      ),
    );
  return centre.sub(seed).div(r).add(0.5).clamp() as unknown as FloatNode;
}
