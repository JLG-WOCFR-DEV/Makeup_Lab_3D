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
