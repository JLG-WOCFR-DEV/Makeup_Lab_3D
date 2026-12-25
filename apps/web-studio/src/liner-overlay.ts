import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';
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
import { anchorPoint, PaintAnchorIndex, type PaintAnchor } from './surface-picking';

const SIDES: readonly LinerSide[] = ['right', 'left'];
interface Spot {
  x: number;
  y: number;
  /** Tourné vers la caméra. */
  front: boolean;
}

/**
 * Projection du guide de liner sur l'image affichée. Les points s'accrochent aux triangles de peau : ils suivent la
 * paupière, l'expression et la vue sans lancer de rayon ni rien ajouter à la scène.
 */
export class LinerOverlay {
  private index: PaintAnchorIndex | null = null;
  private anchors: Record<
    LinerSide,
    { outline: (PaintAnchor | null)[]; handles: Record<LinerHandle, PaintAnchor | null> }
  > | null = null;
  private shapes: LinerShapes | null = null;
  skins: LinerSkins | null = null;
  constructor(private readonly studio: Studio) {}

  /** Repères du visage affiché, refaits quand sa peau change. Faux si le visage n'a pas de coordonnées à cet endroit. */
  refresh() {
    const surface = this.studio.guideSurface;
    if (!surface) return false;
    if (!this.index?.fits(surface.mesh)) {
      this.index = new PaintAnchorIndex(surface.mesh, LINER_BOXES);
      this.skins = linerSkins(this.index);
      this.anchors = null;
    }
    return !!this.skins;
  }
  setShapes(shapes: LinerShapes) {
    this.shapes = shapes;
    this.anchors = null;
  }
  strokes(shapes: LinerShapes, sides: readonly LinerSide[]) {
    return this.refresh() ? sides.flatMap(side => linerStrokes(shapes[side], side, this.skins![side])) : [];
  }

  /** Position à l'écran (coordonnées de fenêtre) d'un point de l'atlas ; `null` hors de la peau. */
  project(uv: CanonicalUV): Spot | null {
    const anchor = this.refresh() ? this.index!.find(uv) : null;
    return anchor && this.spot(anchor);
  }
  private readonly point = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private spot(anchor: PaintAnchor): Spot {
    const { mesh, camera, canvas } = this.studio.guideSurface!,
      rect = canvas.getBoundingClientRect(),
      point = anchorPoint(mesh, anchor, this.point, this.normal).applyMatrix4(mesh.matrixWorld);
    this.normal.transformDirection(mesh.matrixWorld);
    this.eye.setFromMatrixPosition(camera.matrixWorld).sub(point);
    const front = this.normal.dot(this.eye) > 0;
    point.project(camera);
    return {
      x: rect.left + ((point.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - point.y) / 2) * rect.height,
      front,
    };
  }

  /** Recul nécessaire pour qu'une aile de 10 mm tienne des deux côtés, à `margin` px du bord ; 1 si elle tient déjà. */
  recede(margin: number) {
    if (!this.refresh()) return 1;
    const { left, width } = this.studio.guideSurface!.canvas.getBoundingClientRect(),
      wide = { ...LINER_PRESETS.cat.shape, length: 10 },
      reach = SIDES.map(side => this.project(linerHandles(wide, side, this.skins![side]).tip)).map(spot =>
        spot ? Math.abs(spot.x - left - width / 2) : 0,
      );
    return Math.min(1.8, Math.max(1, Math.max(...reach) / (width / 2 - margin)));
  }

  /** Contours et points de réglage de l'image courante. */
  frame() {
    if (!this.shapes || !this.refresh()) return null;
    const { shapes, skins, index } = this;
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
            ) as Record<LinerHandle, Spot | null>,
          },
        ];
      }),
    ) as Record<LinerSide, { outline: (Spot | null)[]; handles: Record<LinerHandle, Spot | null> }>;
  }
}

/** Chemin SVG fermé, interrompu là où la peau se détourne ou manque. */
export function outlinePath(spots: readonly (Spot | null)[], left: number, top: number) {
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
