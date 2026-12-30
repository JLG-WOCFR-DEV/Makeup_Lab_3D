import * as THREE from 'three/webgpu';
import type { AvatarSurface } from './avatar-surface';
import type { ViewAngle } from './shortcuts';

/**
 * Cadrages de caméra des vues du studio, sortis de `Studio.view()` (lot 5.4) sans changement de valeur : mêmes points de
 * peinture, mêmes distances et même ordre de repli (oreille sans attache, menton sans point → cadrage de portrait).
 */
export function cameraPlacement(
  angle: ViewAngle,
  surface: AvatarSurface,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  if (angle === 'left-ear' || angle === 'right-ear') {
    const anchor = surface.jewelry?.anchors.get(angle === 'left-ear' ? 'leftLobe1' : 'rightLobe1');
    if (anchor) {
      const point = surface.root.localToWorld(anchor.sample().position);
      return { target: point.clone(), position: point.clone().add(new THREE.Vector3(Math.sign(point.x) * 24, 1, 3)) };
    }
  }
  if (angle === 'under-chin') {
    const point = surface.paintWorldPoint({ u: 0.09, v: 0.08 });
    if (point) {
      point.add(new THREE.Vector3(0, 2, 3));
      return { target: point.clone(), position: point.clone().add(new THREE.Vector3(0, -14, 25)) };
    }
  }
  if (angle === 'mouth-front' || angle === 'mouth-left' || angle === 'mouth-right') {
    // À hauteur des lèvres, à 15 unités : de face, ou à 40° pour dégager une commissure (gauche comme « ¾ gauche »).
    const point = surface.paintWorldPoint({ u: 0.5, v: 0.3 });
    if (point) {
      const side = angle === 'mouth-left' ? 1 : angle === 'mouth-right' ? -1 : 0,
        turn = side * THREE.MathUtils.degToRad(40);
      return {
        target: point.clone(),
        position: point.clone().add(new THREE.Vector3(Math.sin(turn) * 15, 0.8, Math.cos(turn) * 15)),
      };
    }
  }
  if (angle === 'cheeks') {
    // Les deux pommettes en largeur : sur un téléphone, la vue de face laisse 50 px à chaque joue.
    const point = surface.paintWorldPoint({ u: 0.5, v: 0.47 });
    if (point) return { target: point.clone(), position: point.clone().add(new THREE.Vector3(0, 0, 31)) };
  }
  if (angle === 'neck' || angle === 'eyes') {
    const point = surface.paintWorldPoint(angle === 'neck' ? { u: 0.09, v: 0.08 } : { u: 0.5, v: 0.65 });
    if (point)
      return {
        target: point.clone(),
        position: point.clone().add(new THREE.Vector3(0, 0, angle === 'neck' ? 30 : 22)),
      };
  }
  const lips = surface.worldPoint({ u: 0.5, v: 0.3 });
  const avatarScale = surface.id === 'metahuman' ? 1.6 : 1;
  const portraitY = surface.id === 'metahuman' ? 2 : -0.6;
  return {
    position: new THREE.Vector3(
      (angle === 'left' ? 24 : angle === 'right' ? -24 : 0) * avatarScale,
      angle === 'lips' ? (lips?.y ?? -4) : portraitY,
      angle === 'lips' ? (lips?.z ?? 5) + 14 : (angle === 'front' ? 39 : 30) * avatarScale,
    ),
    target: new THREE.Vector3(0, angle === 'lips' ? (lips?.y ?? -4) : portraitY, angle === 'lips' ? (lips?.z ?? 5) : 2),
  };
}
