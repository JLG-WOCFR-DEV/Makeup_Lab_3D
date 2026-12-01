/** Contrôle du rendu seul : vrais avatar, matériaux et éclairage, sans catalogue ni moteur de peinture. */
import * as THREE from 'three/webgpu';
import { loadAvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import { lightingSettings } from '../apps/web-studio/src/lighting';
import {
  HairDeepShadow,
  setHairShadingModel,
  setHairTint,
  setHairAppearance,
} from '../apps/web-studio/src/hair-shading';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run() {
  const params = new URLSearchParams(location.search),
    backend = params.get('backend') === 'webgl' ? 'webgl' : 'webgpu';
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: backend === 'webgl' });
  renderer.setPixelRatio(1.5);
  renderer.setSize(960, 800);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  document.querySelector('#stage')!.append(renderer.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(35, 960 / 800, 0.1, 150),
    key = new THREE.DirectionalLight('white', 3);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 0.1, far: 80 });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0001;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 3;
  scene.add(key);
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const surface = await loadAvatarSurface('metahuman', face, 'bob');
  scene.add(surface.root);
  scene.updateMatrixWorld(true);
  const lighting = new StudioLighting(renderer, scene, camera, key),
    shadow = new HairDeepShadow(renderer, key);
  surface.setHairShading('hair-shading-v3');
  setHairShadingModel('hair-shading-v3');
  setHairTint('brown');
  setHairAppearance();
  const post = async (name: string, body: Blob | string) => {
    if (!params.has('sink')) return;
    const response = await fetch(`http://127.0.0.1:${params.get('sink')}/save?name=${name}`, { method: 'POST', body });
    if (!response.ok) throw Error('Capture locale refusée');
  };
  const image = async () => {
    shadow.render(scene, surface.visibleHair, true);
    lighting.render();
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = renderer.domElement.toDataURL();
    });
    return img;
  };
  const results: object[] = [];
  try {
    for (const style of (params.get('styles')?.split(',') ?? ['bob', 'coils', 'bun']) as HairStyleId[]) {
      await surface.setHair(style);
      await surface.scalpPending;
      surface.animateHair(0);
      for (const view of ['front', 'right']) {
        document.querySelector('#status')!.textContent = `${style} · ${view}`;
        camera.position.set(view === 'front' ? 0 : -31.488, 3.4, view === 'front' ? 51.528 : 39.72);
        camera.lookAt(0, 3.4, 2);
        lighting.apply(lightingSettings({ lighting: 'softbox' }));
        const images: HTMLImageElement[] = [];
        for (const amount of [0, 1]) {
          surface.visibleHair!.setFibres(amount);
          await image();
          await wait(200);
          await image();
          await wait(200);
          images.push(await image());
        }
        const canvas = document.createElement('canvas');
        canvas.width = 960;
        canvas.height = 660;
        const ctx = canvas.getContext('2d')!;
        images.forEach((img, i) => {
          ctx.drawImage(img, img.width * 0.25, 0, img.width * 0.5, img.height * 0.825, i * 480, 0, 480, 660);
          ctx.fillStyle = '#f6f6f4';
          ctx.fillRect(i * 480, 0, 480, 32);
          ctx.fillStyle = '#222';
          ctx.font = '18px system-ui';
          ctx.fillText(i ? 'Cartes + fibres en volume' : 'Cartes seules', i * 480 + 15, 23);
        });
        const name = `hair-fibres-render-${backend}-${style}-${view}.png`;
        await post(name, await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!))));
        results.push({
          style,
          view,
          count: surface.visibleHair!.fibreCount,
          hairline: surface.visibleHair!.fibreHairlineCount,
          image: name,
        });
      }
    }
    return { passed: true, backend, results };
  } finally {
    shadow.dispose();
    lighting.dispose();
    surface.dispose();
    renderer.dispose();
  }
}
