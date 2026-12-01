import * as THREE from 'three/webgpu';
import { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import { lightingSettings } from '../apps/web-studio/src/lighting';
const params = new URLSearchParams(location.search),
  status = document.querySelector('#status')!;
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has('webgl') });
status.textContent = 'Initialisation du renderer';
renderer.setSize(128, 128);
document.body.append(renderer.domElement);
await renderer.init();
status.textContent = 'Renderer prêt';
const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10),
  light = new THREE.DirectionalLight();
camera.position.z = 3;
const material = new THREE.MeshBasicNodeMaterial({ color: 'red' }),
  geometry = new THREE.PlaneGeometry(2, 2);
scene.add(new THREE.Mesh(geometry, material));
const lighting = new StudioLighting(renderer, scene, camera, light);
status.textContent = 'Préparation de la lumière';
lighting.apply(lightingSettings({ lighting: 'softbox', ambientOcclusion: false }));
const internals = lighting as unknown as {
  shadowCache: { update(s: THREE.Scene, l: THREE.DirectionalLight): void };
  pipeline: { render(): void };
};
const old = () => {
  internals.shadowCache.update(scene, light);
  internals.pipeline.render();
};
const next = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
status.textContent = 'Comparaison des rendus';
const results = [];
try {
  for (const variant of ['before', 'after']) {
    const render = variant === 'before' ? old : () => lighting.render();
    material.color.set('red');
    await next();
    render();
    await next();
    render();
    // Deux présentations dans une même callback, sans timer entre les deux.
    material.color.set('blue');
    render();
    const first = renderer.domElement.toDataURL();
    await next();
    render();
    const second = renderer.domElement.toDataURL();
    results.push({ variant, stale: first !== second });
  }
  if (!results[0]!.stale || results[1]!.stale) throw Error('La régression doit être rouge avant et verte après');
  status.textContent = 'Contrôles réussis : image périmée avant, pause exacte après.';
  document.querySelector('#report')!.textContent = JSON.stringify(results);
  const sink = params.get('sink');
  if (sink)
    await fetch(`http://127.0.0.1:${sink}/save?name=frame-${params.has('webgl') ? 'webgl' : 'webgpu'}.json`, {
      method: 'POST',
      body: JSON.stringify(results),
    });
} catch (e) {
  status.textContent = String(e);
  throw e;
} finally {
  lighting.dispose();
  material.dispose();
  geometry.dispose();
  renderer.dispose();
}
