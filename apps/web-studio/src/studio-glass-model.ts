import { STUDIO_GLASS_MODEL } from './studio-glass-preference';

/**
 * studio-glass-v1 (lot 40c) : modèle du verre liquide réfractif posé sur la scène composée, sous les îlots du plein
 * écran. Miroir TypeScript du modèle natif `crates/makeup-render/src/glass/` (lot 40d) : mêmes constantes optiques
 * (`GlassOptics::studio_v1`), même bloc uniforme de 560 octets, même empreinte conservatrice. Deux écarts voulus :
 * pas de teinte (bloc à 0 : sur le web la couleur de chaque îlot vient de son papier CSS, îlots clairs à texte sombre,
 * capsule sombre à texte clair, et le natif teinte en sombre) ; la pression de la capsule suit un lissage exponentiel
 * au lieu du ressort `GlassSpring::press`.
 * Ce module ne dépend pas de Three ; il n'est chargé qu'avec la passe (`studio-glass.ts`).
 *
 * Changer une constante de `STUDIO_GLASS.optics` ou une formule du shader exige un nouveau modèle versionné ;
 * `tests/studio-glass.test.ts` compare ces valeurs à la source Rust.
 */
export { STUDIO_GLASS_MODEL, type StudioGlassModel } from './studio-glass-preference';
export const STUDIO_GLASS = {
  model: STUDIO_GLASS_MODEL,
  maxShapes: 8,
  /** Taille du bloc uniforme : en-tête, lumière, teinte, 8 formes de 4 vec4 (std140). */
  uniformBytes: 560,
  /** Constantes exprimées pour une cible d'environ 800 px de large (`GlassOptics::studio_v1`). */
  optics: { refraction: 9, bevel: 14, magnify: 1.035, chroma: 0.18, blur: 3.5, specular: 0.38, shadow: 0.28, rim: 1.6 },
  /** Ramène les longueurs de `optics` aux pixels logiques, comme `layout.rs` du studio natif. */
  opticsScale: 0.82,
  /** Lumière clé du studio, en haut à gauche de l'écran ; décalage et flou de l'ombre (multipliés par l'échelle). */
  light: [-0.55, -0.83, 5, 9],
  /** Opacité des îlots pendant un geste (la capsule reste pleine), comme le `dim` du natif. */
  strokeOpacity: 0.25,
} as const;

/** 0 = rectangle arrondi, 1 = pilule, 2 = squircle (codes du shader). */
export type GlassShapeKind = 0 | 1 | 2;

/** Îlot mesuré dans le DOM, en pixels CSS relatifs au coin haut gauche du canevas. */
export interface GlassIsland {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  kind: GlassShapeKind;
  /** 0..1 ; 0 retire la forme. */
  opacity: number;
  /** Pression du ressort, 0 au repos, 1 enfoncé. */
  press: number;
}

const unit = (v: number) => Math.min(1, Math.max(0, v));
/**
 * Bloc uniforme `GlassUniform` (140 flottants) pour une cible de `width × height` pixels, `scale` pixels de la cible
 * par pixel CSS. Au plus 8 formes ; les suivantes sont ignorées. Sans forme, l'en-tête reste activé et la passe recopie
 * la scène.
 */
export function glassUniformData(
  islands: readonly GlassIsland[],
  width: number,
  height: number,
  scale: number,
  out = new Float32Array(STUDIO_GLASS.uniformBytes / 4),
) {
  const s = Math.max(scale, 0.05),
    f = Math.max(s * STUDIO_GLASS.opticsScale, 0.05),
    o = STUDIO_GLASS.optics,
    [lx, ly, offset, blur] = STUDIO_GLASS.light,
    shapes = islands.slice(0, STUDIO_GLASS.maxShapes);
  out.fill(0);
  out.set([width, height, shapes.length, 1, lx, ly, offset * s, blur * s]);
  shapes.forEach((island, i) =>
    out.set(
      [
        (island.x + island.width / 2) * s,
        (island.y + island.height / 2) * s,
        Math.max(island.width * s, 1) / 2,
        Math.max(island.height * s, 1) / 2,
        Math.max(island.radius * s, 0),
        island.kind,
        unit(island.opacity),
        unit(island.press),
        o.refraction * f,
        o.bevel * f,
        o.magnify,
        o.chroma,
        o.blur * f,
        o.specular,
        o.shadow,
        Math.max(o.rim * f, 0.75),
      ],
      12 + i * 16,
    ),
  );
  return out;
}

/**
 * Vrai si le pixel `(x, y)` (coin haut gauche, pixels de la cible) peut être modifié par la passe : boîte de chaque
 * forme élargie de la portée de l'ombre. Hors de cette empreinte, la sortie est identique à la scène au bit près.
 */
export function glassFootprintContains(data: Float32Array, x: number, y: number) {
  if (data[3]! < 0.5) return false;
  const reach = Math.abs(data[6]!) + 2 * data[7]! + 2;
  for (let i = 0; i < Math.min(STUDIO_GLASS.maxShapes, data[2]!); i++) {
    const b = 12 + i * 16;
    if (
      data[b + 6]! > 0 &&
      Math.max(Math.abs(x + 0.5 - data[b]!) - data[b + 2]!, Math.abs(y + 0.5 - data[b + 1]!) - data[b + 3]!) <= reach
    )
      return true;
  }
  return false;
}
