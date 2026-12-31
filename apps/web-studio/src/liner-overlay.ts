import { GuideOverlay, gripSpot, unfoldRail } from './guide-overlay';
import {
  LINER_HANDLES,
  LINER_LIMITS,
  LINER_PRESETS,
  linerHandles,
  linerOutline,
  linerStrokes,
  type LinerHandle,
  type LinerShapes,
  type LinerSide,
  type LinerSkins,
} from './liner-guide';
import { LINER_BOXES, linerSkins } from './liner-skin';
import type { Studio } from './studio';
import type { PaintAnchor, SkinSpot } from './surface-picking';

const SIDES: readonly LinerSide[] = ['right', 'left'],
  /** Places relevées sur la course de l'épaisseur, tous les 0,2 mm. */
  RAIL = 17,
  [THIN, THICK] = LINER_LIMITS.thickness;

/** Projection du guide de liner sur l'image affichée : l'aperçu suit la paupière. */
export class LinerOverlay extends GuideOverlay<LinerSkins> {
  private anchors: Record<
    LinerSide,
    {
      outline: (PaintAnchor | null)[];
      handles: Record<LinerHandle, PaintAnchor | null>;
      rail: (PaintAnchor | null)[];
    }
  > | null = null;
  private shapes: LinerShapes | null = null;
  constructor(studio: Studio) {
    super(studio, LINER_BOXES, linerSkins);
  }
  protected stale() {
    this.anchors = null;
  }

  setShapes(shapes: LinerShapes) {
    this.shapes = shapes;
    this.anchors = null;
  }
  strokes(shapes: LinerShapes, sides: readonly LinerSide[]) {
    return this.refresh() ? sides.flatMap(side => linerStrokes(shapes[side], side, this.skin![side])) : [];
  }

  /** Recul nécessaire pour qu'une aile de 10 mm tienne des deux côtés, à `margin` px du bord ; 1 si elle tient déjà. */
  recede(margin: number) {
    if (!this.refresh()) return 1;
    const wide = { ...LINER_PRESETS.cat.shape, length: 10 };
    return this.recedeFor(
      SIDES.map(side => linerHandles(wide, side, this.skin![side]).tip),
      margin,
    );
  }

  private hold() {
    if (!this.shapes || !this.refresh()) return null;
    const { shapes, skin: skins, index } = this;
    return (this.anchors ??= Object.fromEntries(
      SIDES.map(side => {
        const shape = shapes[side],
          skin = skins![side],
          handles = linerHandles(shape, side, skin);
        return [
          side,
          {
            outline: linerOutline(shape, side, skin).map(uv => index!.find(uv)),
            handles: Object.fromEntries(LINER_HANDLES.map(name => [name, index!.find(handles[name])])),
            rail: Array.from({ length: RAIL }, (_, i) =>
              index!.find(
                linerHandles({ ...shape, thickness: THIN + ((THICK - THIN) * i) / (RAIL - 1) }, side, skin).thickness,
              ),
            ),
          },
        ];
      }),
    ) as NonNullable<LinerOverlay['anchors']>);
  }
  /**
   * Place à l'écran du point d'épaisseur pour une valeur, les autres réglages gardés. Une paupière repliée (Aoi) avale le
   * bord du trait : le point continue alors tout droit, au lieu de partir dans le pli.
   */
  thickness(side: LinerSide, value: number): SkinSpot | null {
    const anchors = this.hold()?.[side];
    if (!anchors) return null;
    const rail = anchors.rail.flatMap(anchor => (anchor ? this.spot(anchor) : []));
    if (rail.length < RAIL) return anchors.handles.thickness && this.spot(anchors.handles.thickness);
    const line = unfoldRail(rail),
      at = ((value - THIN) / (THICK - THIN)) * (RAIL - 1),
      i = Math.min(RAIL - 2, Math.max(0, Math.floor(at))),
      [a, b] = [line[i]!, line[i + 1]!],
      t = at - i;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, front: a.front && b.front };
  }

  /** Contours et points de réglage de l'image courante. */
  frame() {
    const anchors = this.hold();
    if (!anchors) return null;
    return Object.fromEntries(
      SIDES.map(side => {
        const { outline, handles } = anchors[side],
          edge = outline.map(anchor => anchor && this.spot(anchor)),
          place = (name: LinerHandle) =>
            name === 'thickness'
              ? this.thickness(side, this.shapes![side].thickness)
              : handles[name] && this.spot(handles[name]);
        return [
          side,
          {
            outline: edge,
            handles: Object.fromEntries(LINER_HANDLES.map(name => [name, gripSpot(place(name), edge)])) as Record<
              LinerHandle,
              SkinSpot | null
            >,
          },
        ];
      }),
    ) as Record<LinerSide, { outline: (SkinSpot | null)[]; handles: Record<LinerHandle, SkinSpot | null> }>;
  }
}
