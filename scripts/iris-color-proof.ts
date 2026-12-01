import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  EYE_COLOR,
  EYE_COLORS,
  EYE_COLORS_V1,
  EYE_COLORS_V2,
  setEyeColor,
  type EyeColorId,
} from '../apps/web-studio/src/eye-color';
import { lightingPreset } from '../apps/web-studio/src/lighting';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const linear = (byte: number) => {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
/** Comparaison des albédos ; aucune lecture ou écriture des préférences ou de l’étude courante. */
export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, data: string) => void,
) {
  const params = new URLSearchParams(location.search),
    prefix = params.get('tag') ?? 'iris',
    sink = params.get('sink');
  const palette = params.has('palette'),
    audit = params.has('audit');
  const colors = palette ? EYE_COLORS : EYE_COLORS.filter(c => c.id === 'blue');
  const baseline = palette ? EYE_COLORS_V2 : EYE_COLORS_V1;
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
  const errors: string[] = [],
    points: THREE.Vector3[] = [];
  const shots: { label: string; image: HTMLImageElement; irisLuminance: number[] }[] = [];
  const post = async (name: string, body: Blob | string) => {
    if (!sink) return;
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(prefix + '-' + name)}`, {
      method: 'POST',
      body,
    });
    if (!response.ok) throw new Error('Capture non enregistrée');
  };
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
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    // Same 5×5 patch on each iris, projected from UV (0.57, 0.5). Display-linear luminance, not IRE.
    const irisLuminance = points.map(p => {
      const projected = p.clone().project(runtime.camera),
        x = Math.round((projected.x + 1) * 0.5 * image.width),
        y = Math.round((1 - projected.y) * 0.5 * image.height);
      const data = ctx.getImageData(x - 2, y - 2, 5, 5).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4)
        sum += 0.2126 * linear(data[i]!) + 0.7152 * linear(data[i + 1]!) + 0.0722 * linear(data[i + 2]!);
      return sum / 25;
    });
    shots.push({ label, image, irisLuminance });
    capture(label, source);
    await post(label + '.png', await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png')));
    return irisLuminance;
  };
  try {
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    const before = JSON.stringify(studio.exportLook());
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.46).add(runtime.controls.target);
    runtime.camera.position.y += 3;
    runtime.controls.target.y += 3;
    runtime.controls.update();
    runtime.surface.root.updateMatrixWorld(true);
    runtime.surface.root.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).userData.makeupSurface !== 'eyes') return;
      const uv = mesh.geometry.getAttribute('uv'),
        pos = mesh.geometry.getAttribute('position');
      let nearest = 0,
        distance = Infinity;
      for (let i = 0; i < uv.count; i++) {
        const d = (uv.getX(i) - 0.57) ** 2 + (uv.getY(i) - 0.5) ** 2;
        if (d < distance) {
          nearest = i;
          distance = d;
        }
      }
      points.push(new THREE.Vector3().fromBufferAttribute(pos, nearest).applyMatrix4(mesh.matrixWorld));
    });
    const comparisons: {
      lighting: Parameters<typeof lightingPreset>[0];
      color: EyeColorId;
      changed: boolean;
      old: number[];
      current: number[];
      ratio: number[];
    }[] = [];
    for (const lighting of ['evening', 'rembrandt', 'ringlight', 'softbox'] as const) {
      studio.setOptions({ ...options, lighting });
      const start = shots.length;
      for (const color of colors) {
        const label = palette ? `${lighting}-${color.id}` : lighting;
        setEyeColor(color.id, palette ? 'eye-color-v2' : 'eye-color-v1');
        const old = audit ? [] : await shot(`${label}-before`);
        setEyeColor(color.id);
        const current = await shot(`${label}-${audit ? 'audit' : 'after'}`);
        comparisons.push({
          lighting,
          color: color.id,
          changed: color.srgb !== baseline.find(c => c.id === color.id)!.srgb,
          old,
          current,
          ratio: current.map((v, i) => v / (old[i] ?? v)),
        });
      }
      const sheet = document.createElement('canvas'),
        columns = audit ? 3 : 2;
      sheet.width = columns * 600;
      sheet.height = Math.ceil((shots.length - start) / columns) * 270;
      const ctx = sheet.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      shots.slice(start).forEach((s, i) => {
        const x = (i % columns) * 600,
          y = Math.floor(i / columns) * 270;
        ctx.drawImage(s.image, 50, 370, 700, 280, x, y + 30, 600, 240);
        ctx.fillStyle = '#292b26';
        ctx.font = '18px system-ui';
        const color = colors[audit ? i : Math.floor(i / 2)]!;
        ctx.fillText(
          `${color.label} · ${lightingPreset(lighting).label}${audit ? '' : i % 2 ? ' · Après' : ' · Avant'}`,
          x + 12,
          y + 23,
        );
      });
      await post(
        `${lighting}-${audit ? 'audit' : 'comparison'}.png`,
        await new Promise<Blob>(resolve => sheet.toBlob(b => resolve(b!), 'image/png')),
      );
      if (palette && !audit) {
        const rows = colors
          .map((color, row) => ({ color, row }))
          .filter(({ color }) => color.srgb !== baseline.find(c => c.id === color.id)!.srgb);
        if (rows.length) {
          const changed = document.createElement('canvas');
          changed.width = sheet.width;
          changed.height = rows.length * 270;
          rows.forEach(({ row }, i) =>
            changed.getContext('2d')!.drawImage(sheet, 0, row * 270, sheet.width, 270, 0, i * 270, sheet.width, 270),
          );
          await post(
            `${lighting}-adjusted.png`,
            await new Promise<Blob>(resolve => changed.toBlob(b => resolve(b!), 'image/png')),
          );
        }
      }
    }
    runtime.scene.environmentIntensity = 0;
    runtime.keyLight.intensity = 0;
    const dark: { color: EyeColorId; luminance: number[] }[] = [];
    for (const color of colors) {
      setEyeColor(color.id);
      dark.push({ color: color.id, luminance: await shot(`zero-light-${color.id}`) });
    }
    const unchangedLook = before === JSON.stringify(studio.exportLook());
    const passed =
      points.length === 2 &&
      (audit ||
        comparisons.every(c =>
          c.current.every((v, i) => (c.changed ? v < c.old[i]! * 0.9 && v > 0 : Math.abs(v - c.old[i]!) < 0.002)),
        )) &&
      dark.every(c => c.luminance.every(v => v <= 1e-6)) &&
      unchangedLook &&
      errors.length === 0;
    const report = {
      passed,
      audit,
      checkedAt: new Date().toISOString(),
      model: EYE_COLOR.model,
      paletteBefore: baseline,
      paletteAfter: EYE_COLORS,
      backend: studio.diagnostics().backend,
      browser: navigator.userAgent,
      comparisons,
      dark,
      unchangedLook,
      errors,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    setEyeColor('blue');
    studio.dispose();
  }
}
