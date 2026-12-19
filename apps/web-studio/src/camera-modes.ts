import { MOUSE, TOUCH } from 'three';

/**
 * Camera limits of the studio: the framed portrait (historical limits) or the free camera, which adds
 * panning, zoom towards the pointer, a full turn and the top or underside of the head. Display only:
 * outside the look, the project and the stored preferences.
 */
export interface CameraLimits {
  minDistance: number; maxDistance: number; minPolarAngle: number; maxPolarAngle: number;
  minAzimuthAngle: number; maxAzimuthAngle: number; enablePan: boolean; zoomToCursor: boolean;
  /** Distance of the orbit target from the avatar origin: panning cannot lose the head. */
  maxTargetRadius: number;
}

export const FRAMED_CAMERA: CameraLimits = {
  minDistance: 14, maxDistance: 65, minPolarAngle: Math.PI * .2, maxPolarAngle: Math.PI * .8,
  minAzimuthAngle: -Math.PI * .49, maxAzimuthAngle: Math.PI * .49, enablePan: false, zoomToCursor: false, maxTargetRadius: Infinity,
};
// The camera keeps near .1 and far 150: 95 + 25 leaves the MetaHuman bust (≤ 28.1 units from the origin) inside the frustum.
export const FREE_CAMERA: CameraLimits = {
  minDistance: 1.5, maxDistance: 95, minPolarAngle: 0, maxPolarAngle: Math.PI,
  minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, enablePan: true, zoomToCursor: true, maxTargetRadius: 25,
};
export const cameraLimits = (free: boolean) => free ? FREE_CAMERA : FRAMED_CAMERA;

export interface PointerState { orbitTool: boolean; temporaryOrbit: boolean; free: boolean }
/**
 * Left drag paints unless the Rotation tool or a held Space is active; right drag and two fingers always rotate.
 * In free camera, the middle button pans and Shift + rotation pans (OrbitControls); with the Rotation tool,
 * two fingers pinch and pan, as in a 3D viewer, since one finger already rotates.
 */
export function pointerBindings({ orbitTool, temporaryOrbit, free }: PointerState) {
  const orbit = orbitTool || temporaryOrbit;
  return {
    mouseButtons: { LEFT: orbit ? MOUSE.ROTATE : null, MIDDLE: free ? MOUSE.PAN : MOUSE.DOLLY, RIGHT: MOUSE.ROTATE },
    touches: { ONE: orbit ? TOUCH.ROTATE : null, TWO: free && orbitTool ? TOUCH.DOLLY_PAN : TOUCH.DOLLY_ROTATE },
  };
}
