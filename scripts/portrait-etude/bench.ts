import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../../apps/web-studio/src/studio';
import type { AvatarSurface } from '../../apps/web-studio/src/avatar-surface';
import { FACE_MOTION_CHANNELS } from '../../apps/web-studio/src/face-motion';
import { FACE_INSPIRATIONS_V2 } from '../../packages/domain/src/face-inspirations';
import { completeFaceProfile, neutralFaceProfile } from '../../packages/domain/src/face-profile';

/** Banc d'étude isolé : même pose et même cadrage que la photo. Aucune lecture ni écriture IndexedDB. */
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const CROP = [1150, 800], SIZE = 1900;
// onload et non decode() : decode() ne se termine pas quand le panneau du navigateur est masqué.
const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });

function rotation([x, y, z]: number[]) {
  const e = new THREE.Euler(x, y, z, 'ZYX');
  return new THREE.Matrix4().makeRotationFromEuler(e);
}

export { studyLook } from './study-look';
import { studyLook } from './study-look';

export async function bench() {
  const params = new URLSearchParams(location.search), sink = params.get('sink') ?? '5222', tag = params.get('tag') ?? 'etude';
  const variants = (params.get('faces') ?? 'etude').split(',');
  const fit = await (await fetch('../../output/etude/fit.json', { cache: 'no-store' })).json() as { pose: number[]; centre: number[] };
  const options: StudioOptions = { tool: 'orbit', productId: 'blush-rose', radius: .03, pressure: .6, before: false, view: 'material', lighting: (params.get('light') ?? 'softbox') as StudioOptions['lighting'],
    hairStyle: (params.get('hair') ?? 'none') as StudioOptions['hairStyle'], hairTint: (params.get('tint') ?? 'beige-blond') as StudioOptions['hairTint'], hairMotion: false,
    hairShading: 'hair-shading-v10', hairFibres: 1, hairFibreMode: 'full', brows: (params.get('brows') ?? 'fine') as StudioOptions['brows'], browTint: (params.get('browTint') ?? 'chestnut') as StudioOptions['browTint'], eyeColor: (params.get('eyes') ?? 'blue') as StudioOptions['eyeColor'], metahumanFace: variants[0] as StudioOptions['metahumanFace'] };
  const studio = new Studio(document.querySelector<HTMLDivElement>('#stage')!, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const runtime = studio as unknown as { renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; maxDistance: number; minDistance: number; enabled: boolean; update(): void }; surface: AvatarSurface; dirty: boolean };
  (window as unknown as { benchStudio: Studio }).benchStudio = studio;
  const reference = await load('../../output/etude/ref-900.png');
  const shots: HTMLImageElement[] = [], labels: string[] = [];
  const place = () => {
    const [pitch, yaw, roll, logScale, tx, ty] = fit.pose as [number, number, number, number, number, number], s = Math.exp(logScale);
    const m = rotation([pitch, yaw, roll]), inverse = m.clone().transpose();
    const world = runtime.surface.paintMesh.matrixWorld, unit = new THREE.Vector3().setFromMatrixColumn(world, 0).length() * 100;
    const centre = new THREE.Vector3(...fit.centre as [number, number, number]);
    const xc = (CROP[0]! + SIZE / 2 - tx) / s, yc = -(CROP[1]! + SIZE / 2 - ty) / s;
    const fov = 8, height = SIZE / s, distance = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    const toWorld = (v: THREE.Vector3) => v.clone().multiplyScalar(100).applyMatrix4(world);
    const aim = centre.clone().add(new THREE.Vector3(xc, yc, 0).applyMatrix4(inverse));
    const eye = centre.clone().add(new THREE.Vector3(xc, yc, distance).applyMatrix4(inverse));
    const camera = runtime.camera; camera.fov = fov; camera.far = Math.max(camera.far, distance * unit * 3); camera.updateProjectionMatrix();
    runtime.controls.minDistance = 1; runtime.controls.maxDistance = distance * unit * 2;
    camera.position.copy(toWorld(eye)); runtime.controls.target.copy(toWorld(aim)); runtime.controls.update(); runtime.dirty = true;
  };
  const settle = async (style: string) => {
    for (let i = 0; i < 300; i++) {
      studio.screenshot(); const s = studio.diagnostics();
      if (s.error || s.hairError || s.browError) throw new Error(s.error ?? s.hairError ?? s.browError ?? 'Erreur');
      if (!s.hairLoading && !s.browLoading && s.hairShown === style) break;
      await wait(100);
    }
    await runtime.surface.scalpPending;
  };
  await studio.init();
  await studio.switchAvatar('metahuman', variants[0] as StudioOptions['metahumanFace']);
  studio.setOptions(options); await settle(options.hairStyle!);
  if (params.has('look')) await studio.load(await studyLook());
  const pause = () => { studio.toggleSimulation(); if (studio.diagnostics().simulationPlaying) studio.toggleSimulation(); }; pause();
  // Comparaison à l'aveugle : mêmes pose, lumière et look ; seules base, coiffure et sourcils changent.
  const blind = params.has('blind');
  const items = blind ? [
    { key: 'actuel', face: 'vivian', hair: 'long-side-waves', tint: 'beige-blond', brows: 'full', browTint: 'brown', profile: true },
    { key: 'nouveau', face: 'etude', hair: 'etude-waves', tint: 'etude-ombre', brows: 'arch', browTint: 'chestnut', profile: false },
    { key: 'proche', face: 'vivian', hair: 'etude-waves', tint: 'etude-ombre', brows: 'arch', browTint: 'chestnut', profile: false },
  ] : variants.map(face => ({ key: face, face, hair: options.hairStyle!, tint: options.hairTint!, brows: options.brows!, browTint: options.browTint!, profile: false }));
  const letters = blind ? ['K', 'M', 'L'] : items.map(item => item.key);
  for (const item of items) {
    await studio.switchAvatar('metahuman', item.face as StudioOptions['metahumanFace']);
    studio.setFaceProfile(item.profile ? Object.assign(completeFaceProfile(neutralFaceProfile()), { parameters: { ...completeFaceProfile(neutralFaceProfile()).parameters, ...FACE_INSPIRATIONS_V2[0].values } }) : neutralFaceProfile());
    const next = { ...options, metahumanFace: item.face, hairStyle: item.hair, hairTint: item.tint, brows: item.brows, browTint: item.browTint } as StudioOptions;
    studio.setOptions(next); await settle(item.hair);
    place();
    if (params.has('pose')) {
      // Expression de la photo : lèvres entrouvertes, regard un peu voilé. Rig Epic existant, rien n'est sculpté.
      const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
      for (const pair of params.get('pose')!.split(',')) { const [name, value] = pair.split(':'); weights[FACE_MOTION_CHANNELS.indexOf(name as typeof FACE_MOTION_CHANNELS[number])] = Number(value); }
      studio.pinFaceMotion(weights);
    }
    for (let i = 0; i < 12; i++) { await wait(150); studio.screenshot(); }
    shots.push(await load(studio.screenshot())); labels.push(letters[items.indexOf(item)]!);
    if (item.key === 'nouveau' || !blind) for (const [name, yaw] of [['face', 0], ['trois-quarts', .55], ['dos', 2.6]] as const) {
      studio.view('front');
      const camera = runtime.camera, target = new THREE.Vector3(0, -7, 2); camera.fov = 24; camera.updateProjectionMatrix();
      const distance = 70 / (2 * Math.tan(THREE.MathUtils.degToRad(12)));
      camera.position.set(target.x + Math.sin(yaw) * distance, target.y, target.z + Math.cos(yaw) * distance);
      runtime.controls.maxDistance = distance * 2; runtime.controls.target.copy(target); runtime.controls.update(); runtime.dirty = true;
      for (let i = 0; i < 12; i++) { await wait(150); studio.screenshot(); }
      const blobWide = await (await fetch(studio.screenshot())).blob();
      await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}.png`, { method: 'POST', body: blobWide });
    }
  }
  if (blind) await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-cle.json`, { method: 'POST', body: JSON.stringify(Object.fromEntries(letters.map((l, i) => [l, items[i]!.key]))) });
  const sorted = labels.map((label, i) => ({ label, shot: shots[i]! })).sort((a, b) => a.label.localeCompare(b.label));
  const all = [reference, ...sorted.map(e => e.shot)], names = ['photo', ...sorted.map(e => e.label)], columns = Number(params.get('columns') ?? all.length), rows = Math.ceil(all.length / columns), w = Number(params.get('cell') ?? 700);
  const canvas = document.createElement('canvas'); canvas.width = w * columns; canvas.height = w * rows;
  const ctx = canvas.getContext('2d')!; ctx.font = '20px system-ui';
  all.forEach((img, i) => { const x = i % columns * w, y = Math.floor(i / columns) * w; ctx.drawImage(img, x, y, w, w); ctx.fillStyle = '#000'; ctx.fillText(names[i]!, x + 13, y + 29); ctx.fillStyle = '#fff'; ctx.fillText(names[i]!, x + 12, y + 28); });
  const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
  await fetch(`http://127.0.0.1:${sink}/save?name=${tag}.png`, { method: 'POST', body: blob });
  (window as unknown as { __done?: string }).__done = 'etude';
  return { eyeColor: studio.diagnostics().eyeColor, faces: labels, canvas: [shots[0]!.width, shots[0]!.height], camera: runtime.camera.position.toArray() };
}
