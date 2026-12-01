import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { LIGHTING_PRESETS } from '../apps/web-studio/src/lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { eyeOpticsControl } from './eye-optics-control';
import { EYE_SHADING } from '../apps/web-studio/src/eye-shading';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Real studio, disposable study, fixed view. Never accesses saved preferences or IndexedDB. */
export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, data: string) => void,
) {
  const params = new URLSearchParams(location.search),
    prefix = params.get('tag') ?? 'baseline',
    sink = params.get('sink');
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    eyeShading: true,
    eyeColor: 'blue',
  };
  const studio = new Studio(host, atlas, options, () => {});
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    scene: THREE.Scene;
    keyLight: THREE.DirectionalLight;
    surface: AvatarSurface;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const post = async (name: string, body: Blob | string) => {
    if (sink) {
      const r = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(prefix + '-' + name)}`, {
        method: 'POST',
        body,
      });
      if (!r.ok) throw new Error('Capture non enregistrée');
    }
  };
  const errors: string[] = [];
  const shots: { label: string; image: HTMLImageElement; stats: unknown }[] = [];
  const shot = async (label: string) => {
    status.textContent = label;
    studio.screenshot();
    await wait(300);
    studio.screenshot();
    await wait(150);
    const source = studio.screenshot(),
      image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = reject;
      image.src = source;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, image.width, image.height).data;
    // Centred face area, deliberately excludes backdrop. Linear luminance is not camera IRE.
    const values: number[] = [];
    let clipped = 0;
    const linear = (n: number) => {
      const s = n / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    for (let y = Math.round(image.height * 0.3); y < image.height * 0.64; y++)
      for (let x = Math.round(image.width * 0.37); x < image.width * 0.63; x++) {
        const i = (y * image.width + x) * 4,
          r = data[i]!,
          g = data[i + 1]!,
          b = data[i + 2]!;
        values.push(0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b));
        if (Math.max(r, g, b) >= 254) clipped++;
      }
    values.sort((a, b) => a - b);
    const stats = {
      median: values[Math.floor(values.length / 2)],
      p95: values[Math.floor(values.length * 0.95)],
      maximum: values.at(-1),
      clippedFraction: clipped / values.length,
    };
    shots.push({ label, image, stats });
    capture(label, source);
    await post(label + '.png', await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png')));
    return stats;
  };
  try {
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    const before = JSON.stringify(studio.exportLook());
    const optics = await eyeOpticsControl(runtime.renderer);
    studio.view('front');
    const materials: unknown[] = [];
    runtime.surface.root.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = m.material as THREE.MeshPhysicalNodeMaterial;
        if (['eyes', 'eyeShell', 'tearLine'].includes(mat.userData.makeupSurface))
          materials.push({
            name: m.name,
            type: mat.type,
            surface: mat.userData.makeupSurface,
            emissive: mat.emissive?.getHexString(),
            hasEmissiveNode: !!mat.emissiveNode,
            roughness: mat.roughness,
            ior: mat.ior,
            clearcoat: mat.clearcoat,
            receiveShadow: m.receiveShadow,
          });
      }
    });
    const presets = params.has('all')
      ? LIGHTING_PRESETS
      : LIGHTING_PRESETS.filter(p => ['softbox', 'ringlight', 'evening', 'office'].includes(p.id));
    for (const preset of presets) {
      studio.setOptions({ ...options, lighting: preset.id });
      await shot(preset.id);
    }
    // Close view, off/on, and complete extinction. Both IBL and direct illumination must be extinguished.
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.46).add(runtime.controls.target);
    runtime.camera.position.y += 3;
    runtime.controls.target.y += 3;
    runtime.controls.update();
    for (const lighting of ['ringlight', 'evening', 'office'] as const)
      for (const eyeShading of [false, true]) {
        studio.setOptions({ ...options, lighting, eyeShading });
        await shot(`${lighting}-eyes-${eyeShading ? 'on' : 'off'}`);
      }
    runtime.scene.environmentIntensity = 0;
    runtime.keyLight.intensity = 0;
    const dark = await shot('zero-light');
    // Key-only light, then an invisible-to-camera opaque screen between key and eyes.
    // Exercises the real loaded meshes: eye surfaces must receive the same cast shadow as skin.
    studio.setOptions({ ...options, lighting: 'ringlight', ambientOcclusion: false });
    runtime.scene.environmentIntensity = 0;
    runtime.keyLight.shadow.intensity = 1;
    const eyePoints: THREE.Vector3[] = [];
    runtime.surface.root.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).userData.makeupSurface !== 'eyes') return;
      const uv = mesh.geometry.getAttribute('uv'),
        pos = mesh.geometry.getAttribute('position');
      let nearest = 0,
        d = Infinity;
      for (let i = 0; i < uv.count; i++) {
        const next = (uv.getX(i) - 0.57) ** 2 + (uv.getY(i) - 0.5) ** 2;
        if (next < d) {
          nearest = i;
          d = next;
        }
      }
      eyePoints.push(new THREE.Vector3().fromBufferAttribute(pos, nearest).applyMatrix4(mesh.matrixWorld));
    });
    const sampleEyes = () => {
      const c = document.createElement('canvas'),
        img = shots.at(-1)!.image;
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return eyePoints.map(p => {
        const projected = p.clone().project(runtime.camera),
          x = Math.round((projected.x + 1) * 0.5 * c.width),
          y = Math.round((1 - projected.y) * 0.5 * c.height);
        const data = ctx.getImageData(x - 2, y - 2, 5, 5).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
        return sum / (25 * 3 * 255);
      });
    };
    await shot('shadow-open');
    const unblocked = sampleEyes();
    const screenMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      screen = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 0.5), screenMaterial);
    screen.position.z = 22;
    screen.castShadow = true;
    runtime.scene.add(screen);
    await shot('shadow-blocked');
    const blocked = sampleEyes();
    runtime.scene.remove(screen);
    screen.geometry.dispose();
    screenMaterial.dispose();
    const shadow = {
      unblocked,
      blocked,
      passed: unblocked.length === 2 && unblocked.every((v, i) => v > 0.02 && blocked[i]! < v * 0.1),
    };
    if (params.has('hair')) {
      studio.view('front');
      for (const hairStyle of ['bob', 'none', 'bob'] as const) {
        studio.setOptions({ ...options, lighting: 'evening', hairStyle });
        await runtime.surface.setHair(hairStyle);
        await shot(`hair-${hairStyle}-${shots.length}`);
        if (studio.diagnostics().hairError) throw new Error(studio.diagnostics().hairError!);
      }
      studio.view('right');
      await shot('hair-three-quarter');
    }
    const unchangedLook = before === JSON.stringify(studio.exportLook());
    const report = {
      passed: optics.passed && shadow.passed && dark.maximum! <= 1 / 255 && errors.length === 0 && unchangedLook,
      checkedAt: new Date().toISOString(),
      model: EYE_SHADING.model,
      backend: studio.diagnostics().backend,
      browser: navigator.userAgent,
      adapter: studio.diagnostics().adapter,
      optics,
      shadow,
      materials,
      zeroLight: dark,
      unchangedLook,
      errors,
      shots: shots.map(({ label, stats }) => ({ label, stats })),
    };
    const sheet = document.createElement('canvas');
    sheet.width = 1200;
    sheet.height = Math.ceil(shots.length / 3) * 420;
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#e7e7e3';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    shots.forEach((s, i) => {
      const x = (i % 3) * 400,
        y = Math.floor(i / 3) * 420;
      ctx.drawImage(s.image, x, y + 20, 400, 400);
      ctx.fillStyle = '#292b26';
      ctx.font = '15px system-ui';
      ctx.fillText(s.label, x + 8, y + 17);
    });
    await post('sheet.png', await new Promise<Blob>(resolve => sheet.toBlob(b => resolve(b!), 'image/png')));
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
