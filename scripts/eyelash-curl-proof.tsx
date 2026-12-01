import * as THREE from 'three/webgpu';
import { createRoot } from 'react-dom/client';
import { RenderDials } from '../apps/web-studio/src/RenderDials';
import { DEFAULT_EYELASHES, eyelashSettings, type EyelashSettings } from '../apps/web-studio/src/eyelash-styles';
import { preferredEyelashes } from '../apps/web-studio/src/render-preferences';
import '../apps/web-studio/src/style.css';
import {
  EYELASH_FIBRES,
  EYELASH_FIBRES_V3,
  buildEyelashFibres,
  eyelashSource,
} from '../apps/web-studio/src/eyelash-fibres';
import { CATALOG, createStudyLook, kitFrom, setLookFlow } from '../packages/domain/src';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run() {
  const params = new URLSearchParams(location.search),
    tag = params.get('tag') ?? 'gpu';
  const intensityProof = params.has('intensity'),
    colorProof = params.has('colors') || intensityProof,
    rowStyles = params.has('rowstyles'),
    split = params.has('rows') || rowStyles || colorProof;
  const colorBase: EyelashSettings = { upper: { style: 'volume' }, lower: { style: 'full' } };
  const independent: EyelashSettings = colorProof
    ? {
        upper: { style: 'volume', color: '#274fa4', colorIntensity: intensityProof ? 0.35 : 1 },
        lower: { style: 'full', color: '#a2633c', colorIntensity: intensityProof ? 0.75 : 1 },
      }
    : rowStyles
      ? {
          upper: { style: 'cat-eye', length: 1.1, thickness: 1.15, density: 1.1, curl: 1.2 },
          lower: { style: 'wispy', length: 0.85, thickness: 0.8, density: 0.9, curl: 0.7 },
        }
      : {
          style: 'wispy',
          upper: { length: 1.25, thickness: 1.3, density: 1.3, curl: 1.5 },
          lower: { length: 0.65, thickness: 0.7, density: 0.6, curl: 0.35 },
        };
  const studyLashes: EyelashSettings = split ? independent : { ...DEFAULT_EYELASHES, style: 'wispy', curl: 1.5 };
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
    controls: { target: THREE.Vector3; minDistance: number; enableDamping: boolean; update(): void };
  };
  const errors: string[] = [],
    shots: string[] = [],
    captures = new Map<string, HTMLImageElement>();
  const phase = (name: string) => {
    document.querySelector('#report')!.textContent = name;
  };
  const post = async (name: string, body: Blob | string) => {
    const result = await fetch(`http://127.0.0.1:5213/save?name=${tag}-${name}`, { method: 'POST', body });
    if (!result.ok) throw new Error('Capture indisponible');
  };
  const settle = async () => {
    await wait(100);
    studio.screenshot();
    await wait(100);
    const start = performance.now();
    while (studio.diagnostics().gpuInspectionPending || runtime.surface.fiberContactsPending) {
      if (performance.now() - start > 15000) throw new Error('Matière ou contacts non stabilisés.');
      await wait(50);
    }
  };
  const shot = async (label: string) => {
    await settle();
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
    if (colorProof) runtime.controls.enableDamping = false;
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
    runtime.camera.position.copy(centre).add(new THREE.Vector3(size.x * 0.7, size.y * 0.4, size.x * 1.7));
    runtime.controls.update();
    if (colorProof) {
      options = { ...options, eyelashes: colorBase };
      studio.setOptions(options);
    }
    const colorGeometry = lashes.map(mesh => mesh.geometry);
    let colorGeometryPreserved = true,
      nativeReturn = true;
    if (!split) {
      const fixed = lashes.map(mesh => mesh.geometry);
      lashes.forEach(mesh => {
        mesh.geometry = buildEyelashFibres(eyelashSource(mesh)!, EYELASH_FIBRES_V3);
      });
      await shot('avant-zigzag');
      lashes.forEach((mesh, i) => {
        mesh.geometry.dispose();
        mesh.geometry = fixed[i]!;
      });
    }
    const styleTimes: Record<string, number> = {};
    const intensityCase = (amount: number): EyelashSettings => ({
      upper: { ...independent.upper, colorIntensity: amount },
      lower: { ...independent.lower, colorIntensity: amount },
    });
    const cases: [string, EyelashSettings][] = intensityProof
      ? [
          ['natif', colorBase],
          ['intensite-0', intensityCase(0)],
          ['intensite-50', intensityCase(0.5)],
          ['intensite-100', intensityCase(1)],
          ['independantes', independent],
          ['retour-natif', intensityCase(0)],
        ]
      : colorProof
        ? [
            ['natif', colorBase],
            ['haut-bleu', { ...colorBase, upper: { ...colorBase.upper, color: '#274fa4' } }],
            ['bas-roux', { ...colorBase, lower: { ...colorBase.lower, color: '#a2633c' } }],
            ['bicolore', independent],
            ['retour-natif', colorBase],
          ]
        : rowStyles
          ? [
              ['naturels', DEFAULT_EYELASHES],
              ['faux-haut', { upper: { style: 'volume' }, lower: { style: 'natural' } }],
              ['faux-bas', { upper: { style: 'natural' }, lower: { style: 'wispy' } }],
              ['mixtes', independent],
            ]
          : split
            ? [
                ['neutre', DEFAULT_EYELASHES],
                ['haut', { style: 'natural', upper: independent.upper }],
                ['bas', { style: 'natural', lower: independent.lower }],
                ['independants', independent],
              ]
            : [0, 1, 2].map(curl => ['courbure-' + curl * 100, { ...DEFAULT_EYELASHES, curl }]);
    for (const [name, eyelashes] of cases) {
      options = { ...options, eyelashes };
      const start = performance.now();
      studio.setOptions(options);
      styleTimes[name] = performance.now() - start;
      await shot(name);
      if (colorProof) colorGeometryPreserved &&= lashes.every((mesh, i) => mesh.geometry === colorGeometry[i]);
    }
    if (colorProof) nativeReturn = captures.get('natif')!.src === captures.get('retour-natif')!.src;
    if (intensityProof) nativeReturn &&= captures.get('natif')!.src === captures.get('intensite-0')!.src;
    const combine = async (name: string, entries: [string, string][]) => {
      const canvas = document.createElement('canvas');
      canvas.width = entries.length * 600;
      canvas.height = 468;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#f5f3ef';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '18px system-ui';
      ctx.fillStyle = '#282722';
      entries.forEach(([key, label], i) => {
        ctx.fillText(label, i * 600 + 14, 25);
        ctx.drawImage(captures.get(key)!, i * 600, 38, 600, 430);
      });
      await post(name + '.png', await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png')));
    };
    if (intensityProof)
      await combine('intensites', [
        ['intensite-0', 'Intensité · 0 %'],
        ['intensite-50', 'Intensité · 50 %'],
        ['intensite-100', 'Intensité · 100 %'],
      ]);
    else if (colorProof)
      await combine('couleurs-separees', [
        ['natif', 'Couleur native'],
        ['haut-bleu', 'Bleu en haut · bas natif'],
        ['bas-roux', 'Haut natif · roux en bas'],
        ['bicolore', 'Bleu en haut · roux en bas'],
      ]);
    else if (rowStyles)
      await combine('styles-separes', [
        ['naturels', 'Naturels en haut et en bas'],
        ['faux-haut', 'Faux cils en haut · naturels en bas'],
        ['faux-bas', 'Naturels en haut · faux cils en bas'],
      ]);
    else if (split)
      await combine('reglages-separes', [
        ['neutre', 'Proportions initiales'],
        ['haut', 'Haut renforcé · bas inchangé'],
        ['bas', 'Bas discret · haut inchangé'],
      ]);
    else {
      await combine('courbures', [
        ['courbure-0', 'Droits · 0 %'],
        ['courbure-100', 'Courbure du style · 100 %'],
        ['courbure-200', 'Recourbés · 200 %'],
      ]);
      await combine('correction', [
        ['avant-zigzag', 'Avant · guides cassés'],
        ['courbure-100', 'Après · trajectoires continues'],
      ]);
    }
    options = { ...options, eyelashes: studyLashes };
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
                settings: eyelashSettings(options.eyelashes),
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
    phase('Capture du projet après mascara');
    const a = await studio.captureProject(),
      geometry = () => Float32Array.from(lashes[0]!.geometry.getAttribute('position').array);
    const equal = (x: Float32Array, y: Float32Array) => {
      const a = new Uint32Array(x.buffer, x.byteOffset, x.length),
        b = new Uint32Array(y.buffer, y.byteOffset, y.length);
      return a.length === b.length && a.every((v, i) => v === b[i]);
    };
    const groomed = geometry();
    const styleStart = performance.now();
    phase('Changement de style avec mascara');
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'volume', density: 1.3 } };
    studio.setOptions(options);
    await settle();
    const changed = await studio.captureProject();
    options = { ...options, eyelashes: studyLashes };
    studio.setOptions(options);
    await settle();
    const styleReturn = equal(groomed, geometry()),
      fieldsPreserved =
        equal(a.checkpoint.scalar, changed.checkpoint.scalar) &&
        equal(a.checkpoint.material, changed.checkpoint.material);
    const groomedStyleMs = (performance.now() - styleStart) / 2;
    phase('Annuler et rétablir');
    await studio.undo();
    await settle();
    await studio.redo();
    await settle();
    const b = await studio.captureProject();
    const history =
      equal(a.checkpoint.scalar, b.checkpoint.scalar) &&
      equal(a.checkpoint.material, b.checkpoint.material) &&
      equal(groomed, geometry());
    phase('Restauration du projet');
    await studio.loadProject(await decodeProject(await encodeProject(a)));
    await settle();
    const c = await studio.captureProject();
    const project =
      equal(a.checkpoint.scalar, c.checkpoint.scalar) &&
      equal(a.checkpoint.material, c.checkpoint.material) &&
      equal(groomed, geometry());
    phase('Morphologie et styles');
    const profile = neutralFaceProfile();
    profile.parameters.eyeSize = 0.2;
    studio.setFaceProfile(profile);
    await settle();
    const shaped = geometry();
    options = { ...options, eyelashes: { ...DEFAULT_EYELASHES, style: 'volume' } };
    studio.setOptions(options);
    await settle();
    options = { ...options, eyelashes: studyLashes };
    studio.setOptions(options);
    await settle();
    const shapedStyleReturn = equal(shaped, geometry());
    studio.setFaceProfile(neutralFaceProfile());
    await settle();
    const morphReturn = equal(groomed, geometry());
    // Portrait : vérifier que les nouveaux brins restent lisibles hors du zoom macro.
    studio.view('front');
    await shot('portrait');
    const report = {
      colorGeometryPreserved,
      nativeReturn,
      styleTimes,
      groomedStyleMs,
      styleReturn,
      shapedStyleReturn,
      fieldsPreserved,
      model: lashes[0]!.geometry.userData.eyelashes,
      backend: studio.diagnostics().paintingBackend,
      renderer: studio.diagnostics().backend,
      contactErrors: runtime.surface.fiberContactErrors,
      errors,
      shots,
      painted,
      deposit: a.checkpoint.material.some(v => v > 0),
      history,
      project,
      morphReturn,
      passed:
        colorGeometryPreserved &&
        nativeReturn &&
        styleReturn &&
        shapedStyleReturn &&
        fieldsPreserved &&
        painted &&
        history &&
        project &&
        morphReturn &&
        !errors.length &&
        !runtime.surface.fiberContactErrors.length,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
