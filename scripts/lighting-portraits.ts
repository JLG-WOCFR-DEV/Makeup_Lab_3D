import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { LIGHTING_PRESETS } from '../apps/web-studio/src/lighting';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Portraits de référence du guide, rendus hors de l'étude et des préférences utilisateur. */
export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  show: (label: string, data: string) => void,
) {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink');
  if (!sink || !/^\d{4,5}$/.test(sink)) throw new Error('Port de réception local requis (?sink=…).');
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    metahumanFace: 'makeup-neutral',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    browTint: 'brown',
    eyeColor: 'blue',
    eyeShading: true,
    skinDetails: true,
    skinShading: true,
    toneMapping: 'neutral',
    ambientOcclusion: true,
    exposureEV: 0,
  };
  const studio = new Studio(host, atlas, options, () => {});
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const post = async (name: string, body: Blob | string) => {
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body,
    });
    if (!response.ok) throw new Error(`Échec de sauvegarde : ${name}`);
  };
  const rows: { id: string; label: string; kelvin: number; exposureEV: number; bytes: number; pixelHash: string }[] =
    [];
  try {
    status.textContent = 'Préparation du visage de référence…';
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    const look = JSON.stringify(studio.exportLook());
    runtime.renderer.setPixelRatio(1);
    runtime.renderer.setSize(512, 640);
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.78).add(runtime.controls.target);
    runtime.camera.position.y -= 1.5;
    runtime.controls.target.y -= 1.5;
    runtime.controls.update();
    await wait(1000);
    const presets = params.has('first') ? LIGHTING_PRESETS.slice(0, 1) : LIGHTING_PRESETS;
    for (const preset of presets) {
      status.textContent = `Portrait ${rows.length + 1}/${presets.length} : ${preset.label}`;
      studio.setOptions({ ...options, lighting: preset.id, kelvin: preset.kelvin });
      // Première image : compilation/PMREM ; les suivantes montrent le nouvel environnement.
      studio.screenshot();
      await wait(450);
      studio.screenshot();
      await wait(250);
      const image = new Image();
      image.src = studio.screenshot();
      await image.decode();
      if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 640;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const hash = await crypto.subtle.digest('SHA-256', pixels);
      const pixelHash = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          value => (value ? resolve(value) : reject(new Error('Encodage WebP impossible'))),
          'image/webp',
          0.92,
        ),
      );
      if (blob.type !== 'image/webp') throw new Error('WebP non disponible');
      await post(`${preset.id}.webp`, blob);
      show(preset.label, URL.createObjectURL(blob));
      rows.push({
        id: preset.id,
        label: preset.label,
        kelvin: preset.kelvin,
        exposureEV: preset.exposureEV,
        bytes: blob.size,
        pixelHash,
      });
    }
    const report = {
      model: 'lighting-guide-portraits-v1',
      width: 512,
      height: 640,
      backend: studio.diagnostics().backend,
      options,
      camera: {
        position: runtime.camera.position.toArray(),
        target: runtime.controls.target.toArray(),
        fov: runtime.camera.fov,
      },
      passed:
        rows.length === presets.length &&
        new Set(rows.map(row => row.pixelHash)).size === presets.length &&
        JSON.stringify(studio.exportLook()) === look,
      unchangedLook: JSON.stringify(studio.exportLook()) === look,
      rows,
    };
    await post('manifest.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
