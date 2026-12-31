import type { CanonicalUV } from '../../../packages/domain/src';
import type { SkinBox } from './skin-grid';
import type { Studio } from './studio';
import { PaintAnchorIndex, skinSpot, type PaintAnchor, type SkinSpot } from './surface-picking';

/**
 * Socle des guides dessinés sur la peau. Les points s'accrochent aux triangles affichés : ils suivent l'expression et la
 * vue sans lancer de rayon ni rien ajouter à la scène.
 */
export abstract class GuideOverlay<Skin> {
  protected index: PaintAnchorIndex | null = null;
  skin: Skin | null = null;
  constructor(
    protected readonly studio: Studio,
    private readonly boxes: readonly SkinBox[],
    private readonly measure: (index: PaintAnchorIndex) => Skin | null,
  ) {}
  /** Oublie les accroches calculées sur l'ancienne peau. */
  protected abstract stale(): void;

  /** Repères du visage affiché, refaits quand sa peau change. Faux si le visage n'a pas de coordonnées à cet endroit. */
  refresh() {
    const surface = this.studio.guideSurface;
    if (!surface) return false;
    if (!this.index?.fits(surface.mesh)) {
      this.index = new PaintAnchorIndex(surface.mesh, this.boxes);
      this.skin = this.measure(this.index);
      this.stale();
    }
    return !!this.skin;
  }
  /** Position à l'écran (coordonnées de fenêtre) d'un point de l'atlas ; `null` hors de la peau. */
  project(uv: CanonicalUV): SkinSpot | null {
    const anchor = this.refresh() ? this.index!.find(uv) : null;
    return anchor && this.spot(anchor);
  }
  protected spot(anchor: PaintAnchor): SkinSpot {
    return skinSpot(this.studio.guideSurface!, anchor);
  }
  /** Recul nécessaire pour que ces points tiennent à l'écran, à `margin` px du bord ; 1 s'ils tiennent déjà. */
  protected recedeFor(points: readonly CanonicalUV[], margin: number) {
    if (!this.refresh()) return 1;
    const { left, width } = this.studio.guideSurface!.canvas.getBoundingClientRect(),
      reach = points.map(uv => this.project(uv)).map(spot => (spot ? Math.abs(spot.x - left - width / 2) : 0));
    return Math.min(1.8, Math.max(1, Math.max(...reach) / (width / 2 - margin)));
  }
}

/**
 * Point de réglage à montrer. La paupière se replie par endroits, et le bord d'un guide passe au fond du pli : le point
 * reste saisissable tant que l'œil se voit, c'est-à-dire que la plus grande part du contour est tournée vers la caméra.
 */
export function gripSpot(spot: SkinSpot | null, outline: readonly (SkinSpot | null)[]): SkinSpot | null {
  if (!spot || spot.front) return spot;
  const seen = outline.filter(other => other?.front).length;
  return { ...spot, front: seen > outline.length / 2 };
}
/**
 * Places successives d'un réglage, à pas égal, prolongées tout droit à partir du premier pli : au fond du pli, le point
 * reviendrait en arrière sous le doigt. Inchangées s'il y a moins de deux pas visibles pour donner la direction.
 */
export function unfoldRail(rail: readonly SkinSpot[]): SkinSpot[] {
  const fold = rail.findIndex(spot => !spot.front),
    last = fold - 1;
  if (last < 2) return [...rail];
  const [from, to] = [rail[0]!, rail[last]!];
  return rail.map((spot, i) =>
    i <= last
      ? spot
      : {
          x: to.x + ((to.x - from.x) * (i - last)) / last,
          y: to.y + ((to.y - from.y) * (i - last)) / last,
          front: false,
        },
  );
}

/** Chemin SVG fermé, interrompu là où la peau se détourne ou manque. */
export function outlinePath(spots: readonly (SkinSpot | null)[], left: number, top: number) {
  let path = '',
    drawing = false;
  for (const spot of [...spots, spots[0] ?? null]) {
    if (!spot?.front) {
      drawing = false;
      continue;
    }
    path += `${drawing ? 'L' : 'M'}${(spot.x - left).toFixed(1)} ${(spot.y - top).toFixed(1)}`;
    drawing = true;
  }
  return path;
}
