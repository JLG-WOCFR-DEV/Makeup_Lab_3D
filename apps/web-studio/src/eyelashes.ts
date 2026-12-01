import { imageType, losslessImage } from './lossless-assets';
import * as THREE from 'three/webgpu';
import { attribute, float, max, texture, uv, vec2 } from 'three/tsl';
import { SURFACE_ISLANDS } from '../../../packages/domain/src/surface-cosmetics';
import { buildEyelashFibres, EYELASH_FIBRES, rememberEyelashSource } from './eyelash-fibres';

export const EYELASHES = {
  model: 'epic-eyelash-cards-v1',
  alphaTest: 0.1,
  mipScale: 0.35,
  roughness: 0.45,
  specularIntensity: 0.4,
} as const;
async function verified(directory: string, entry: { file: string; sha256: string; bytes: number }) {
  const response = await fetch(directory + entry.file);
  if (!response.ok) throw new Error('Asset de cils indisponible.');
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(n => n.toString(16).padStart(2, '0'))
    .join('');
  if (bytes.byteLength !== entry.bytes || hash !== entry.sha256) throw new Error('Asset de cils altéré.');
  return bytes;
}

/** Mapping neutre partagé avec la qualification hors navigateur. */
export function bindLashMakeupUV(mesh: THREE.Mesh) {
  const p = mesh.geometry.getAttribute('position'),
    world = Array.from({ length: p.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld),
    );
  const bounds = [-1, 1].map(sign => new THREE.Box3().setFromPoints(world.filter(v => Math.sign(v.x) === sign)));
  const coordinates = new Float32Array(p.count * 2);
  world.forEach((point, i) => {
    const side = point.x < 0 ? 0 : 1,
      box = bounds[side]!,
      size = box.getSize(new THREE.Vector3());
    const island = SURFACE_ISLANDS[side ? 'leftEyelashes' : 'rightEyelashes'];
    coordinates[i * 2] = island.u0 + island.width * (0.01 + (0.98 * (point.x - box.min.x)) / size.x);
    coordinates[i * 2 + 1] = island.v0 + island.height * (0.01 + (0.98 * (point.y - box.min.y)) / size.y);
  });
  mesh.geometry.setAttribute('makeupUV', new THREE.BufferAttribute(coordinates, 2));
}

/** Brins fins guidés par les cartes Epic ; le mode cartes reste réservé aux comparaisons. */
export async function loadEyelashes(directory: string, geometrySha256: string, detail: 'fibres' | 'cards' = 'fibres') {
  const response = await fetch(directory + 'eyelashes.json');
  if (!response.ok) throw new Error(`Cils indisponibles (${response.status}).`);
  const meta = await response.json();
  if (
    meta.model !== EYELASHES.model ||
    meta.geometrySha256 !== geometrySha256 ||
    meta.uvSet !== 0 ||
    meta.coverage !== 'texture alpha' ||
    meta.colorSpace !== 'srgb' ||
    meta.uvConvention !== 'gltf-flipY-false' ||
    !/^eyelashes\.[a-f0-9]{12}\.glb$/.test(meta.geometry?.file ?? '') ||
    !/^eyelashes\.[a-f0-9]{12}\.png$/.test(meta.texture?.file ?? '')
  )
    throw new Error('Cils incompatibles avec le visage.');
  const [geometry, png] = await Promise.all([
    verified(directory, meta.geometry),
    losslessImage(directory + meta.texture.file, meta.texture).then(twin => twin ?? verified(directory, meta.texture)),
  ]);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const url = URL.createObjectURL(new Blob([png], { type: imageType(png) }));
  const decoded = await Promise.allSettled([
    new GLTFLoader().parseAsync(geometry, directory),
    new THREE.TextureLoader().loadAsync(url),
  ]);
  URL.revokeObjectURL(url);
  const [gltf, image] = decoded;
  if (gltf.status === 'rejected' || image.status === 'rejected') {
    if (image.status === 'fulfilled') image.value.dispose();
    if (gltf.status === 'fulfilled')
      gltf.value.scene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          (object.material as THREE.Material).dispose();
        }
      });
    throw new Error('Décodage des cils impossible.');
  }
  const root = gltf.value.scene,
    map = image.value;
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  const source = map.image as HTMLImageElement;
  let coverage: Uint8ClampedArray | null = null;
  if (detail === 'cards') {
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(source, 0, 0);
    coverage = context.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse(object => {
    if (object instanceof THREE.Mesh) meshes.push(object);
  });
  for (const mesh of meshes) {
    bindLashMakeupUV(mesh);
    if (detail === 'fibres') {
      rememberEyelashSource(mesh);
      const original = mesh.geometry;
      mesh.geometry = buildEyelashFibres(mesh);
      original.dispose();
    }
    const previous = mesh.material as THREE.Material;
    const material = new THREE.MeshPhysicalNodeMaterial({
      map,
      side: THREE.DoubleSide,
      alphaTest: EYELASHES.alphaTest,
      alphaToCoverage: true,
      roughness: EYELASHES.roughness,
      specularIntensity: EYELASHES.specularIntensity,
    });
    if (detail === 'fibres') {
      material.alphaTest = 0;
      material.opacityNode = float(1);
      material.colorNode = texture(map, attribute('lashAtlasUV', 'vec2')).rgb;
      material.userData.eyelashModel = EYELASH_FIBRES.model;
    } else {
      const texel = uv().mul(vec2(source.width, source.height));
      const level = max(texel.dFdx().length(), texel.dFdy().length()).max(1).log2();
      material.opacityNode = texture(map)
        .a.mul(float(1).add(level.mul(EYELASHES.mipScale)))
        .clamp(0, 1);
    }
    material.userData.makeupSurface = 'eyelashes';
    mesh.material = material;
    previous.dispose();
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.paintLashes = false;
    mesh.raycast = (raycaster, hits) => {
      if (!mesh.userData.paintLashes) return;
      const candidates: THREE.Intersection[] = [];
      THREE.Mesh.prototype.raycast.call(mesh, raycaster, candidates);
      if (detail === 'fibres') {
        hits.push(...candidates);
        return;
      }
      for (const hit of candidates)
        if (hit.uv) {
          const x = Math.min(source.width - 1, Math.max(0, Math.floor(hit.uv.x * source.width)));
          const y = Math.min(source.height - 1, Math.max(0, Math.floor(hit.uv.y * source.height)));
          if (coverage![(y * source.width + x) * 4 + 3]! / 255 >= EYELASHES.alphaTest) hits.push(hit);
        }
    };
  }
  return { root, map, bytes: meta.geometry.bytes + meta.texture.bytes };
}
