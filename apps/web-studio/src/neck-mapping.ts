import * as THREE from 'three/webgpu';

/** Îlot supplémentaire du cou. UV0 et UV1 restent inchangés. */
export async function loadNeckMapping(mesh: THREE.Mesh, directory: string, geometrySha256: string) {
  const response = await fetch(directory + 'neck-mapping.json');
  if (!response.ok) throw new Error(`Mapping du cou indisponible (${response.status}).`);
  const meta = await response.json();
  const count = mesh.geometry.getAttribute('position').count;
  if (
    meta.model !== 'neck-mapping-v1' ||
    meta.geometrySha256 !== geometrySha256 ||
    meta.vertices !== count ||
    meta.bytes !== count * 8 ||
    !/^neck-uv\.[a-f0-9]{12}\.bin$/.test(meta.file)
  )
    throw new Error('Mapping du cou incompatible.');
  const source = await fetch(directory + meta.file);
  if (!source.ok) throw new Error('Coordonnées du cou indisponibles.');
  const bytes = await source.arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(n => n.toString(16).padStart(2, '0'))
    .join('');
  if (bytes.byteLength !== meta.bytes || digest !== meta.sha256) throw new Error('Mapping du cou altéré.');
  const coords = new Float32Array(bytes),
    valid = new Float32Array(count),
    faceValid = new Float32Array(count),
    faceUV = mesh.geometry.getAttribute('uv1');
  for (let i = 0; i < count; i++) {
    valid[i] = coords[i * 2]! >= 0 ? 1 : 0;
    faceValid[i] = faceUV.getX(i) >= 0 && faceUV.getX(i) <= 1 && faceUV.getY(i) >= 0 && faceUV.getY(i) <= 1 ? 1 : 0;
  }
  const index = mesh.geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (
      ids.every(id => coords[id * 2]! >= 0) &&
      Math.max(...ids.map(id => coords[id * 2]!)) - Math.min(...ids.map(id => coords[id * 2]!)) > 0.07
    )
      ids.forEach(id => {
        valid[id] = 0;
      });
  }
  // Un seul buffer pour ces trois attributs : peau + paupière animée restent
  // sous la limite WebGPU de huit buffers. Les valeurs et les UV natifs ne changent pas.
  const packed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) packed.set([coords[i * 2]!, coords[i * 2 + 1]!, valid[i]!, faceValid[i]!], i * 4);
  const mapping = new THREE.InterleavedBuffer(packed, 4);
  mesh.geometry.setAttribute('neckUV', new THREE.InterleavedBufferAttribute(mapping, 2, 0));
  mesh.geometry.setAttribute('neckPaintValid', new THREE.InterleavedBufferAttribute(mapping, 1, 2));
  mesh.geometry.setAttribute('facePaintValid', new THREE.InterleavedBufferAttribute(mapping, 1, 3));
  return bytes.byteLength;
}
