import { GuideOverlay } from './guide-overlay';
import {
  LINER_HANDLES,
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

const SIDES: readonly LinerSide[] = ['right', 'left'];

/** Projection du guide de liner sur l'image affichée : l'aperçu suit la paupière. */
export class LinerOverlay extends GuideOverlay<LinerSkins> {
  private anchors: Record<
    LinerSide,
    { outline: (PaintAnchor | null)[]; handles: Record<LinerHandle, PaintAnchor | null> }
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
    const { left, width } = this.studio.guideSurface!.canvas.getBoundingClientRect(),
      wide = { ...LINER_PRESETS.cat.shape, length: 10 },
      reach = SIDES.map(side => this.project(linerHandles(wide, side, this.skin![side]).tip)).map(spot =>
        spot ? Math.abs(spot.x - left - width / 2) : 0,
      );
    return Math.min(1.8, Math.max(1, Math.max(...reach) / (width / 2 - margin)));
  }

  /** Contours et points de réglage de l'image courante. */
  frame() {
    if (!this.shapes || !this.refresh()) return null;
    const { shapes, skin: skins, index } = this;
    this.anchors ??= Object.fromEntries(
      SIDES.map(side => {
        const handles = linerHandles(shapes[side], side, skins![side]);
        return [
          side,
          {
            outline: linerOutline(shapes[side], side, skins![side]).map(uv => index!.find(uv)),
            handles: Object.fromEntries(LINER_HANDLES.map(name => [name, index!.find(handles[name])])),
          },
        ];
      }),
    ) as NonNullable<LinerOverlay['anchors']>;
    const anchors = this.anchors;
    return Object.fromEntries(
      SIDES.map(side => {
        const { outline, handles } = anchors[side];
        return [
          side,
          {
            outline: outline.map(anchor => anchor && this.spot(anchor)),
            handles: Object.fromEntries(
              LINER_HANDLES.map(name => [name, handles[name] && this.spot(handles[name])]),
            ) as Record<LinerHandle, SkinSpot | null>,
          },
        ];
      }),
    ) as Record<LinerSide, { outline: (SkinSpot | null)[]; handles: Record<LinerHandle, SkinSpot | null> }>;
  }
}
