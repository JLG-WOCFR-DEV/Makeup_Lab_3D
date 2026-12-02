import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export async function openCameraLandmarker(worker = false) {
  const base = new URL('/assets/photo-tryon/', globalThis.location.origin).href;
  const wasm = await FilesetResolver.forVisionTasks(base + 'wasm', worker);
  return FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: base + 'face_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
  });
}
