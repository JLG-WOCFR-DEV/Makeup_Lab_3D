import { Vector2, type Camera, type Raycaster } from 'three/webgpu';
import type { AvatarSurface } from './avatar-surface';
import { closestSurfaceHit } from './closest-surface-hit';
import { mascaraSurfaceHit, type MascaraContactModel } from './mascara-picking';

/** Projette un contact CSS sur la surface autorisée, en tenant compte des obstacles devant la peau ou les cils. */
export function brushContact(
  ray: Raycaster,
  camera: Camera,
  rect: DOMRect,
  x: number,
  y: number,
  surface: AvatarSurface,
  spoolie: boolean,
  model?: MascaraContactModel,
) {
  if (rect.width <= 0 || rect.height <= 0) return;
  const point = new Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
  ray.setFromCamera(point, camera);
  return spoolie
    ? mascaraSurfaceHit(ray, surface.root, surface.paintMesh, { camera, viewportHeight: rect.height, model })
    : closestSurfaceHit(ray, surface.root, surface.paintMesh);
}
