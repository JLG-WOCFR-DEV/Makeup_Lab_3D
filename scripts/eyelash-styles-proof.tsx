import * as THREE from 'three/webgpu';
import { createRoot } from 'react-dom/client';
import { RenderDials } from '../apps/web-studio/src/RenderDials';
import { EYELASH_STYLES, DEFAULT_EYELASHES } from '../apps/web-studio/src/eyelash-styles';
import { preferredEyelashes } from '../apps/web-studio/src/render-preferences';
import '../apps/web-studio/src/style.css';
import { EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { CATALOG, createStudyLook, kitFrom, setLookFlow } from '../packages/domain/src';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run() {
  const params = new URLSearchParams(location.search),
    tag = params.get('tag') ?? 'gpu';
  let options: StudioOptions = {
    tool: 'deposit',
    productId: 'mascara-brun',
    brush: 'spoolie',
    radius: 0.025,
    pressure: 0.8,
    flow: 1,
    brushLoad: 0.7,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'none',
    skinShading: true,
    eyeShading: true,
    eyeColor: 'green',
    eyelashes: params.has('ui') ? preferredEyelashes() : { ...DEFAULT_EYELASHES },
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, () => {});
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    surface: AvatarSurface;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; minDistance: number; update(): void };
  };
  const errors: string[] = [],
    shots: string[] = [],
    captures = new Map<string, HTMLImageElement>();
  const post = async (name: string, body: Blob | string) => {
    const result = await fetch(`http://127.0.0.1:5213/save?name=${tag}-${name}`, { method: 'POST', body });
    if (!result.ok) throw new Error('Capture indisponible');
  };
  const shot = async (label: string) => {
    document.querySelector('#report')!.textContent = label;
    studio.screenshot();
    await wait(120);
    studio.screenshot();
    await wait(100);
    const img = new Image();
    img.src = studio.screenshot();
    await img.decode();
    captures.set(label, img);
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(img, caption);
    document.querySelector('#shots')!.append(figure);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    await post(label + '.png', await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png')));
    shots.push(label);
  };
  try {
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    await studio.load(setLookFlow(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])), false));
    studio.setOptions(options);
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    runtime.surface.root.updateMatrixWorld(true);
    const lashes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>[] = [];
    runtime.surface.root.traverse(o => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).userData.makeupSurface === 'eyelashes')
        lashes.push(o as (typeof lashes)[number]);
    });
    const box = new THREE.Box3(),
      point = new THREE.Vector3();
    for (const mesh of lashes) {
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
        if (point.x > 0) box.expandByPoint(point);
      }
    }
    const centre = box.getCenter(new THREE.Vector3()),
      size = box.getSize(new THREE.Vector3());
    runtime.controls.minDistance = 0.1;
    runtime.controls.target.copy(centre);
    runtime.camera.position.copy(centre).add(new THREE.Vector3(size.x * 0.1, size.y * 0.18, size.x * 2.4));
    runtime.controls.update();
    await shot('fibres');
    const styleTimes: Record<string, number> = {};
    for (const style of EYELASH_STYLES) {
      options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: style.id } };
      const start = performance.now();
      studio.setOptions(options);
      styleTimes[style.id] = performance.now() - start;
      await shot(style.id);
    }
    const comparison = document.createElement('canvas');
    comparison.width = 1260;
    comparison.height = 660;
    const ctx = comparison.getContext('2d')!;
    ctx.fillStyle = '#f5f3ef';
    ctx.fillRect(0, 0, comparison.width, comparison.height);
    ctx.font = '18px system-ui';
    ctx.fillStyle = '#282722';
    for (const [i, style] of EYELASH_STYLES.entries()) {
      const x = (i % 3) * 420,
        y = Math.floor(i / 3) * 330;
      ctx.fillText(style.label, x + 14, y + 24);
      ctx.drawImage(captures.get(style.id)!, x, y + 30, 420, 300);
    }
    await post('styles.png', await new Promise<Blob>(resolve => comparison.toBlob(b => resolve(b!), 'image/png')));
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'wispy' } };
    studio.setOptions(options);
    if (params.has('ui')) {
      options.eyelashes = preferredEyelashes();
      studio.setOptions(options);
      const root = createRoot(document.querySelector('#panel')!);
      const draw = () =>
        root.render(
          <RenderDials
            ready
            options={options}
            snapshot={studio.diagnostics()}
            captureLightingPreviews={async () => {
              throw new Error('Hors preuve');
            }}
            patchOptions={patch => {
              options = { ...options, ...patch };
              studio.setOptions(options);
              draw();
              document.querySelector('#report')!.textContent = JSON.stringify({
                settings: options.eyelashes,
                geometry: lashes[0]!.geometry.userData.eyelashes,
                strokes: studio.exportLook().strokes.length,
              });
            }}
          />,
        );
      draw();
      document.querySelector('#report')!.textContent = 'Interface prête';
      await new Promise(() => {});
    }
    // Gros plan oblique : le diamètre et les pointes ne dépendent pas de l’angle d’une carte.
    runtime.camera.position.copy(centre).add(new THREE.Vector3(size.x * 0.8, size.y * 0.35, size.x * 2.25));
    runtime.controls.update();
    await shot('fibres-oblique');
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const rect = canvas.getBoundingClientRect();
    let painted = false;
    for (const mesh of lashes) {
      const p = mesh.geometry.getAttribute('position');
      for (
        let i = 7 * EYELASH_FIBRES.sides;
        i < p.count && !painted;
        i += (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides
      ) {
        const world = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
        if (world.x < 0) continue;
        world.project(runtime.camera);
        const x = rect.left + ((world.x + 1) * rect.width) / 2,
          y = rect.top + ((1 - world.y) * rect.height) / 2;
        const event = (type: string, offset = 0) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 9,
              pointerType: 'mouse',
              button: 0,
              buttons: type === 'pointerup' ? 0 : 1,
              clientX: x + offset,
              clientY: y - offset,
              bubbles: true,
            }),
          );
        event('pointermove');
        if (!studio.diagnostics().hover?.allowed) continue;
        event('pointerdown');
        await wait(24);
        event('pointermove', 2);
        event('pointerup', 2);
        painted = studio.exportLook().strokes.length > 0;
      }
    }
    await wait(100);
    await shot('mascara');
    const a = await studio.captureProject(),
      geometry = () => Float32Array.from(lashes[0]!.geometry.getAttribute('position').array);
    const equal = (x: Float32Array, y: Float32Array) => {
      const a = new Uint32Array(x.buffer, x.byteOffset, x.length),
        b = new Uint32Array(y.buffer, y.byteOffset, y.length);
      return a.length === b.length && a.every((v, i) => v === b[i]);
    };
    const groomed = geometry();
    const styleStart = performance.now();
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'volume', density: 1.3 } };
    studio.setOptions(options);
    const changed = await studio.captureProject();
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'wispy' } };
    studio.setOptions(options);
    const styleReturn = equal(groomed, geometry()),
      fieldsPreserved =
        equal(a.checkpoint.scalar, changed.checkpoint.scalar) &&
        equal(a.checkpoint.material, changed.checkpoint.material);
    const groomedStyleMs = (performance.now() - styleStart) / 2;
    await studio.undo();
    await studio.redo();
    const b = await studio.captureProject();
    const history =
      equal(a.checkpoint.scalar, b.checkpoint.scalar) &&
      equal(a.checkpoint.material, b.checkpoint.material) &&
      equal(groomed, geometry());
    await studio.loadProject(await decodeProject(await encodeProject(a)));
    const c = await studio.captureProject();
    const project =
      equal(a.checkpoint.scalar, c.checkpoint.scalar) &&
      equal(a.checkpoint.material, c.checkpoint.material) &&
      equal(groomed, geometry());
    const profile = neutralFaceProfile();
    profile.parameters.eyeSize = 0.2;
    studio.setFaceProfile(profile);
    const shaped = geometry();
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'volume' } };
    studio.setOptions(options);
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'wispy' } };
    studio.setOptions(options);
    const shapedStyleReturn = equal(shaped, geometry());
    studio.setFaceProfile(neutralFaceProfile());
    const morphReturn = equal(groomed, geometry());
    // Portrait : vérifier que les nouveaux brins restent lisibles hors du zoom macro.
    studio.view('front');
    await shot('portrait');
    const report = {
      styleTimes,
      groomedStyleMs,
      styleReturn,
      shapedStyleReturn,
      fieldsPreserved,
      model: lashes[0]!.geometry.userData.eyelashes,
      backend: studio.diagnostics().paintingBackend,
      errors,
      shots,
      painted,
      deposit: a.checkpoint.material.some(v => v > 0),
      history,
      project,
      morphReturn,
      passed:
        styleReturn &&
        shapedStyleReturn &&
        fieldsPreserved &&
        painted &&
        history &&
        project &&
        morphReturn &&
        !errors.length,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
