import type { CanonicalUV } from '../../../packages/domain/src';
import { bandOutline, type BeautyAdvice } from './beauty-profile';
import { foldOutline, foldPoint, type CreaseSkins, type FoldPoint } from './crease-guide';
import { CREASE_BOXES, creaseSkins } from './crease-overlay';
import { outlinePath } from './guide-overlay';
import type { Studio } from './studio';
import { PaintAnchorIndex, skinSpot, type PaintAnchor } from './surface-picking';

type Shape = { closed: boolean; points: CanonicalUV[] };
const SIDES = ['right', 'left'] as const;
/** Tracés d'un conseil, sur les deux côtés du visage : bandes fermées, puis flèches d'estompe. */
export const placementShapes = ({ bands, blend, fold }: BeautyAdvice, skins: CreaseSkins | null): Shape[] =>
  SIDES.flatMap(side => {
    const mirror = side === 'left',
      skin = skins?.[side],
      at = (point: FoldPoint): CanonicalUV => {
        const uv = fold ? foldPoint(skin!, point) : { u: point[0], v: point[1] };
        return mirror ? { u: 1 - uv.u, v: uv.v } : uv;
      };
    // Sans repli mesurable, un conseil d'œil n'a pas d'emplacement : mieux vaut rien qu'une bande fausse.
    const blank = fold && !skin;
    return [
      ...bands.map(band => ({
        closed: true,
        points: blank ? [] : fold ? foldOutline(band.path, band.radius * 2, side, skin!) : bandOutline(band, mirror),
      })),
      ...(blend ? [{ closed: false, points: blank ? [] : blend.map(at) }] : []),
    ];
  });

/**
 * Projection d'un conseil du profil beauté sur l'image affichée. Comme le guide de liner : les points s'accrochent aux
 * triangles de peau et suivent la vue, l'expression et la forme du visage, sans rayon ni objet ajouté à la scène.
 */
export class PlacementOverlay {
  shapes: Shape[];
  private index: PaintAnchorIndex | null = null;
  private anchors: (PaintAnchor | null)[][] = [];
  constructor(
    private readonly studio: Studio,
    private readonly advice: BeautyAdvice,
  ) {
    // Un repli se mesure sur le visage affiché : d'ici là, le nombre de tracés suffit.
    this.shapes = placementShapes(advice, null);
  }
  /** Un chemin SVG par tracé, vide quand il n'est pas visible. */
  paths(left: number, top: number): string[] {
    const surface = this.studio.guideSurface;
    if (!surface) return this.shapes.map(() => '');
    if (!this.index?.fits(surface.mesh)) {
      if (this.advice.fold)
        this.shapes = placementShapes(this.advice, creaseSkins(new PaintAnchorIndex(surface.mesh, CREASE_BOXES)));
      const drawn = this.shapes.filter(({ points }) => points.length);
      this.index = new PaintAnchorIndex(
        surface.mesh,
        drawn.map(({ points }) => ({
          u0: Math.min(...points.map(p => p.u)),
          u1: Math.max(...points.map(p => p.u)),
          v0: Math.min(...points.map(p => p.v)),
          v1: Math.max(...points.map(p => p.v)),
        })),
      );
      this.anchors = this.shapes.map(({ points }) => points.map(point => this.index!.find(point)));
    }
    return this.shapes.map(({ closed }, i) => {
      const spots = this.anchors[i]!.map(anchor => anchor && skinSpot(surface, anchor));
      if (closed) return outlinePath(spots, left, top);
      const [from, to] = spots;
      if (!from?.front || !to?.front) return '';
      // Flèche droite à l'écran, pointe de 7 px.
      const [x0, y0, x1, y1] = [from.x - left, from.y - top, to.x - left, to.y - top],
        angle = Math.atan2(y1 - y0, x1 - x0),
        at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`,
        barb = (turn: number) =>
          `M${at(x1, y1)}L${at(x1 - 7 * Math.cos(angle + turn), y1 - 7 * Math.sin(angle + turn))}`;
      return `M${at(x0, y0)}L${at(x1, y1)}${barb(0.5)}${barb(-0.5)}`;
    });
  }
  /** Recul nécessaire pour que les bandes tiennent dans la largeur de la scène ; 1 quand elles y sont déjà. */
  recede(margin: number) {
    const surface = this.studio.guideSurface;
    if (!surface) return 1;
    const { left, width } = surface.canvas.getBoundingClientRect(),
      half = width / 2;
    let reach = 0;
    this.shapes.forEach(({ closed }, i) => {
      if (closed)
        for (const anchor of this.anchors[i] ?? [])
          if (anchor) reach = Math.max(reach, Math.abs(skinSpot(surface, anchor).x - left - half));
    });
    return Math.min(1.8, Math.max(1, reach / Math.max(1, half - margin)));
  }
  /** Redessine après chaque image présentée ; rend de quoi s'arrêter. */
  follow(draw: () => void) {
    draw();
    this.studio.onPresented = draw;
    return () => {
      if (this.studio.onPresented === draw) this.studio.onPresented = null;
    };
  }
}
