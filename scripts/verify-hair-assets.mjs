import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3 } from 'three';

const directory = new URL('../apps/web-studio/public/assets/avatars/makeup-neutral/hair/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
for (const [style, entry] of Object.entries(manifest.styles)) {
  for (const [file, proof] of Object.entries(entry.files)) {
    const bytes = await readFile(new URL(file, directory));
    if (bytes.length !== proof.bytes || createHash('sha256').update(bytes).digest('hex') !== proof.sha256)
      throw Error('Asset modifié : ' + file);
  }
  const bytes = await readFile(new URL(entry.geometry, directory));
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  entry.gltfBoundsMetres = [box.min.toArray(), box.max.toArray()];
  // Blender bounds used to be cached before the fitted positions were evaluated.
  delete entry.blenderBounds;
  let triangles = 0;
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    if (!obj.geometry.attributes.uv || !obj.geometry.attributes.tangent) throw Error('UV/tangentes absents : ' + style);
    triangles += (obj.geometry.index?.count ?? obj.geometry.attributes.position.count) / 3;
    obj.geometry.dispose();
    obj.material.dispose();
  });
  if (triangles !== entry.triangles) throw Error('Nombre de triangles incorrect : ' + style);
  console.log(style, triangles, 'triangles, fichiers intègres, UV et tangentes présents.');
}
for (const [style, proof] of Object.entries(manifest.thumbnails ?? {})) {
  const bytes = await readFile(new URL(proof.file, directory));
  if (bytes.length !== proof.bytes || createHash('sha256').update(bytes).digest('hex') !== proof.sha256)
    throw Error('Vignette modifiée : ' + proof.file);
  if (style !== 'none' && !manifest.styles[style]) throw Error('Vignette sans coiffure : ' + style);
}
const missing = Object.keys(manifest.styles).filter(style => !manifest.thumbnails?.[style]);
if (missing.length || !manifest.thumbnails?.none)
  throw Error('Vignettes absentes : ' + [...missing, ...(manifest.thumbnails?.none ? [] : ['none'])].join(', '));
console.log(Object.keys(manifest.thumbnails).length, 'vignettes intègres.');
if (!process.argv.includes('--check'))
  await writeFile(new URL('manifest.json', directory), JSON.stringify(manifest, null, 2) + '\n');
