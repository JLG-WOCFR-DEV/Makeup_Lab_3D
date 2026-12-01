import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mix, texture, uv, vec2, vec3 } from 'three/tsl';
import { buildMask, parseCanonicalOBJ, regionAt, REGION_LANDMARKS } from '../packages/face-canonical/src/model';

function imageSize(image: unknown): [number, number] {
  if (
    !image ||
    typeof image !== 'object' ||
    !('width' in image) ||
    !('height' in image) ||
    typeof image.width !== 'number' ||
    typeof image.height !== 'number' ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    throw new Error('Dimensions de texture non disponibles.');
  }
  return [image.width, image.height];
}

/** Independent import proof. Does not alter the studio, its atlas or its saved looks. */
export async function showAvatarReference(stage: HTMLElement, kind: 'lps' | 'metahuman' | 'metahuman-mapping' = 'lps') {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(768, 768);
  renderer.toneMapping = THREE.AgXToneMapping;
  stage.append(renderer.domElement);
  const cleanups: (() => void)[] = [() => renderer.dispose()];
  window.addEventListener(
    'pagehide',
    () => {
      for (const cleanup of cleanups.reverse()) cleanup();
    },
    { once: true },
  );
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#292929');
  const projectPath = '/Volumes/Dev/Code/Makeup_Lab_3D';
  let assetPath = `${projectPath}/assets-source/reference/lps-head/derived/lps-head-reference.glb`;
  if (kind !== 'lps') {
    const response = await fetch(
      `/@fs${projectPath}/pipeline/metahuman/${kind === 'metahuman-mapping' ? 'canonical-mapping' : 'glb-geometry'}.json`,
    );
    if (!response.ok) throw new Error('Rapport GLB MetaHuman absent.');
    const record: { saved?: boolean; glb?: string } = await response.json();
    if (
      !record.saved ||
      !record.glb?.startsWith(`${projectPath}/assets-source/metahuman/`) ||
      !record.glb.endsWith('.glb')
    ) {
      throw new Error('Le rapport ne référence pas un GLB MetaHuman local validé.');
    }
    assetPath = record.glb;
  }
  const avatar = await new GLTFLoader().loadAsync(`/@fs${assetPath}`);
  scene.add(avatar.scene);
  let canonicalFace: ReturnType<typeof parseCanonicalOBJ> | null = null;
  let mappingMaterial: THREE.MeshStandardNodeMaterial | null = null;
  if (kind === 'metahuman-mapping') {
    const response = await fetch('/assets/canonical/canonical_face_model.obj');
    if (!response.ok) throw new Error('Canonique absent.');
    canonicalFace = parseCanonicalOBJ(await response.text());
    const size = 1024,
      mask = buildMask(canonicalFace, size),
      pixels = new Uint8Array(size * size * 4);
    const colours = [
      [0, 0, 0, 0],
      [217, 4, 107, 255],
      [5, 179, 89, 255],
      [217, 5, 4, 255],
      [6, 38, 217, 255],
    ];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        pixels.set(colours[mask[(size - 1 - y) * size + x]!]!, (y * size + x) * 4);
      }
    const regionTexture = new THREE.DataTexture(pixels, size, size);
    regionTexture.needsUpdate = true;
    // Blender's glTF exporter flips V for every UV set. The look atlas stays V-up.
    const gltfUv = uv(1);
    const sample = texture(regionTexture, vec2(gltfUv.x, gltfUv.y.oneMinus()));
    mappingMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.65, metalness: 0 });
    mappingMaterial.colorNode = mix(vec3(0.32), sample.rgb, sample.a);
    cleanups.push(() => {
      regionTexture.dispose();
      mappingMaterial?.dispose();
    });
  }
  const bounds = new THREE.Box3().setFromObject(avatar.scene);
  const centre = bounds.getCenter(new THREE.Vector3());
  const height = bounds.getSize(new THREE.Vector3()).y;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.001, 10);
  camera.position.set(centre.x, centre.y, centre.z + height * 2.3);
  camera.lookAt(centre);
  scene.add(new THREE.HemisphereLight('#e7edf6', '#55483d', 1));
  const key = new THREE.DirectionalLight('#fff4e7', 2.2);
  key.position.set(-0.5, 0.6, 1);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#e5ecff', 0.5);
  fill.position.set(0.6, 0.1, 0.5);
  scene.add(fill);
  const controls = new OrbitControls(camera, renderer.domElement);
  cleanups.push(() => controls.dispose());
  controls.target.copy(centre);
  controls.minDistance = height * 0.65;
  controls.maxDistance = height * 4;
  controls.update();
  const render = () => {
    void renderer.renderAsync(scene, camera);
  };
  controls.addEventListener('change', render);
  const meshes: {
    name: string;
    vertices: number;
    triangles: number;
    attributes: string[];
    baseColor: number[] | null;
    normal: number[] | null;
  }[] = [];
  avatar.scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mappingMaterial) {
      (mesh.material as THREE.Material).dispose();
      mesh.material = mappingMaterial;
    }
    const material = mesh.material as THREE.MeshStandardMaterial;
    cleanups.push(() => {
      mesh.geometry.dispose();
      material.map?.dispose();
      material.normalMap?.dispose();
      material.dispose();
    });
    if (kind === 'lps' && (!material.map || !material.normalMap))
      throw new Error('Texture de peau ou carte normale absente.');
    if (!mesh.geometry.getAttribute('uv') || !mesh.geometry.getAttribute('tangent'))
      throw new Error('UV ou tangentes absentes.');
    if (kind === 'metahuman-mapping' && !mesh.geometry.getAttribute('uv1'))
      throw new Error('Canal canonique UV1 absent.');
    if (
      (material.map && material.map.colorSpace !== THREE.SRGBColorSpace) ||
      material.normalMap?.colorSpace === THREE.SRGBColorSpace
    )
      throw new Error('Espaces colorimétriques incorrects.');
    if (kind !== 'lps' && (('isSkinnedMesh' in mesh && mesh.isSkinnedMesh) || material.name.includes('M_Hide')))
      throw new Error('Squelette ou surface masquée présent dans le GLB statique.');
    meshes.push({
      name: mesh.name,
      vertices: mesh.geometry.getAttribute('position').count,
      triangles: (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3,
      attributes: Object.keys(mesh.geometry.attributes),
      baseColor: material.map ? imageSize(material.map.image) : null,
      normal: material.normalMap ? imageSize(material.normalMap.image) : null,
    });
  });
  if (!meshes.length) throw new Error('GLB sans maillage.');
  const raycastChecks: { expected: string; observed: string | null; uv1: number[] | null; passed: boolean }[] = [];
  if (kind === 'metahuman-mapping' && canonicalFace) {
    const response = await fetch(`/@fs${projectPath}/pipeline/metahuman/frontal-landmarks.json`);
    const registration: {
      landmarks: { x: number; y: number }[];
      blenderWorldBoundsM: number[][];
      camera: { orthoScale: number };
    } = await response.json();
    const [low, high] = registration.blenderWorldBoundsM;
    const centreBlender = low!.map((v, i) => (v + high![i]!) / 2);
    const scale = registration.camera.orthoScale;
    avatar.scene.updateMatrixWorld(true);
    for (const [region, ids] of Object.entries(REGION_LANDMARKS)) {
      const anchors = region === 'upperLip' ? [0, 13] : region === 'lowerLip' ? [17, 14] : ids;
      const imagePoint = anchors.reduce(
        (sum, i) => [
          sum[0]! + registration.landmarks[i]!.x / anchors.length,
          sum[1]! + registration.landmarks[i]!.y / anchors.length,
        ],
        [0, 0],
      );
      const x = centreBlender[0]! + (imagePoint[0]! - 0.5) * scale;
      const y = centreBlender[2]! + (0.5 - imagePoint[1]!) * scale;
      for (const back of [false, true]) {
        const ray = new THREE.Raycaster(
          new THREE.Vector3(x, y, -centreBlender[1]! + (back ? -1.1 : 1.1)),
          new THREE.Vector3(0, 0, back ? 1 : -1),
        );
        const hit = ray.intersectObject(avatar.scene, true)[0];
        const observed = hit?.uv1 ? regionAt(canonicalFace, { u: hit.uv1.x, v: 1 - hit.uv1.y }) : null;
        const passed = back ? observed === null : observed === region;
        raycastChecks.push({
          expected: back ? 'back: no makeup' : region,
          observed,
          uv1: hit?.uv1?.toArray() ?? null,
          passed,
        });
      }
    }
    if (raycastChecks.some(check => !check.passed))
      throw new Error('Correspondance canonique incorrecte : ' + JSON.stringify(raycastChecks));
  }
  await renderer.renderAsync(scene, camera);
  return {
    status: 'passed',
    avatar: kind,
    renderer: renderer.backend.constructor.name,
    viewport: '768 × 768, DPR 1',
    meshes,
    size: bounds.getSize(new THREE.Vector3()).toArray(),
    canonicalMapping: kind === 'metahuman-mapping' ? 'experimental UV1 / region shader' : false,
    calibratedSkin: false,
    SSS: false,
    geometryOnly: kind !== 'lps',
    assetPath,
    raycastChecks,
    canonicalUvConvention: kind === 'metahuman-mapping' ? 'glTF UV1 (u, 1-v) → look canonical (u, v)' : null,
  };
}
