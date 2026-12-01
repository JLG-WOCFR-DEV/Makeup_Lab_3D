import * as THREE from 'three/webgpu';
import { float, vec2, vec4, fwidth, normalWorldGeometry, positionWorld, smoothstep } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SkinNodeMaterial, applySkinShading } from '../apps/web-studio/src/skin-shading';

// Preuve isolée : aucun Studio, localStorage ou IndexedDB.
const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGPURenderer({ forceWebGL: params.has('webgl'), antialias: true });
await renderer.init();
if (!params.has('webgl') && !(renderer.backend as any).isWebGPUBackend) throw new Error('WebGPU attendu');
renderer.setSize(720, 720);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.append(renderer.domElement);
const directory = '/assets/avatars/' + (params.get('face') ?? 'makeup-neutral') + '/';
const manifest = await (await fetch(directory + 'manifest.json')).json();
const { scene: root } = await new GLTFLoader().loadAsync(directory + manifest.geometry);
let skin: THREE.Mesh;
root.traverse(o => {
  if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).userData.makeupSurface === 'skin')
    skin = o as THREE.Mesh;
});
const loader = new THREE.TextureLoader();
const maps = await Promise.all(
  ['skinColor', 'skinNormal', 'skinSurface'].map(key => loader.loadAsync(directory + manifest.textures[key].file)),
);
maps.forEach((t, i) => {
  t.flipY = false;
  t.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
});
root.updateMatrixWorld(true);
root.scale.setScalar(100);
root.updateMatrixWorld(true);
const mat = new SkinNodeMaterial({ map: maps[0], normalMap: maps[1], roughnessMap: maps[2], roughness: 1 });
mat.prepareTranslucency(skin!);
applySkinShading(mat, maps[1]!, maps[2]!, vec2(1, -1), float(1), float(1), null);
// Témoin historique, uniquement dans ce banc : doit révéler les facettes et faire échouer le pilote.
if (params.has('legacy'))
  mat.skinTranslucencyNode = smoothstep(
    0.9,
    3.2,
    fwidth(normalWorldGeometry).length().div(fwidth(positionWorld).length().max(1e-6)),
  );
skin!.material = mat;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#dededb');
scene.add(root);
const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 200);
// Positions glTF en mètres, tête vers +Z ; oreille gauche vue de l'arrière.
const pos = skin!.geometry.getAttribute('position');
const coords = skin!.geometry.getAttribute('uv');
let nearest = 0,
  distance = Infinity;
for (let i = 0; i < pos.count; i++) {
  const d =
    (coords.getX(i) - (params.has('right') ? 0.165273568 : 0.835399121)) ** 2 + (coords.getY(i) - 0.5285822299) ** 2;
  if (d < distance) {
    distance = d;
    nearest = i;
  }
}
const target = new THREE.Vector3()
  .fromBufferAttribute(pos, nearest)
  .applyMatrix4(skin!.matrixWorld)
  .add(new THREE.Vector3(0, 2, 0));
camera.position.copy(target).add(new THREE.Vector3(params.has('right') ? -7 : 7, 0, -11));
camera.lookAt(target);
const light = new THREE.DirectionalLight(0xffffff, 3);
light.position.copy(target).add(new THREE.Vector3(-5, 3, 15));
light.target.position.copy(target);
scene.add(light, light.target, new THREE.AmbientLight(0xffffff, 0.35));
const capture = async () => {
  await renderer.renderAsync(scene, camera);
  return renderer.domElement.toDataURL();
};
(window as any).proof = {
  mat,
  skin: skin!,
  renderer,
  scene,
  camera,
  target,
  light,
  async capture(mode: string) {
    if (mode === 'mask') {
      const debug = new THREE.MeshBasicNodeMaterial();
      debug.fragmentNode = vec4(mat.skinTranslucencyNode, mat.skinTranslucencyNode, mat.skinTranslucencyNode, 1);
      skin!.material = debug;
    } else skin!.material = mat;
    return capture();
  },
};
await capture();
(window as any).ready = true;
