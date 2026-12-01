import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { EyeNodeMaterial, applyEyeShading } from '../apps/web-studio/src/eye-shading';

/** Black iris in a uniform white radiance field. Isolates reflected energy, without colour or eyelids. */
export async function eyeOpticsControl(renderer: THREE.WebGPURenderer) {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10);
  camera.position.z = 3;
  const geometry = new THREE.PlaneGeometry(2, 2),
    coords = geometry.getAttribute('uv');
  for (let i = 0; i < coords.count; i++) coords.setXY(i, 0.5, 0.5);
  const map = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  map.needsUpdate = true;
  const material = new EyeNodeMaterial({ map, roughness: 0.15, metalness: 0 });
  const enabled = uniform(1);
  applyEyeShading(material, { frontAxis: new THREE.Vector3(0, 0, 1), upV: 1 }, enabled);
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  const environment = new THREE.Scene();
  environment.background = new THREE.Color(1, 1, 1);
  const pmrem = new THREE.PMREMGenerator(renderer),
    env = pmrem.fromScene(environment, 0, 0.1, 10);
  scene.environment = env.texture;
  const target = new THREE.RenderTarget(32, 32, { type: THREE.FloatType });
  const previous = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const sample = async () => {
    await renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    return Array.from(await renderer.readRenderTargetPixelsAsync(target, 16, 16, 1, 1)).slice(0, 3);
  };
  try {
    const reflected = await sample();
    scene.environmentIntensity = 0.01;
    const dim = await sample();
    scene.environmentIntensity = 0;
    const dark = await sample();
    scene.environmentIntensity = 1;
    camera.position.set(Math.sin(Math.PI / 3) * 3, 0, Math.cos(Math.PI / 3) * 3);
    camera.lookAt(0, 0, 0);
    const grazing = await sample();
    // Normal-incidence water/cornea reflectance is ≈2–2.5%; allow 4% for finite filtering.
    return {
      passed:
        Math.max(...reflected) <= 0.04 &&
        Math.max(...dark) <= 1e-6 &&
        dim.every((v, i) => Math.abs(v - reflected[i]! * 0.01) < 1e-5) &&
        grazing[0]! > reflected[0]! &&
        grazing[0]! < 1,
      reflected,
      dim,
      dark,
      grazing60Degrees: grazing,
      maximumNormalReflectance: 0.04,
    };
  } finally {
    renderer.setRenderTarget(null);
    renderer.toneMapping = previous;
    target.dispose();
    env.dispose();
    pmrem.dispose();
    material.dispose();
    map.dispose();
    geometry.dispose();
  }
}
