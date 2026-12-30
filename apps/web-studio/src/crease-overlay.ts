import * as THREE from 'three/webgpu';
import {
  CREASE_HANDLES,
  creaseHandle,
  creaseOutline,
  creaseSkin,
  creaseStrokes,
  type CreaseHandle,
  type CreaseShape,
  type CreaseSkin,
  type CreaseSkins,
} from './crease-guide';
import { GuideOverlay } from './guide-overlay';
import type { LinerSide } from './liner-guide';
import { skinGrid, skinUnit, type SkinGrid } from './skin-grid';
import type { Studio } from './studio';
import type { PaintAnchor, PaintAnchorIndex, SkinSpot } from './surface-picking';

/** Zone de l'atlas couverte par le guide autour de chaque œil. */
const BOX = { u0: 0.2, u1: 0.46, v0: 0.6, v1: 0.73 };
export const CREASE_BOXES = [BOX, { ...BOX, u0: 1 - BOX.u1, u1: 1 - BOX.u0 }];

function sideSkin({ read, climb }: SkinGrid): CreaseSkin | null {
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  return creaseSkin({
    climb,
    span: (from, to) => (read(from, a) && read(to, b) ? a.distanceTo(b) : 0),
    profile: uv => (read(uv, a) ? [a.y, a.z] : null),
  });
}
/** Replis des deux yeux du visage affiché, en millimètres ; `null` si la peau n'y a pas de coordonnées. */
export function creaseSkins(index: PaintAnchorIndex): CreaseSkins | null {
  if (!index.size) return null;
  const unit = skinUnit(index),
    right = sideSkin(skinGrid(index, BOX, unit)),
    left = sideSkin(skinGrid(index, BOX, unit, true));
  return right && left ? { right, left } : null;
}

type Side<T> = { outline: (T | null)[]; handles: Record<CreaseHandle, T | null> };
/** Projection du guide du creux sur l'image affichée. */
export class CreaseOverlay extends GuideOverlay<CreaseSkins> {
  private anchors: Record<LinerSide, Side<PaintAnchor>> | null = null;
  private shape: CreaseShape | null = null;
  constructor(studio: Studio) {
    super(studio, CREASE_BOXES, creaseSkins);
  }
  protected stale() {
    this.anchors = null;
  }
  setShape(shape: CreaseShape) {
    this.shape = shape;
    this.anchors = null;
  }
  strokes(shape: CreaseShape) {
    if (!this.refresh()) return [];
    return creaseStrokes(shape, this.skin!, (uv, radius) => this.studio.guideReach(uv, radius));
  }
  /** Place à l'écran d'un point pour une forme donnée. */
  handle(shape: CreaseShape, name: CreaseHandle, side: LinerSide) {
    return this.refresh() ? this.project(creaseHandle(shape, name, side, this.skin![side])) : null;
  }
  /** Contours et points de réglage de l'image courante. */
  frame() {
    if (!this.shape || !this.refresh()) return null;
    const { shape, skin, index } = this,
      each = <T>(of: (side: LinerSide) => T) => ({ right: of('right'), left: of('left') }),
      grips = <T>(of: (name: CreaseHandle) => T) =>
        Object.fromEntries(CREASE_HANDLES.map(name => [name, of(name)])) as Record<CreaseHandle, T>;
    this.anchors ??= each(side => ({
      outline: creaseOutline(shape, side, skin![side]).flatMap(uv => index!.find(uv) ?? []),
      handles: grips(name => index!.find(creaseHandle(shape, name, side, skin![side]))),
    }));
    const anchors = this.anchors,
      spot = (anchor: PaintAnchor | null) => anchor && this.spot(anchor);
    return each((side): Side<SkinSpot> => ({
      outline: anchors[side].outline.map(spot),
      handles: grips(name => spot(anchors[side].handles[name])),
    }));
  }
}
