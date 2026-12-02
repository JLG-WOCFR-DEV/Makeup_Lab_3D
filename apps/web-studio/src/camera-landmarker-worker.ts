import { openCameraLandmarker } from './camera-landmarker';
import type { CameraLandmarkerReply, CameraLandmarkerRequest } from './camera-tracker';

let detector: Awaited<ReturnType<typeof openCameraLandmarker>>;
const reply = (message: CameraLandmarkerReply) => self.postMessage(message);

self.addEventListener('message', async ({ data }: MessageEvent<CameraLandmarkerRequest>) => {
  try {
    if (data.kind === 'init') {
      detector = await openCameraLandmarker(true);
      reply({ kind: 'ready' });
      return;
    }
    try {
      const landmarks = detector.detectForVideo(data.frame, data.timestamp).faceLandmarks[0] ?? null;
      reply({ kind: 'frame', landmarks });
    } finally {
      data.frame.close();
    }
  } catch (error) {
    reply({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
