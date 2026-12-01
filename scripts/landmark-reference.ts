import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

/** Authoring-only inference on our own frontal render; no camera or personal photo. */
export async function detectReferenceLandmarks(canvas: HTMLCanvasElement) {
  const project = '/Volumes/Dev/Code/Makeup_Lab_3D';
  const response = await fetch(`/@fs${project}/pipeline/metahuman/glb-geometry.json`);
  if (!response.ok) throw new Error('Rapport géométrique absent.');
  const geometry: { saved: boolean; previews: string[]; sha256: string; blender_world_bounds_m: number[][] } =
    await response.json();
  const imagePath = geometry.previews.find(p => p.endsWith('/negative-y.png'));
  if (!geometry.saved || !imagePath?.startsWith(`${project}/assets-source/metahuman/`))
    throw new Error('Rendu frontal local absent.');
  const image = new Image();
  image.src = `/@fs${imagePath}`;
  await image.decode();
  const wasm = await FilesetResolver.forVisionTasks(`/@fs${project}/node_modules/@mediapipe/tasks-vision/wasm`);
  const detector = await FaceLandmarker.createFromOptions(wasm, {
    baseOptions: {
      modelAssetPath: `/@fs${project}/assets-source/models/mediapipe-face-landmarker/face_landmarker-v1-float16.task`,
      delegate: 'CPU',
    },
    runningMode: 'IMAGE',
    numFaces: 1,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false,
  });
  let result;
  const start = performance.now();
  try {
    result = detector.detect(image);
  } finally {
    detector.close();
  }
  const durationMs = performance.now() - start;
  if (result.faceLandmarks.length !== 1 || result.faceLandmarks[0]?.length !== 478)
    throw new Error('Le rendu ne produit pas exactement un visage et 478 repères.');
  const landmarks = result.faceLandmarks[0];
  if (landmarks.some(p => ![p.x, p.y, p.z].every(Number.isFinite))) throw new Error('Repère non fini.');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponible.');
  context.drawImage(image, 0, 0);
  context.fillStyle = '#00ffae';
  for (const point of landmarks.slice(0, 468)) {
    context.beginPath();
    context.arc(point.x * canvas.width, point.y * canvas.height, 0.6, 0, Math.PI * 2);
    context.fill();
  }
  return {
    detectedAt: new Date().toISOString(),
    imagePath,
    glbSha256: geometry.sha256,
    width: canvas.width,
    height: canvas.height,
    model: 'FaceLandmarker float16 version 1',
    library: '1.1.1',
    delegate: 'CPU',
    durationMs,
    landmarks,
    blenderWorldBoundsM: geometry.blender_world_bounds_m,
    camera: {
      direction: 'negative-y',
      projection: 'orthographic',
      orthoScale:
        Math.max(...geometry.blender_world_bounds_m[1]!.map((v, i) => v - geometry.blender_world_bounds_m[0]![i]!)) *
        1.2,
    },
    canonicalMappingVerified: false,
  };
}
