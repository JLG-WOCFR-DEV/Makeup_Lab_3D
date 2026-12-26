import type { CanonicalUV } from '../../../packages/domain/src';
import { bandOutline, type BeautyAdvice } from './beauty-profile';
import { outlinePath } from './liner-overlay';
import type { Studio } from './studio';
import { PaintAnchorIndex, skinSpot, type PaintAnchor } from './surface-picking';

/** Tracés d'un conseil, sur les deux côtés du visage : bandes fermées, puis flèches d'estompe. */
export const placementShapes = ({ bands, blend }: BeautyAdvice): { closed: boolean; points: CanonicalUV[] }[] =>
  [false, true].flatMap(mirror => [
    ...bands.map(band => ({ closed: true, points: bandOutline(band, mirror) })),
    ...(blend ? [{ closed: false, points: blend.map(([u, v]) => ({ u: mirror ? 1 - u : u, v })) }] : []),
  ]);

/**
 * Projection d'un conseil du profil beauté sur l'image affichée. Comme le guide de liner : les points s'accrochent aux
 * triangles de peau et suivent la vue, l'expression et la forme du visage, sans rayon ni objet ajouté à la scène.
 */
export class PlacementOverlay {
  readonly shapes: ReturnType<typeof placementShapes>;
  private index: PaintAnchorIndex | null = null;
  private anchors: (PaintAnchor | null)[][] = [];
  constructor(
    private readonly studio: Studio,
    advice: BeautyAdvice,
  ) {
    this.shapes = placementShapes(advice);
  }
  /** Un chemin SVG par tracé, vide quand il n'est pas visible. */
  paths(left: number, top: number): string[] {
    const surface = this.studio.guideSurface;
    if (!surface) return this.shapes.map(() => '');
    if (!this.index?.fits(surface.mesh)) {
      this.index = new PaintAnchorIndex(
        surface.mesh,
        this.shapes.map(({ points }) => ({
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
