// Essayage photo (lot 5.3) : copie locale du modèle FaceLandmarker et du wasm MediaPipe dans le dossier public du studio.
// Aucun téléchargement : le modèle vient de assets-source/ (provenance et SHA-256 vérifiés), le wasm de node_modules.
// Usage : node scripts/prepare-photo-tryon.mjs
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const source = resolve('assets-source/models/mediapipe-face-landmarker'),
  out = resolve('apps/web-studio/public/assets/photo-tryon');
const provenance = JSON.parse(await readFile(resolve(source, 'provenance.json'), 'utf8'));
const model = await readFile(resolve(source, 'face_landmarker-v1-float16.task'));
const sha256 = createHash('sha256').update(model).digest('hex');
if (sha256 !== provenance.sha256 || model.length !== provenance.bytes) throw new Error(`Modèle inattendu (${sha256}).`);
const wasm = resolve('node_modules/@mediapipe/tasks-vision/wasm');
const library = JSON.parse(
  await readFile(resolve('node_modules/@mediapipe/tasks-vision/package.json'), 'utf8'),
).version;
await mkdir(out, { recursive: true });
await writeFile(resolve(out, 'face_landmarker.task'), model);
await cp(wasm, resolve(out, 'wasm'), { recursive: true });
await writeFile(
  resolve(out, 'manifest.json'),
  JSON.stringify(
    {
      model: 'face_landmarker.task',
      sha256,
      bytes: model.length,
      license: provenance.license,
      library,
      preparedAt: new Date().toISOString(),
    },
    null,
    1,
  ),
);
console.log(`Essayage photo prêt : ${out} (modèle ${sha256.slice(0, 12)}, MediaPipe ${library}).`);
