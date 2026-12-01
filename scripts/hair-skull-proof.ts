import { morphPerformance } from './morph-performance';
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';
import { HAIR_STYLES } from '../apps/web-studio/src/avatar-hair';
import { hairCoverageAt } from '../apps/web-studio/src/avatar-hair';

const params = new URLSearchParams(location.search),
  win = window as any;
const host = document.querySelector<HTMLDivElement>('#stage')!;
const pause = (ms = 16) => new Promise(r => setTimeout(r, ms));
const check = (ok: unknown, message: string) => {
  if (!ok) throw Error(message);
};
const status = (message: string) => {
  document.querySelector('#status')!.textContent = message;
  console.log(message);
};
const options: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'long-straight',
  hairMotion: false,
  faceMotion: false,
  hairShading: 'hair-shading-v12',
  hairTint: 'brown',
  hairDensity: 1.35,
  hairRoughness: 0.36,
  hairFibreMode: 'full',
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, { ...options }, () => {}),
  s = studio as any;
win.__captures = [];
const errors: string[] = [],
  checks: any[] = [],
  timings: any[] = [];
const originalError = console.error;
console.error = (...args) => {
  errors.push(args.map(String).join(' '));
  originalError(...args);
};
const hash = (array: ArrayBufferView) => sha256(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
const signature = async () => {
  const p = await studio.captureProject();
  return JSON.stringify({
    look: p.look,
    scalar: await hash(p.checkpoint.scalar),
    material: await hash(p.checkpoint.material),
  });
};
const geometry = async () => {
  const hair = s.surface.visibleHair;
  return JSON.stringify(
    await Promise.all(
      [...hair.cards, ...hair.fibreMeshes].map(async (mesh: THREE.Mesh) => ({
        p: await hash(mesh.geometry.getAttribute('position').array),
        n: await hash(mesh.geometry.getAttribute('normal').array),
        t: await hash(mesh.geometry.getAttribute('tangent').array),
        uv: await hash(mesh.geometry.getAttribute('uv').array),
        morph: await Promise.all((mesh.geometry.morphAttributes.position ?? []).map(a => hash(a.array))),
      })),
    ),
  );
};
const fence = async () => {
  if (s.renderer.backend.device) await s.renderer.backend.device.queue.onSubmittedWorkDone();
  else {
    const gl = s.renderer.backend.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
};
const render = async () => {
  s.renderHairShadow();
  s.lighting.render();
  await fence();
};
async function settle() {
  for (let i = 0; studio.diagnostics().hairLoading && i < 400; i++) await pause(50);
  await s.surface.scalpPending;
  await s.surface.hairVolumePending;
  check(!studio.diagnostics().hairError, studio.diagnostics().hairError ?? 'Coiffure');
  check((s.surface.visibleHair?.style ?? 'none') === options.hairStyle, 'Mauvaise coupe');
  check(!s.surface.lastScalp?.error && !s.surface.lastHairVolume?.error, 'Mesure des ombres refusée');
  for (let i = 0; i < 4; i++) {
    await render();
    await pause();
  }
  check(!studio.diagnostics().error && !errors.length, studio.diagnostics().error ?? errors.join('\n'));
}
async function capture(name: string) {
  await settle();
  // WebGL peut effacer son drawing buffer après une frame : rendu et lecture dans la même tâche.
  const data = studio.screenshot(),
    img = new Image();
  img.src = data;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, 96, 80);
  const pixels = ctx.getImageData(0, 0, 96, 80).data;
  let foreground = 0;
  for (let i = 4; i < pixels.length; i += 4)
    if (
      Math.abs(pixels[i]! - pixels[0]!) +
        Math.abs(pixels[i + 1]! - pixels[1]!) +
        Math.abs(pixels[i + 2]! - pixels[2]!) >
      30
    )
      foreground++;
  check(foreground > 500, 'Capture vide : ' + name);
  win.__captures.push({ name: name + '.png', data });
  return data;
}
async function sheet(name: string, frames: { label: string; data: string }[]) {
  const canvas = document.createElement('canvas');
  canvas.width = frames.length * 420;
  canvas.height = 390;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e7e7e3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < frames.length; i++) {
    const img = new Image();
    img.src = frames[i]!.data;
    await img.decode();
    ctx.drawImage(img, i * 420, 40, 420, 350);
    ctx.fillStyle = '#272923';
    ctx.font = '16px system-ui';
    ctx.fillText(frames[i]!.label, i * 420 + 10, 26);
  }
  win.__captures.push({ name: name + '.png', data: canvas.toDataURL('image/png') });
}
async function select(style: StudioOptions['hairStyle']) {
  options.hairStyle = style;
  studio.setOptions({ ...options });
  await s.surface.setHair(style);
  await settle();
}
const profile = (value: number) =>
  withFaceParameter(
    withFaceParameter(
      withFaceParameter(withFaceParameter(neutralFaceProfile(), 'headWidth', value), 'headHeight', value * 0.3),
      'faceWidth',
      value,
    ),
    'templeWidth',
    value,
  );
