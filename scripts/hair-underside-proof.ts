/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { float, vec3 } from 'three/tsl';
import type { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { HAIR_STYLES, type HairStyleId } from '../apps/web-studio/src/avatar-hair';
import {
  HAIR_LAYER,
  type HairNodeMaterial,
  type HairShadingModel,
  type HairDeepShadow,
} from '../apps/web-studio/src/hair-shading';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value: unknown, message: string) => {
  if (!value) throw Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    backend = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'webgpu-cpu' : 'webgpu';
  const host = document.querySelector<HTMLDivElement>('#stage')!,
    status = document.querySelector('#status')!;
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: params.has('raking') ? 'raking' : 'softbox',
    hairStyle: 'bob',
    hairMotion: false,
    hairShading: (params.get('model') ?? 'hair-shading-v7') as HairShadingModel,
    hairDensity: 1.35,
    hairRoughness: 0.36,
    hairFibreMode: 'full',
  };
  const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const internal = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
    hairShadow: HairDeepShadow;
    hairClock: { seconds: number };
    resize(): void;
    renderHairShadow(): void;
    lighting: StudioLighting;
  };
  const errors: string[] = [],
    sheets: string[] = [];
  const post = async (name: string, body: Blob | string) => {
    if (!sink) return;
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body,
    });
    assert(response.ok, `Écriture locale refusée : ${name}`);
  };
  const signature = async () => {
    const p = await studio.captureProject();
    return JSON.stringify({
      look: p.look,
      scalar: await sha256(new Uint8Array(p.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(p.checkpoint.material.buffer)),
    });
  };
  let lastFrame = -1;
  const nextFrame = async () => {
    // L'identifiant interne garantit une nouvelle scène, même si les timers sont retardés sous charge.
    const nodes = (internal.renderer as unknown as { _nodes: { nodeFrame: { frameId: number } } })._nodes;
    for (let i = 0; i < 120; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (nodes.nodeFrame.frameId > lastFrame) {
        lastFrame = nodes.nodeFrame.frameId;
        return;
      }
    }
    throw Error('Horloge Three suspendue');
  };
  const image = async () => {
    await nextFrame();
    const img = new Image(),
      url = studio.screenshot();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  };
  const pixels = (img: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height).data;
  };
  const settle = async () => {
    for (let i = 0; studio.diagnostics().hairLoading && i < 120; i++) await wait(100);
    assert(!studio.diagnostics().hairLoading && !studio.diagnostics().hairError, 'Chargement de coiffure en échec.');
    await internal.surface.scalpPending;
    assert(!internal.surface.lastScalp?.error, internal.surface.lastScalp?.error ?? 'Cuir chevelu');
    await image();
    await wait(160);
    await image();
    await wait(160);
    assert(!studio.diagnostics().error && !errors.length, studio.diagnostics().error ?? errors.join('\n'));
  };
  const sheet = async (name: string, images: HTMLImageElement[], labels: string[]) => {
    const cellW = 480,
      cellH = 434,
      canvas = document.createElement('canvas');
    canvas.width = cellW * images.length;
    canvas.height = cellH;
    const ctx = canvas.getContext('2d')!;
    images.forEach((img, i) => {
      ctx.drawImage(img, i * cellW, 34, cellW, 400);
      ctx.fillStyle = '#f6f6f4';
      ctx.fillRect(i * cellW, 0, cellW, 34);
      ctx.fillStyle = '#292b26';
      ctx.font = '18px system-ui';
      ctx.fillText(labels[i]!, i * cellW + 12, 24);
    });
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
    await post(name, blob);
    const out = new Image();
    out.src = canvas.toDataURL();
    out.alt = name;
    document.querySelector('#captures')!.append(out);
    sheets.push(name);
  };
  try {
    status.textContent = 'Initialisation';
    await studio.init();
    assert(!studio.diagnostics().error, studio.diagnostics().error ?? 'Initialisation');
    (internal.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    await studio.switchAvatar('metahuman');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    internal.renderer.setAnimationLoop(null);
    const before = await signature();
    const reports = [];
    const styles = params.has('all')
      ? HAIR_STYLES.filter(s => s.id !== 'none').map(s => s.id)
      : [(params.get('style') ?? 'bob') as HairStyleId];
    for (const style of styles)
      for (const view of params.has('all')
        ? ['underside', 'under-left', 'under-right']
        : [params.get('view') ?? 'underside']) {
        studio.setOptions({ ...options, hairStyle: style });
        internal.renderer.setPixelRatio(1);
        internal.resize();
        internal.controls.target.set(0, 11, 2);
        internal.camera.position.set(0, 3, 20);
        if (view === 'front') {
          internal.controls.target.set(0, 11, 2);
          internal.camera.position.set(0, 11, 25);
        }
        if (view.startsWith('under-'))
          internal.camera.position
            .sub(internal.controls.target)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), view === 'under-left' ? -0.65 : 0.65)
            .add(internal.controls.target);
        internal.controls.update();
        await settle();
        const hair = internal.surface.visibleHair!;
        const variants = params.get('variants')?.split(',') ?? ['v8', 'v9'];
        const results: { variant: string; holes: number; mean: number; maskPixels: number; fibres: number }[] = [];
        const images: HTMLImageElement[] = [];
        for (const variant of variants) {
          status.textContent = `${style} · ${view} · ${variant}`;
          studio.setOptions({
            ...options,
            hairStyle: style,
            hairDensity: variant === 'dense' ? 2 : 1.35,
            hairShading: (variant === 'baseline' || variant === 'dense'
              ? 'hair-shading-v7'
              : `hair-shading-${variant}`) as HairShadingModel,
          });
          internal.surface.animateHair(2);
          await image();
          const beauty = await image();
          images.push(beauty);
          await post(`${view}-${backend}-${style}-${variant}.png`, await (await fetch(beauty.src)).blob());
          const originals: {
            mesh: THREE.Mesh;
            material: THREE.Material | THREE.Material[];
            mask: THREE.MeshBasicNodeMaterial;
          }[] = [];
          hair.root.traverse(o => {
            if (o instanceof THREE.Mesh) {
              const material = o.material as HairNodeMaterial;
              const mask = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true });
              mask.colorNode = vec3(0);
              mask.opacityNode = material.opacityNode;
              originals.push({ mesh: o, material: o.material, mask });
              o.material = mask;
            }
          });
          const layers = internal.camera.layers.mask,
            background = internal.scene.backgroundNode;
          internal.camera.layers.set(HAIR_LAYER);
          internal.scene.backgroundNode = vec3(1);
          internal.hairShadow.bypass = true;
          internal.camera.layers.set(31);
          const white = pixels(await image())[0]!;
          internal.camera.layers.set(HAIR_LAYER);
          const maskImage = await image();
          const actual = pixels(maskImage);
          await post(`${view}-${backend}-${style}-${variant}-mask.png`, await (await fetch(maskImage.src)).blob());
          for (const o of originals) {
            o.mask.opacityNode = float(1);
            o.mask.needsUpdate = true;
          }
          const opaque = pixels(await image());
          for (const o of originals) {
            o.mesh.material = o.material;
            o.mask.dispose();
          }
          internal.camera.layers.mask = layers;
          internal.scene.backgroundNode = background;
          internal.hairShadow.bypass = false;
          const w = beauty.width,
            h = beauty.height,
            core = new Uint8Array(w * h);
          let holes = 0,
            sum = 0,
            count = 0;
          for (let i = 0; i < core.length; i++) core[i] = opaque[i * 4]! < white * 0.15 ? 1 : 0;
          for (let y = 2; y < h - 2; y++)
            for (let x = 2; x < w - 2; x++) {
              const i = y * w + x;
              if (!core[i] || !core[i - 2] || !core[i + 2] || !core[i - w * 2] || !core[i + w * 2]) continue;
              const value = actual[i * 4]! / white;
              if (value > 0.97) holes++;
              sum += value;
              count++;
            }
          results.push({
            variant,
            holes: holes / count,
            mean: sum / count,
            maskPixels: count,
            fibres: hair.fibreCount,
          });
        }
        await sheet(
          `${view}-${backend}-${style}-comparison.png`,
          images,
          variants.map(v => (v === 'v9' ? 'Après' : 'Avant')),
        );
        assert((await signature()) === before, 'Champs ou look modifiés');
        assert(!errors.length, errors.join('\n'));
        const result = {
          style,
          view,
          backend: studio.diagnostics().backend,
          results,
          fieldsUnchanged: true,
          errors,
          checkedAt: new Date().toISOString(),
        };
        await post(`${view}-${backend}-${style}.json`, JSON.stringify(result, null, 2));
        if (params.has('assert') && variants.includes('baseline')) {
          const old = results.find(r => r.variant === 'baseline')!,
            fixed = results.find(r => r.variant === 'v8')!;
          assert(
            !!old && !!fixed && fixed.holes < old.holes && fixed.mean < old.mean * 0.85 && fixed.fibres === old.fibres,
            'La correction doit réduire les trous et le fond transmis de 15 %, sans retirer de fibres',
          );
        }
        if (variants.includes('v9')) {
          const a = results.find(r => r.variant === 'v8')!,
            b = results.find(r => r.variant === 'v9')!;
          assert(
            b.maskPixels > 0 &&
              Number.isFinite(b.mean) &&
              b.mean <= a.mean &&
              b.holes <= a.holes &&
              a.fibres === b.fibres,
            'Régression couverture ou fibres',
          );
        }
        reports.push(result);
      }
    await post(`all-${backend}.json`, JSON.stringify(reports, null, 2));
    return reports;
  } finally {
    studio.dispose();
  }
}
