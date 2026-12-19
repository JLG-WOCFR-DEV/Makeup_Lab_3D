import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../../apps/web-studio/src/studio';
import type { AvatarSurface } from '../../apps/web-studio/src/avatar-surface';
import { FACE_MOTION_CHANNELS } from '../../apps/web-studio/src/face-motion';
import { studyLook } from './bench';

/** Comparaison référence/rendu : chaque photo est redressée, le rendu reprend sa pose et son cadrage. Aucune écriture IndexedDB. */
type View = { id: string; pose: number[]; expression: string; meanErrorMm: number };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });
const rotation = ([x, y]: number[]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, 0, 'ZYX'));
const EXPRESSIONS: Record<string, Partial<Record<typeof FACE_MOTION_CHANNELS[number], number>>> = {
  neutral: {},
  'blink-half': { blinkLeftOpen: .9, blinkRightOpen: .9 },
  'blink-closed': { blinkLeftOpen: 1, blinkLeftClosed: 1, blinkRightOpen: 1, blinkRightClosed: 1 },
  'lips-parted': { jawRelax: 1, softSquint: .8, blinkLeftClosed: .16, blinkRightClosed: .16 },
  smile: { broadSmile: 1, softSquint: .25 },
};

export async function compare() {
  const params = new URLSearchParams(location.search), sink = params.get('sink') ?? '5225', person = params.get('person')!, tag = params.get('tag') ?? person;
  const face = params.get('face') ?? `etude-${person}`, hair = params.get('hair') ?? 'none', frame = Number(params.get('frame') ?? .36), rise = Number(params.get('rise') ?? .012);
  const base = `../../output/portraits/${person}`, stamp = Date.now();
  const fit = await (await fetch(`${base}/fit.json?${stamp}`, { cache: 'no-store' })).json() as { centre: [number, number, number]; views: View[] };
  const marks = await (await fetch(`${base}/landmarks.json`)).json() as { views: { id: string; file: string }[] };
  const only = params.get('only')?.split(','), views = fit.views.filter(v => !only || only.includes(v.id));
  const options: StudioOptions = { tool: 'orbit', productId: 'blush-rose', radius: .03, pressure: .6, before: false, view: 'material', lighting: (params.get('light') ?? 'softbox') as StudioOptions['lighting'],
    hairStyle: hair as StudioOptions['hairStyle'], hairTint: (params.get('tint') ?? 'etude-ombre') as StudioOptions['hairTint'], hairMotion: false, hairFibres: Number(params.get('fibres') ?? 1), ...(params.has('density') && { hairDensity: Number(params.get('density')) }), hairFibreMode: 'full',
    brows: (params.get('brows') ?? 'arch') as StudioOptions['brows'], browTint: (params.get('browTint') ?? 'chestnut') as StudioOptions['browTint'], eyeColor: (params.get('eyes') ?? 'blue') as StudioOptions['eyeColor'], metahumanFace: face as StudioOptions['metahumanFace'] } as StudioOptions;
  const studio = new Studio(document.querySelector<HTMLDivElement>('#stage')!, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const runtime = studio as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; maxDistance: number; minDistance: number; update(): void }; dirty: boolean; surface: AvatarSurface & { scalpPending?: Promise<unknown> } };
  await studio.init();
  await studio.switchAvatar('metahuman', face as StudioOptions['metahumanFace']);
  studio.setOptions(options);
  for (let i = 0; i < 400; i++) {
    studio.screenshot(); const s = studio.diagnostics();
    if (s.error || s.hairError || s.browError) throw new Error(s.error ?? s.hairError ?? s.browError ?? 'Erreur');
    if (!s.hairLoading && !s.browLoading && (hair === 'none' || s.hairShown === hair)) break;
    await wait(100);
  }
  await runtime.surface.scalpPending;
  if (params.has('look')) await studio.load(await studyLook(params.get('lip') ?? undefined, params.get('lips') ?? 'crisp', Number(params.get('lipPressure') ?? 1)));
  const pause = () => { studio.toggleSimulation(); if (studio.diagnostics().simulationPlaying) studio.toggleSimulation(); }; pause();

  const size = Number(params.get('cell') ?? 760);
  const sheet = document.createElement('canvas'), columns = Number(params.get('columns') ?? 2), rows = Math.ceil(views.length / columns);
  sheet.width = size * 2 * columns; sheet.height = size * rows;
  const draw = sheet.getContext('2d')!; draw.fillStyle = '#111'; draw.fillRect(0, 0, sheet.width, sheet.height); draw.font = '20px system-ui';
  for (const [index, view] of views.entries()) {
    const [pitch, yaw, roll, logScale, tx, ty] = view.pose as [number, number, number, number, number, number], s = Math.exp(logScale), xc = 0, yc = rise;
    const inverse = rotation([pitch, yaw]).transpose(), world = runtime.surface.paintMesh.matrixWorld, unit = new THREE.Vector3().setFromMatrixColumn(world, 0).length() * 100;
    const centre = new THREE.Vector3(...fit.centre), fov = 8, distance = frame / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    const toWorld = (v: THREE.Vector3) => v.clone().multiplyScalar(100).applyMatrix4(world);
    const camera = runtime.camera; camera.fov = fov; camera.far = Math.max(camera.far, distance * unit * 3); camera.updateProjectionMatrix();
    runtime.controls.minDistance = 1; runtime.controls.maxDistance = distance * unit * 2;
    camera.position.copy(toWorld(centre.clone().add(new THREE.Vector3(xc, yc, distance).applyMatrix4(inverse))));
    runtime.controls.target.copy(toWorld(centre.clone().add(new THREE.Vector3(xc, yc, 0).applyMatrix4(inverse)))); runtime.controls.update(); runtime.dirty = true;
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    for (const [name, value] of Object.entries(EXPRESSIONS[params.get('expr') ?? view.expression] ?? EXPRESSIONS.neutral!)) weights[FACE_MOTION_CHANNELS.indexOf(name as typeof FACE_MOTION_CHANNELS[number])] = value;
    studio.pinFaceMotion(weights);
    for (let i = 0; i < Number(params.get('frames') ?? 12); i++) { await wait(150); studio.screenshot(); }
    const shotUrl = studio.screenshot(), shot = await load(shotUrl);
    if (params.has('raw')) await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${view.id}-raw.png`, { method: 'POST', body: await (await fetch(shotUrl)).blob() });
    const photo = await load(`../../output/portraits/refs/${person}/${marks.views.find(v => v.id === view.id)!.file}`);
    // Image → repère redressé : le roulis de la photo est compensé par un pivot de l'image, jamais par la caméra.
    const k = size / frame, cos = Math.cos(roll), sin = Math.sin(roll), a = k * cos / s, c = -k * sin / s, b = k * sin / s, d = k * cos / s;
    const x = (index % columns) * size * 2, y = Math.floor(index / columns) * size;
    const pair = document.createElement('canvas'); pair.width = size * 2; pair.height = size;
    const ctx = pair.getContext('2d')!; ctx.fillStyle = '#111'; ctx.fillRect(0, 0, size * 2, size); ctx.imageSmoothingQuality = 'high';
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip();
    ctx.setTransform(a, b, c, d, -a * tx - c * ty - k * (xc - frame / 2), -b * tx - d * ty + k * (yc + frame / 2));
    ctx.drawImage(photo, 0, 0); ctx.restore();
    ctx.drawImage(shot, size, 0, size, size);
    ctx.font = '19px system-ui'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
    ctx.fillText(`photo ${view.id} · lacet ${(yaw * 57.3).toFixed(0)}° · roulis redressé ${(roll * 57.3).toFixed(0)}°`, 12, 28); ctx.fillText(`rendu · ${view.expression} · écart ${view.meanErrorMm.toFixed(1)} mm`, size + 12, 28);
    draw.drawImage(pair, x, y);
    const blob = await new Promise<Blob>(resolve => pair.toBlob(b2 => resolve(b2!), 'image/png'));
    await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${view.id}.png`, { method: 'POST', body: blob });
    document.querySelector('#status')!.textContent = `${index + 1}/${views.length}`;
  }
  if (params.has('turns')) {
    // Tour du modèle : face, trois-quarts, profils et dos, sans photo associée.
    studio.pinFaceMotion(new Float32Array(FACE_MOTION_CHANNELS.length));
    const angles = (params.get('angles') ?? '0,40,90,-90,180').split(',').map(Number), wide = Number(params.get('wide') ?? .56), cellSize = Number(params.get('turnCell') ?? 620), tilt = Number(params.get('tilt') ?? 0), lift = Number(params.get('lift') ?? -.09), turn = document.createElement('canvas'); turn.width = cellSize * angles.length; turn.height = cellSize;
    const out = turn.getContext('2d')!, world = runtime.surface.paintMesh.matrixWorld, unit = new THREE.Vector3().setFromMatrixColumn(world, 0).length() * 100;
    const toWorld = (v: THREE.Vector3) => v.clone().multiplyScalar(100).applyMatrix4(world), centre = new THREE.Vector3(...fit.centre), distance = wide / (2 * Math.tan(THREE.MathUtils.degToRad(4)));
    for (const [i, degrees] of angles.entries()) {
      const inverse = rotation([tilt / 57.2958, degrees / 57.2958]).transpose(), yc = lift;
      runtime.controls.maxDistance = distance * unit * 2;
      runtime.camera.position.copy(toWorld(centre.clone().add(new THREE.Vector3(0, yc, distance).applyMatrix4(inverse))));
      runtime.controls.target.copy(toWorld(centre.clone().add(new THREE.Vector3(0, yc, 0).applyMatrix4(inverse)))); runtime.controls.update(); runtime.dirty = true;
      for (let n = 0; n < 8; n++) { await wait(150); studio.screenshot(); }
      out.drawImage(await load(studio.screenshot()), i * cellSize, 0, cellSize, cellSize);
    }
    const wideBlob = await new Promise<Blob>(resolve => turn.toBlob(b => resolve(b!), 'image/png'));
    await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-tour.png`, { method: 'POST', body: wideBlob });
  }
  const blob = await new Promise<Blob>(resolve => sheet.toBlob(b => resolve(b!), 'image/png'));
  await fetch(`http://127.0.0.1:${sink}/save?name=${tag}.png`, { method: 'POST', body: blob });
  (window as unknown as { __done?: string }).__done = 'etude';
  return { views: views.length, eyeColor: studio.diagnostics().eyeColor };
}
