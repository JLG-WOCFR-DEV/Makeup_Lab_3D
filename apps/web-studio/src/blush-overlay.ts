import {
  BLUSH_HANDLES,
  blushHandle,
  blushOutline,
  blushStrokes,
  cheekSkin,
  type BlushHandle,
  type BlushShape,
  type CheekSkins,
} from './blush-guide';
import { GuideOverlay } from './guide-overlay';
import type { LinerSide } from './liner-guide';
import { skinGrid, skinUnit } from './skin-grid';
import type { Studio } from './studio';
import type { PaintAnchor, PaintAnchorIndex, SkinSpot } from './surface-picking';

/** Zone de l'atlas couverte par le guide sur chaque joue. */
const BOX = { u0: 0.1, u1: 0.42, v0: 0.38, v1: 0.78 };
export const BLUSH_BOXES = [BOX, { ...BOX, u0: 1 - BOX.u1, u1: 1 - BOX.u0 }];
/** Les deux joues du visage affiché, en millimètres ; `null` si la peau n'y a pas de coordonnées. */
export function cheekSkins(index: PaintAnchorIndex): CheekSkins | null {
  if (!index.size) return null;
  const unit = skinUnit(index);
  return {
    right: cheekSkin(skinGrid(index, BOX, unit).climb),
    left: cheekSkin(skinGrid(index, BOX, unit, true).climb),
  };
}

type Side<T> = { outline: (T | null)[]; handles: Record<BlushHandle, T | null> };
/** Projection du guide de blush sur l'image affichée. */
export class BlushOverlay extends GuideOverlay<CheekSkins> {
  private anchors: Record<LinerSide, Side<PaintAnchor>> | null = null;
  private shape: BlushShape | null = null;
  constructor(studio: Studio) {
    super(studio, BLUSH_BOXES, cheekSkins);
  }
  protected stale() {
    this.anchors = null;
  }
  setShape(shape: BlushShape) {
    this.shape = shape;
    this.anchors = null;
  }
  strokes(shape: BlushShape) {
    return this.refresh() ? blushStrokes(shape, this.skin!) : [];
  }
  /** Place à l'écran d'un point pour une forme donnée. */
  handle(shape: BlushShape, name: BlushHandle, side: LinerSide) {
    return this.refresh() ? this.project(blushHandle(shape, name, side, this.skin!)) : null;
  }
  /** Contours et points de réglage de l'image courante. */
  frame() {
    if (!this.shape || !this.refresh()) return null;
    const { shape, skin, index } = this,
      each = <T>(of: (side: LinerSide) => T) => ({ right: of('right'), left: of('left') }),
      grips = <T>(of: (name: BlushHandle) => T) =>
        Object.fromEntries(BLUSH_HANDLES.map(name => [name, of(name)])) as Record<BlushHandle, T>;
    this.anchors ??= each(side => ({
      outline: blushOutline(shape, side, skin!).flatMap(uv => index!.find(uv) ?? []),
      handles: grips(name => index!.find(blushHandle(shape, name, side, skin!))),
    }));
    const anchors = this.anchors,
      spot = (anchor: PaintAnchor | null) => anchor && this.spot(anchor);
    return each((side): Side<SkinSpot> => ({
      outline: anchors[side].outline.map(spot),
      handles: grips(name => spot(anchors[side].handles[name])),
    }));
  }
}
