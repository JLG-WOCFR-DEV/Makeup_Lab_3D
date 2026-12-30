import * as THREE from 'three/webgpu';
import { GuideOverlay } from './guide-overlay';
import {
  LIP_HANDLES,
  LIP_SIDES,
  lipHandle,
  lipOutline,
  lipSkin,
  lipStrokes,
  type LipHandle,
  type LipShape,
  type LipSide,
  type LipSkin,
} from './lip-guide';
import { skinGrid, skinUnit } from './skin-grid';
import type { Studio } from './studio';
import type { PaintAnchor, PaintAnchorIndex, SkinSpot } from './surface-picking';

/** Zone de l'atlas couverte par le guide des lèvres. */
const BOX = { u0: 0.37, u1: 0.63, v0: 0.25, v1: 0.36 };
export const LIP_BOXES = [BOX];
/** Lèvres du visage affiché, en millimètres ; `null` si la peau n'y a pas de coordonnées. */
export function lipSkinOf(index: PaintAnchorIndex): LipSkin | null {
  if (!index.size) return null;
  const { read, climb } = skinGrid(index, BOX, skinUnit(index)),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    skin = lipSkin({ climb, span: (from, to) => (read(from, a) && read(to, b) ? a.distanceTo(b) : 0) });
  return LIP_SIDES.every(side => skin.rails[side].at(-1)!.run > 20) ? skin : null;
}

/** Projection du guide des lèvres sur l'image affichée. */
export class LipOverlay extends GuideOverlay<LipSkin> {
  private anchors: {
    outlines: Record<LipSide, PaintAnchor[]>;
    handles: Record<LipHandle, PaintAnchor | null>;
  } | null = null;
  private shape: LipShape | null = null;
  constructor(studio: Studio) {
    super(studio, LIP_BOXES, lipSkinOf);
  }
  protected stale() {
    this.anchors = null;
  }
  setShape(shape: LipShape) {
    this.shape = shape;
    this.anchors = null;
  }
  strokes(shape: LipShape) {
    return this.refresh() ? lipStrokes(shape, this.skin!) : [];
  }
  /** Place à l'écran d'un point pour une forme donnée. */
  handle(shape: LipShape, name: LipHandle) {
    return this.refresh() ? this.project(lipHandle(shape, name, this.skin!)) : null;
  }
  /** Contours et points de réglage de l'image courante. Une cellule sans peau, près d'un coin, est enjambée. */
  frame() {
    if (!this.shape || !this.refresh()) return null;
    const { shape, skin, index } = this;
    this.anchors ??= {
      outlines: Object.fromEntries(
        LIP_SIDES.map(side => [side, lipOutline(shape, side, skin!).flatMap(uv => index!.find(uv) ?? [])]),
      ) as Record<LipSide, PaintAnchor[]>,
      handles: Object.fromEntries(
        LIP_HANDLES.map(name => [name, index!.find(lipHandle(shape, name, skin!))]),
      ) as Record<LipHandle, PaintAnchor | null>,
    };
    const { outlines, handles } = this.anchors,
      spot = (anchor: PaintAnchor | null) => anchor && this.spot(anchor);
    return {
      outlines: { upper: outlines.upper.map(spot), lower: outlines.lower.map(spot) },
      handles: Object.fromEntries(LIP_HANDLES.map(name => [name, spot(handles[name])])) as Record<
        LipHandle,
        SkinSpot | null
      >,
    };
  }
}