const view = (kind: string) => {
  s.controls.target.set(0, 9, 2);
  s.camera.position.set(
    ...({ front: [0, 11, 39], three: [-34, 13, 30], profile: [46, 9, 4], back: [28, 12, -34] } as any)[kind],
  );
  s.controls.update();
};
function picking() {
  const hair = s.surface.visibleHair,
    mesh = hair.cards[0] as THREE.Mesh,
    p = mesh.geometry.getAttribute('position');
  let checked = 0;
  for (let i = 0; i < p.count; i += Math.ceil(p.count / 40)) {
    const at = mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),
      direction = new THREE.Vector3(0.2, 0.1, 1).normalize();
    const ray = new THREE.Raycaster(at.clone().addScaledVector(direction, 3), direction.negate()),
      native: THREE.Intersection[] = [],
      fast: THREE.Intersection[] = [];
    THREE.Mesh.prototype.raycast.call(mesh, ray, native);
    mesh.raycast(ray, fast);
    // Tous les vrais hits retenus par le picker doivent exister dans le raycast natif déformé.
    for (const hit of fast)
      check(
        native.some(n => Math.abs(n.distance - hit.distance) < 1e-5),
        'Raycast divergent',
      );
    const opaque = native.filter(n => n.uv && hairCoverageAt(hair.coverageMask, n.uv) > 0.95);
    if (opaque.length) check(fast.length > 0, 'Mèche opaque ignorée après adaptation');
    checked++;
  }
  return checked;
}
try {
  status('Initialisation isolée');
  await studio.init();
  await studio.switchAvatar('metahuman', 'vivian');
  const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  await studio.load(projectFixture(buildMask(canonical, 1024)));
  if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
  s.renderer.setAnimationLoop(null);
  s.renderer.setPixelRatio(1);
  s.resize();
  s.renderer.backend.device?.addEventListener('uncapturederror', (e: any) => errors.push(e.error.message));
  const before = await signature();
  view('three');
  await settle();
  if (params.has('perf')) {
    await morphPerformance(s, options, win);
  } else {
    const styles = params.has('all')
      ? HAIR_STYLES.filter(x => x.id !== 'none').map(x => x.id)
      : ['long-straight', 'bob-curly', 'bun'];
    for (const style of styles) {
      status('Ajustement · ' + style);
      studio.setFaceProfile(neutralFaceProfile());
      await select(style as any);
      const hair = s.surface.visibleHair,
        rest = await geometry(),
        matrix = hair.root.matrix.toArray(),
        frames = [];
      for (const amount of [-1, 0, 1]) {
        const start = performance.now();
        studio.setFaceProfile(profile(amount));
        const elapsed = performance.now() - start;
        await settle();
        timings.push({ style, amount, totalEditMs: elapsed, fit: { ...hair.skullFitStats } });
        check(hair.skullFitStats.following > 0, 'Aucune racine attachée : ' + style);
        if (amount) check((await geometry()) !== rest, 'Déformation locale absente : ' + style);
        if (['long-straight', 'bob-curly', 'bun'].includes(style))
          frames.push({
            label: amount < 0 ? 'Crâne étroit' : amount > 0 ? 'Crâne large' : 'Forme neutre',
            data: await capture(style + '-' + amount),
          });
      }
      const rays = picking();
      studio.setFaceProfile(neutralFaceProfile());
      await settle();
      check((await geometry()) === rest, 'Retour géométrique inexact : ' + style);
      check(JSON.stringify(hair.root.matrix.toArray()) === JSON.stringify(matrix), 'Matrice cumulative');
      checks.push({
        style,
        exactReset: true,
        rays,
        stats: { ...hair.skullFitStats },
        mapsCurrent: hair.scalpRevision === hair.fitRevision && hair.volumeRevision === hair.fitRevision,
      });
      if (frames.length) await sheet(style + '-cranes', frames);
    }
    status('Cache, chargement tardif et changement d’avatar');
    await select('none'); // Aucun fichier d'étude utilisé ; profil défini avant le prochain chargement.
    studio.setFaceProfile(profile(0.7));
    await select('long-straight');
    const late = await geometry();
    await select('bob');
    await select('long-straight');
    check((await geometry()) === late, 'Coupe en cache déformée deux fois');
    studio.undoFace();
    await settle();
    studio.redoFace();
    await settle();
    check((await geometry()) === late, 'Historique de forme divergent');
    await studio.switchAvatar('metahuman', 'asha');
    await settle();
    view('profile');
    await capture('asha-profil');
    view('back');
    await capture('asha-arriere');
    check(!!s.surface.visibleHair.skullFitStats, 'Nouvel avatar sans attache');
    await studio.switchAvatar('metahuman', 'vivian');
    studio.setFaceProfile(neutralFaceProfile());
    await settle();
    view('three');
    const reflections = [];
    for (const tint of ['brown', 'blond'])
      for (const model of ['hair-shading-v11', 'hair-shading-v12']) {
        Object.assign(options, { hairTint: tint, hairShading: model });
        studio.setOptions({ ...options });
        reflections.push({
          label: `${tint === 'brown' ? 'Brun' : 'Blond'} · ${model.endsWith('12') ? 'reflets doux' : 'v11'}`,
          data: await capture(tint + '-' + model),
        });
      }
    await sheet('reflets', reflections);
    if (params.has('timing')) {
      host.style.width = '1920px';
      host.style.height = '1080px';
      s.resize();
      Object.assign(options, { hairTint: 'brown', hairShading: 'hair-shading-v12' });
      studio.setOptions({ ...options });
      await settle();
      const frames = [];
      for (let i = 0; i < 48; i++) {
        s.surface.animateHair(2 + i / 60);
        const start = performance.now();
        await render();
        if (i >= 8) frames.push(performance.now() - start);
        await pause(0);
      }
      frames.sort((a, b) => a - b);
      timings.push({ animated1080p: true, frames: 40, medianMs: (frames[19]! + frames[20]!) / 2, p95Ms: frames[37] });
    }
    check((await signature()) === before, 'Champs de maquillage modifiés');
    win.__result = {
      passed: true,
      checks,
      timings,
      fieldsUnchanged: true,
      lateAndCachedStyle: true,
      undoRedo: true,
      avatarSwitch: true,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      errors,
    };
    status('Contrôles réussis');
  }
} catch (error) {
  win.__result = { passed: false, error: String(error), checks, timings, errors };
  status('Échec : ' + String(error));
} finally {
  studio.dispose();
  console.error = originalError;
  win.__done = true;
}
