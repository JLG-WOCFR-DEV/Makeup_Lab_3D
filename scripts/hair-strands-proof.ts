/**
 * Banc des vraies mèches : la même coupe en cartes (produit actuel) et en mèches une par une, dans le même studio et la même lumière.
 * Page locale à manipuler, et fonctions `window.__strands` pour le pilote hair-strands-drive.mjs. Aucun accès à l'étude.
 */
import * as THREE from 'three/webgpu';
import { float, vec3, attribute } from 'three/tsl';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { HAIR_STYLES, type HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { createHairMaterial, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
import { scalpColor, scalpRoughness } from '../apps/web-studio/src/hair-scalp';
import { HEAD_CENTRE, headPolar } from '../apps/web-studio/src/hair-scalp-geometry';
import { withFaceParameter, type AnyFaceControl } from '../packages/domain/src/face-profile';
import {
  HAIR_STRANDS,
  HairStrands,
  parseEpicStrands,
  strandCoverageMode,
  strandCoverageRamp,
  strandLengths,
  strandMinPixels,
  type StrandSet,
} from '../apps/web-studio/src/hair-strands';
import { measureStrandVolume } from '../apps/web-studio/src/hair-volume-measure';
import type { HairVolumeTextures } from '../apps/web-studio/src/hair-volume';
import { parseHair, strandsFromHair } from './hair-strands/groom';

type Mode = 'cards' | 'strands';
/** Coupes Epic proposées dans la page ; les reconstructions SAFE-Hair ne servent plus qu'au pilote. */
const STYLES = HAIR_STYLES.filter(({ id }) => id !== 'none' && id !== 'long-side-waves' && !id.startsWith('safehair-'));
type StrandStyle = HairStyleId;
export const VIEWS: Record<string, { target: [number, number, number]; position: [number, number, number] }> = {
  three: { target: [0, 5, 2], position: [-34, 13, 34] },
  face: { target: [0, 5, 2], position: [0, 8, 52] },
  back: { target: [0, 5, 0], position: [28, 12, -38] },
  profile: { target: [0, 5, 0], position: [50, 9, 4] },
  close: { target: [-4, 12, 4], position: [-16, 14, 15] },
  full: { target: [0, -7, -4], position: [-50, 4, -56] },
  tail: { target: [0, -13, -9], position: [-36, -8, -58] },
  left: { target: [0, -6, -5], position: [-78, 0, -5] },
  thumb: { target: [0, -7, -4], position: [-80, 6, -34] },
  behind: { target: [0, -3, -4], position: [20, 12, -126] },
  quarter: { target: [0, -3, -4], position: [-86, 16, -92] },
  front: { target: [0, 1, 0], position: [-26, 8, 62] },
  bust: { target: [0, -13, 0], position: [-34, 2, 100] },
  flank: { target: [0, -12, 0], position: [-108, 0, 4] },
  right: { target: [2, 4, 0], position: [50, 10, 14] },
  side: { target: [-2, 4, 0], position: [-50, 8, -6] },
  swept: { target: [2, 5, 2], position: [30, 13, 38] },
  rear: { target: [0, 4, -2], position: [-30, 14, -44] },
  temple: { target: [-6, 3, 3], position: [-42, 6, 16] },
  hairline: { target: [0, 11, 8], position: [4, 18, 34] },
  nape: { target: [0, -1, -5], position: [-14, -2, -30] },
  bun: { target: [0, -3, -9], position: [6, 0, -42] },
  crown: { target: [0, 5, -6], position: [-20, 14, -40] },
  knot: { target: [0, 11, -6], position: [-26, 20, -28] },
  twist: { target: [0, 4, -5], position: [0, 8, -48] },
  top75: {
    target: [0, 12, 0],
    position: [0, 12 + 46 * Math.sin((75 * Math.PI) / 180), 46 * Math.cos((75 * Math.PI) / 180)],
  },
  top50: {
    target: [0, 12, 0],
    position: [0, 12 + 46 * Math.sin((50 * Math.PI) / 180), 46 * Math.cos((50 * Math.PI) / 180)],
  },
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const status = document.querySelector('#status')!,
  form = document.querySelector('form')!,
  host = document.querySelector<HTMLDivElement>('#stage')!;
const options: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'ringlight',
  hairStyle: 'long-straight',
  hairMotion: false,
  jewelryMotion: false,
  hairShading: 'hair-shading-v17',
  hairTint: 'brown',
  hairFibreMode: 'full',
  hairFibres: 1,
  tshirt: 'avatar-tshirt-v1',
  // L'occlusion lit une pré-passe sans fibres : identique pour les deux rendus.
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
const internal = studio as unknown as {
  surface: AvatarSurface;
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; maxDistance: number; update(): void };
  hairShadow: HairDeepShadow;
  mesh: THREE.Mesh;
  renderRequested: boolean;
  options: StudioOptions;
  resize(): void;
  renderHairShadow(): void;
  lighting: StudioLighting;
};
interface HairInternals {
  attribute: THREE.Texture;
  tangent: THREE.Texture;
  meshes: THREE.Mesh[];
  fibreMeshes: readonly THREE.Mesh[];
  root: THREE.Object3D;
  shadowRevision: number;
  strandHair: HairStrands | null;
  strandsMissing: boolean;
  volume: HairVolumeTextures | null;
  strandsShown: boolean;
  useStrands(render: Mode): boolean;
  syncStrands(): void;
}
const hair = () => internal.surface.visibleHair as unknown as HairInternals;
let mode: Mode = 'cards',
  style: StrandStyle = 'long-straight',
  count = HAIR_STRANDS.full as number,
  samples = 24,
  thickness = 1;
let paused = false;

/** Mèches étrangères au studio (SAFE-Hair, coiffures dessinées ici) : elles prennent la place de celles de la coupe. */
async function replace(owner: HairInternals, set: StrandSet, ribbons = true) {
  owner.strandHair?.dispose();
  owner.strandHair = new HairStrands(
    set,
    createHairMaterial(owner.attribute, owner.tangent, true, true, true, ribbons),
  );
  owner.root.add(owner.strandHair.mesh);
  owner.strandsMissing = false;
  owner.useStrands('strands');
  owner.syncStrands();
  owner.shadowRevision++;
  (internal.surface as unknown as { prepareScalp(): void }).prepareScalp();
  await internal.surface.scalpPending;
  // La lumière dans la masse se mesure sur ces mèches, pas sur les cartes de la coupe hôte.
  const volume = await measureStrandVolume(internal.mesh, owner.strandHair.ribbons(), owner.root);
  owner.volume?.dispose();
  owner.volume = volume;
}
/** Coût des ombres strand-shadow-v1 : mêmes mèches, avec la lecture et la carte de v14 si `ribbons` est faux. */
async function shadows(ribbons: boolean) {
  const owner = hair();
  await replace(owner, owner.strandHair!.set, ribbons);
  Object.defineProperty(owner, 'shadowSize', {
    value: ribbons ? 1024 : 512,
    configurable: true,
  });
}
async function safeHair(owner: HairInternals, id: string) {
  const response = await fetch(`/@fs/Volumes/Dev/Code/Makeup_Lab_3D/assets-source/safehair/converted/${id}.hair`);
  if (!response.ok) throw Error(`Mèches locales absentes : ${id}`);
  // 0,35 mm pour 20 000 mèches : réglage retenu dans le rapport OP-14.
  await replace(owner, strandsFromHair(parseHair(await response.arrayBuffer()), HAIR_STRANDS.full, 0.00035, samples));
}
/** Coiffure dessinée par scripts/prepare-atelier-hair.mjs, sur la coupe ouverte. */
async function groom(path: string) {
  const response = await fetch(path, { cache: 'no-store' });
  if (!response.ok) throw Error(`Coiffure absente : ${path}`);
  await replace(hair(), parseEpicStrands(await response.arrayBuffer()));
  internal.renderRequested = true;
}
/** Tête grise neutre : ni peau, ni maquillage, ni sourcils, ni cils. Seuls les cheveux gardent leur matière, et le cuir chevelu l'ombre des racines. */
function grey() {
  const material = new THREE.MeshStandardNodeMaterial({
      color: 0x9a9894,
      roughness: 0.8,
    }),
    scalp = new THREE.MeshStandardNodeMaterial(),
    keep = hair().root;
  scalp.colorNode = scalpColor(vec3(0.32, 0.314, 0.296));
  scalp.roughnessNode = scalpRoughness(float(0.8));
  const visit = (object: THREE.Object3D) => {
    if (object === keep) return;
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      const from = [mesh.material].flat()[0]!;
      if (from.transparent || /lash|brow|cil|sourcil/i.test(mesh.name)) mesh.visible = false;
      else mesh.material = mesh === internal.mesh ? scalp : material;
    }
    object.children.forEach(visit);
  };
  visit(internal.surface.root);
  internal.renderRequested = true;
}
/** Planche de plusieurs vues, en JPEG. */
async function sheet(names: string[], columns: number, [width, height]: [number, number], type = 'image/jpeg') {
  hold(true, [width, height]);
  internal.renderer.setPixelRatio(2);
  internal.resize();
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!;
  canvas.width = width * columns;
  canvas.height = height * Math.ceil(names.length / columns);
  for (const [i, name] of names.entries()) {
    view(name);
    // L'historique temporel des cheveux se stabilise en quelques images.
    for (let k = 0; k < 6; k++) await pixels();
    const image = await pixels(2);
    context.putImageData(image, (i % columns) * width, Math.floor(i / columns) * height);
  }
  hold(false);
  return canvas.toDataURL(type, 0.92);
}
async function settle() {
  for (let i = 0; i < 400; i++) {
    const d = studio.diagnostics();
    if (d.error) throw Error(d.error);
    if (!d.hairLoading && studio.canMutate()) break;
    await wait(50);
  }
  await internal.surface.scalpPending;
  await internal.surface.hairVolumePending;
}
/** Affiche les cartes du produit ou les mèches, par les réglages du studio. */
async function show(
  next: Partial<{
    mode: Mode;
    style: StrandStyle;
    count: number;
    samples: number;
    thickness: number;
  }> = {},
) {
  mode = next.mode ?? mode;
  style = next.style ?? style;
  count = next.count ?? count;
  samples = next.samples ?? samples;
  thickness = next.thickness ?? thickness;
  studio.setOptions({
    ...internal.options,
    hairStyle: style,
    hairRender: mode,
    hairFibres: mode === 'cards' ? 1 : count / HAIR_STRANDS.full,
    hairDensity: mode === 'cards' ? 1 : thickness,
  });
  await settle();
  const owner = hair();
  if (mode === 'strands' && style.startsWith('safehair-') && !owner.strandHair) await safeHair(owner, style);
  if (mode === 'strands' && !owner.strandsShown) throw Error(`Mèches absentes : ${style}`);
  owner.shadowRevision++;
  internal.renderRequested = true;
}
function view(name: string) {
  const { target, position } = VIEWS[name]!;
  // Les vues d'ensemble reculent plus que ne le permet le studio.
  internal.controls.maxDistance = 400;
  internal.controls.target.set(...target);
  internal.camera.position.set(...position);
  internal.controls.update();
  internal.renderRequested = true;
}
function draw() {
  internal.renderHairShadow();
  internal.lighting.render();
}
const device = () => (internal.renderer.backend as unknown as { device: GPUDevice }).device;

/** Coût d'une image 1080p, ombre recalculée ou en cache, blocs alternés. */
async function timing<T>(
  variants: T[],
  { blocks = 4, frames = 20, shadow = false, size = [1920, 1080] } = {},
  apply: (variant: T) => Promise<void> = variant => show(variant as Parameters<typeof show>[0]),
) {
  hold(true, size);
  const results = variants.map(variant => ({
    variant,
    times: [] as number[],
    draws: 0,
    triangles: 0,
  }));
  for (let block = 0; block < blocks; block++)
    for (const i of block % 2 ? [...results.keys()].reverse() : results.keys()) {
      await apply(variants[i]!);
      const result = results[i]!;
      for (let frame = 0; frame < frames; frame++) {
        // Rotation lente : la caméra bouge, comme pendant une inspection.
        internal.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.002 * (frame % 2 ? 1 : -1));
        internal.controls.update();
        if (shadow) hair().shadowRevision++;
        await new Promise(resolve => requestAnimationFrame(resolve));
        internal.renderer.info.autoReset = false;
        internal.renderer.info.reset();
        const start = performance.now();
        draw();
        await device().queue.onSubmittedWorkDone();
        if (frame >= 6) result.times.push(performance.now() - start);
        result.draws = internal.renderer.info.render.drawCalls;
        result.triangles = internal.renderer.info.render.triangles;
        internal.renderer.info.autoReset = true;
      }
    }
  hold(false);
  return results.map(({ variant, times, draws, triangles }) => {
    times.sort((a, b) => a - b);
    return {
      variant,
      medianMs: times[times.length >> 1]!,
      p95Ms: times[Math.floor(times.length * 0.95)]!,
      draws,
      triangles,
    };
  });
}
/** Points de la queue passés sous le dos ou le t-shirt, vus de derrière : profondeur en millimètres, échantillon de `most` points. */
async function buried(tshirt: boolean, most = 1500) {
  studio.setOptions({
    ...internal.options,
    tshirt: tshirt ? 'avatar-tshirt-v1' : 'off',
  });
  internal.surface.root.updateMatrixWorld(true);
  const { set, mesh } = hair().strandHair!,
    ray = new THREE.Raycaster(),
    point = new THREE.Vector3(),
    depths: number[] = [],
    // Où ça touche, en mètres, pour distinguer la queue des mèches courtes : x, y, profondeur (mm), longueur de la mèche.
    where: number[][] = [],
    unitsPerMetre = mesh.matrixWorld.getMaxScaleOnAxis(),
    body: THREE.Object3D[] = [internal.mesh];
  internal.surface.root.traverse(object => {
    if (/tshirt/i.test(object.name) && object.visible) body.push(object);
  });
  const below = [];
  for (let i = 0; i < set.points.length; i += 3) if (set.points[i + 1]! < HEAD_CENTRE.y - 0.09) below.push(i);
  const step = Math.max(1, Math.floor(below.length / most));
  for (let k = 0; k < below.length; k += step) {
    point.fromArray(set.points, below[k]!).applyMatrix4(mesh.matrixWorld);
    ray.set(new THREE.Vector3(point.x, point.y, point.z - 60), new THREE.Vector3(0, 0, 1));
    // Le t-shirt refuse les lancers de rayon du studio : celui de Three est appelé directement.
    const found: THREE.Intersection[] = [];
    for (const object of body)
      if (/tshirt/i.test(object.name)) THREE.Mesh.prototype.raycast.call(object, ray, found);
      else object.raycast(ray, found);
    const hit = found.sort((a, b) => a.distance - b.distance)[0];
    // Seulement la queue : les mèches de tempe passent devant le cou.
    if (hit && set.points[below[k]! + 2]! < HEAD_CENTRE.z) {
      // Vue de derrière, une pointe posée sur l'épaule est cachée par le trapèze : elle est dehors si, juste dessous, cette
      // surface lui présente encore sa face.
      const down: THREE.Intersection[] = [],
        behind = ((point.z - hit.point.z) / unitsPerMetre) * 1000;
      if (behind > 0)
        THREE.Mesh.prototype.raycast.call(
          hit.object,
          new THREE.Raycaster(point.clone(), new THREE.Vector3(0, -1, 0)),
          down,
        );
      down.sort((a, b) => a.distance - b.distance);
      const outside = down.length > 0 && down[0]!.face!.normal.y > 0,
        depth = outside ? (-down[0]!.distance / unitsPerMetre) * 1000 : behind,
        at = below[k]!;
      depths.push(depth);
      if (depth > 0) {
        const s = set.starts.findIndex(start => start * 3 > at) - 1,
          length = strandLengths(set.points, set.starts[s]!, set.starts[s + 1]! - set.starts[s]!).at(-1)!;
        where.push([...[0, 1, 2].map(c => set.points[at + c]!), depth, length].map(v => Math.round(v * 1000) / 1000));
      }
    }
  }
  depths.sort((a, b) => a - b);
  return {
    body: body.map(({ name }) => name),
    tested: depths.length,
    under: depths.filter(v => v > 0).length,
    deepestMillimetres: depths.at(-1) ?? null,
    medianMillimetres: depths[depths.length >> 1] ?? null,
    where: where.slice(0, 12),
    leanMillimetres: hair().strandHair!.stats.lean * 1000,
    liftMillimetres: hair().strandHair!.stats.lift * 1000,
  };
}
/** Fige la boucle du studio et la taille d'image pendant une mesure. */
function hold(on: boolean, size?: number[]) {
  paused = on;
  internal.renderer.setAnimationLoop(
    on ? null : (time: number) => (studio as unknown as { frame(t: number): void }).frame(time),
  );
  host.style.cssText = on && size ? `inset:auto;left:0;top:0;width:${size[0]}px;height:${size[1]}px` : '';
  internal.renderer.setPixelRatio(on ? 1 : Math.min(1.5, devicePixelRatio));
  internal.resize();
}
async function pixels(supersample = 1) {
  await new Promise(resolve => requestAnimationFrame(resolve));
  draw();
  const image = await createImageBitmap(await (await fetch(studio.screenshot())).blob()),
    canvas = new OffscreenCanvas(image.width / supersample, image.height / supersample),
    context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Couverture géométrique, sans lumière : cuir chevelu en rouge, reste de la peau en vert, cheveux en bleu, avec les vraies
 * opacités des deux rendus. La luminance confondrait un cuir chevelu sombre avec des cheveux. Les trous comptent comme
 * transparents : rouge vu / rouge nu est la transmittance moyenne vers le cuir chevelu.
 */
function flatStage(isScalp: (point: THREE.Vector3) => boolean, size: number) {
  const scene = new THREE.Scene(),
    skin = internal.mesh,
    owner = hair();
  scene.background = new THREE.Color(0);
  const source = skin.geometry.getAttribute('position'),
    tint = new Float32Array(source.count * 3),
    p = new THREE.Vector3();
  skin.updateWorldMatrix(true, false);
  owner.root.updateWorldMatrix(true, false);
  const toHair = owner.root.matrixWorld.clone().invert().multiply(skin.matrixWorld);
  for (let i = 0; i < source.count; i++)
    tint[i * 3 + (isScalp(p.fromBufferAttribute(source, i).applyMatrix4(toHair)) ? 0 : 1)] = 1;
  const head = new THREE.BufferGeometry();
  head.setAttribute('position', source);
  head.setAttribute('part', new THREE.BufferAttribute(tint, 3));
  head.setIndex(skin.geometry.index);
  const headMaterial = new THREE.MeshBasicNodeMaterial({
    side: THREE.FrontSide,
  });
  headMaterial.colorNode = attribute('part', 'vec3') as unknown as THREE.Node<'vec3'>;
  const add = (mesh: THREE.Mesh, material?: THREE.Material, geometry = mesh.geometry) => {
    if (!material) {
      const flat = new THREE.MeshBasicNodeMaterial({
          side: THREE.DoubleSide,
          alphaToCoverage: true,
        }),
        from = mesh.material as THREE.NodeMaterial;
      flat.colorNode = vec3(0, 0, 1);
      flat.opacityNode = from.opacityNode ?? float(1);
      flat.positionNode = from.positionNode;
      material = flat;
    }
    const copy = new THREE.Mesh(geometry, material);
    mesh.updateWorldMatrix(true, false);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    copy.frustumCulled = false;
    scene.add(copy);
    return copy;
  };
  add(skin, headMaterial, head);
  const target = new THREE.RenderTarget(size, size, {
    samples: 4,
    depthBuffer: true,
  });
  target.texture.colorSpace = THREE.NoColorSpace;
  const { fov, near, far } = internal.camera,
    camera = new THREE.PerspectiveCamera(fov, 1, near, far),
    renderer = internal.renderer;
  const groups: THREE.Mesh[][] = [];
  const shoot = async (shown: number) => {
    groups.forEach((list, i) => list.forEach(mesh => (mesh.visible = i === shown)));
    const mrt = renderer.getMRT(),
      tone = renderer.toneMapping;
    renderer.setMRT(null);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const data = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size)) as Uint8Array;
    renderer.setRenderTarget(null);
    renderer.setMRT(mrt);
    renderer.toneMapping = tone;
    const sums = [0, 0, 0],
      // Les lignes relues sont alignées sur 256 octets.
      stride = data.length / size,
      plane = new Uint8Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const at = y * stride + x * 4;
        for (let c = 0; c < 3; c++) sums[c]! += data[at + c]! / 255;
        plane[y * size + x] = data[at + 2]!;
      }
    return { sums, plane };
  };
  return {
    add,
    groups,
    /** Deux rendus comparés sous les mêmes angles. */
    async compare<A extends string, B extends string>(names: string[], first: A, second: B) {
      hold(true);
      const results = [];
      for (const name of names) {
        const { target: at, position } = VIEWS[name]!;
        camera.position.set(...position);
        camera.lookAt(...at);
        camera.updateMatrixWorld();
        const bare = await shoot(-1),
          a = await shoot(0),
          b = await shoot(1);
        let both = 0,
          either = 0;
        for (let i = 0; i < a.plane.length; i++) {
          const inA = a.plane[i]! > 127,
            inB = b.plane[i]! > 127;
          if (inA && inB) both++;
          if (inA || inB) either++;
        }
        const part = (shot: typeof bare, c: number) => (bare.sums[c]! ? shot.sums[c]! / bare.sums[c]! : 0);
        const pair = (value: (shot: typeof bare) => number) =>
          ({ [first]: value(a), [second]: value(b) }) as Record<A | B, number>;
        results.push({
          view: name,
          scalpPixels: Math.round(bare.sums[0]!),
          scalpVisible: pair(shot => part(shot, 0)),
          faceVisible: pair(shot => part(shot, 1)),
          hairArea: pair(shot => Math.round(shot.sums[2]!)),
          overlap: either ? both / either : 0,
        });
      }
      target.dispose();
      hold(false);
      return results;
    },
  };
}
async function coverage(names: string[], crown = false, size = 700) {
  const saved = mode;
  await show({ mode: 'strands' });
  const { count: strands, starts, points } = hair().strandHair!.set;
  // Cuir chevelu : peau à moins de 8 mm d'une racine.
  const cell = 0.008,
    grid = new Map<string, number[]>(),
    p = new THREE.Vector3();
  const cellOf = (v: THREE.Vector3) => [v.x, v.y, v.z].map(c => Math.floor(c / cell));
  for (let s = 0; s < strands; s++) {
    const at = cellOf(p.fromArray(points, starts[s]! * 3)).join();
    (grid.get(at) ?? grid.set(at, []).get(at)!).push(s);
  }
  const stage = flatStage(point => {
    // `crown` : dessus de la tête seulement, la zone jugée la moins belle.
    if (crown && headPolar(point) > 0.75) return false;
    const [x, y, z] = cellOf(point);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const s of grid.get([x! + a, y! + b, z! + c].join()) ?? [])
            if (p.fromArray(points, starts[s]! * 3).distanceTo(point) < cell) return true;
    return false;
  }, size);
  const owner = hair();
  for (const which of ['cards', 'strands'] as const) {
    await show({ mode: which });
    const meshes =
      which === 'cards' ? [...owner.meshes, ...owner.fibreMeshes.filter(m => m.visible)] : [owner.strandHair!.mesh];
    stage.groups.push(meshes.map(mesh => stage.add(mesh)));
  }
  const results = await stage.compare(names, 'cards', 'strands');
  await show({ mode: saved });
  return results;
}

/** Rayons de la caméra arrêtés par un maillage, sur une grille de 40 × 40. */
function hits(mesh: THREE.Mesh) {
  const ray = new THREE.Raycaster(),
    at = new THREE.Vector2();
  let count = 0;
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) {
      ray.setFromCamera(at.set(x / 19.5 - 1, y / 19.5 - 1), internal.camera);
      if (ray.intersectObject(mesh, false).length) count++;
    }
  return count;
}
/**
 * Hauteur des racines et des points au-dessus de la vraie peau du visage ouvert, en millimètres, sur le dessus et les
 * côtés du crâne : rayon lancé depuis l'extérieur vers le centre de la tête.
 */
function roots(sample = 1500) {
  const owner = hair(),
    { set, stats } = owner.strandHair!,
    p = new THREE.Vector3(),
    centre = new THREE.Vector3(),
    ray = new THREE.Raycaster(),
    metre = 1 / owner.root.getWorldScale(new THREE.Vector3()).x,
    gaps: number[] = [],
    under: number[] = [];
  owner.root.updateWorldMatrix(true, false);
  centre.copy(HEAD_CENTRE).applyMatrix4(owner.root.matrixWorld);
  const height = (at: number) => {
    p.fromArray(set.points, at * 3);
    if (headPolar(p) > 1.5) return null;
    p.applyMatrix4(owner.root.matrixWorld);
    const direction = p.clone().sub(centre),
      radius = direction.length();
    direction.normalize();
    ray.set(centre.clone().addScaledVector(direction, radius * 3), direction.negate());
    const hits: THREE.Intersection[] = [];
    internal.mesh.raycast(ray, hits);
    hits.sort((a, b) => a.distance - b.distance);
    return hits[0] ? (radius - hits[0].point.distanceTo(centre)) * metre * 1000 : null;
  };
  for (let s = 0; s < Math.min(sample, set.count); s++)
    for (let i = set.starts[s]!; i < set.starts[s + 1]!; i++) {
      const gap = height(i);
      if (gap === null || Math.abs(gap) > 60) continue;
      (i === set.starts[s] ? gaps : under).push(gap);
    }
  gaps.sort((a, b) => a - b);
  const at = (q: number) => gaps[Math.floor(q * (gaps.length - 1))]!;
  return {
    rootMillimetres: [at(0.05), at(0.5), at(0.95)],
    belowSkin: under.filter(g => g < -0.2).length / Math.max(1, under.length),
    placeMs: stats.placeMs,
    pushedShare: stats.pushed / (set.points.length / 3),
    maximumShiftMillimetres: stats.maximumShift * 1000,
  };
}

/**
 * Bande de nuque, entre la fin du crâne suivi (`roots`) et le haut du cou contrôlé (`buried`) : part des points sous la vraie
 * peau (racines exclues) et profondeur des racines, en millimètres, par rayon horizontal lancé vers l'axe du cou.
 */
function nape(most = 2500) {
  const owner = hair(),
    { set } = owner.strandHair!,
    p = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    ray = new THREE.Raycaster(),
    metre = 1000 / owner.root.getWorldScale(new THREE.Vector3()).x,
    found: { root: boolean; at: number }[] = [];
  owner.root.updateWorldMatrix(true, false);
  for (let s = 0; s < set.count; s++)
    for (let i = set.starts[s]!; i < set.starts[s + 1]!; i++) {
      const [x, y, z] = [0, 1, 2].map(c => set.points[i * 3 + c]!) as [number, number, number];
      // Derrière l'oreille seulement : azimut au-delà de 120° depuis le visage.
      if (y > 1.54 && y < 1.645 && z < 0.008 && Math.abs(x) < -1.73 * (z - 0.008))
        found.push({ root: i === set.starts[s], at: i });
    }
  const measure = (list: typeof found) => {
    const step = Math.max(1, Math.floor(list.length / most)),
      gaps: number[] = [];
    for (let k = 0; k < list.length; k += step) {
      p.fromArray(set.points, list[k]!.at * 3);
      axis.set(0, p.y, 0.008).applyMatrix4(owner.root.matrixWorld);
      p.applyMatrix4(owner.root.matrixWorld);
      const way = p.clone().sub(axis),
        radius = way.length();
      way.normalize();
      ray.set(axis.clone().addScaledVector(way, radius * 4), way.negate());
      const hits: THREE.Intersection[] = [];
      internal.mesh.raycast(ray, hits);
      hits.sort((a, b) => a.distance - b.distance);
      if (hits[0]) gaps.push((radius - hits[0].point.distanceTo(axis)) * metre);
    }
    return gaps.sort((a, b) => a - b);
  };
  const free = measure(found.filter(({ root }) => !root)),
    rooted = measure(found.filter(({ root }) => root)),
    at = (list: number[], q: number) => list[Math.floor(q * (list.length - 1))] ?? 0;
  return {
    tested: free.length,
    under: free.filter(g => g < -0.3).length / Math.max(1, free.length),
    deepestMillimetres: free[0] ?? 0,
    movedMillimetres: owner.strandHair!.stats.nape * 1000,
    placeMs: owner.strandHair!.stats.placeMs,
    rootMillimetres: [at(rooted, 0.05), at(rooted, 0.5), at(rooted, 0.95)],
  };
}

/** Carré court : sous-couche du dessus (hair-crown-density-v3) retirée puis affichée, au repos et aux flexions extrêmes. */
async function bob(face: 'makeup-neutral' | 'aera') {
  await studio.switchAvatar('metahuman', face);
  studio.setOptions({
    ...internal.options,
    hairStyle: 'bob',
    hairRender: 'cards',
    hairFibres: 1,
    hairDensity: 1,
  });
  await settle();
  const owner = hair(),
    manifest = await (await fetch('/assets/avatars/makeup-neutral/hair/manifest.json')).json(),
    [cards] = owner.meshes as [THREE.Mesh];
  if (owner.meshes.length !== 1) throw Error('Le carré court a plusieurs maillages.');
  const original = manifest.styles.bob.triangles * 3,
    total = cards.geometry.index!.count;
  const still = async (weights: number[]) => {
    // Dessus du crâne : moins de 0,75 rad du sommet, la zone des copies, sans le front.
    const stage = flatStage(point => headPolar(point) < 0.75, 700);
    for (const count of [original, total]) {
      const geometry = cards.geometry.clone();
      geometry.setDrawRange(0, count);
      const copy = stage.add(cards, undefined, geometry);
      copy.updateMorphTargets();
      weights.forEach((w, i) => (copy.morphTargetInfluences![i] = w));
      stage.groups.push([copy, ...owner.fibreMeshes.filter(m => m.visible).map(m => stage.add(m))]);
    }
    return stage.compare(['top50', 'top75', 'face', 'profile', 'back'], 'without', 'with');
  };
  const rest = await still([0, 0, 0, 0]),
    motion = [...(await still([1, 0, 1, 0])), ...(await still([-1, 0, -1, 0]))];
  view('three');
  const cost = await timing(
    [
      { copies: false, count: original },
      { copies: true, count: total },
    ],
    { blocks: 4, shadow: true },
    async variant => cards.geometry.setDrawRange(0, variant.count),
  );
  cards.geometry.setDrawRange(0, total);
  const added = (total - original) / 3,
    bytesPerVertex = [
      ...Object.values(cards.geometry.attributes),
      ...(cards.geometry.morphAttributes.position ?? []),
    ].reduce((sum, a) => sum + a.array.byteLength / a.count, 0);
  return {
    face,
    added,
    vertices: cards.geometry.getAttribute('position').count,
    bytesPerVertex,
    rest,
    motion,
    cost,
  };
}

/** Scintillement : différence seconde de luminance pendant une rotation régulière, dans la zone de cheveux. */
async function flicker(
  viewName: string,
  modes: Mode[] = ['cards', 'strands'],
  stepDegrees = 0.15,
  frames = 18,
  size = [900, 900],
  supersample = 1,
) {
  const out: Record<string, number> = {};
  for (const which of modes) {
    await show({ mode: which });
    hold(true, size);
    // Référence : image suréchantillonnée puis réduite, ce qui reste est le vrai mouvement du détail.
    if (supersample > 1) {
      internal.renderer.setPixelRatio(supersample);
      internal.resize();
    }
    view(viewName);
    const history: Float32Array[] = [];
    let sum = 0,
      n = 0,
      light = 0;
    for (let frame = 0; frame < frames + 8; frame++) {
      internal.camera.position
        .sub(internal.controls.target)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), (stepDegrees * Math.PI) / 180)
        .add(internal.controls.target);
      internal.controls.update();
      const { data, width, height } = await pixels(supersample);
      if (frame < 6) continue;
      const luma = new Float32Array(width * height);
      for (let i = 0; i < luma.length; i++)
        luma[i] = 0.2126 * data[i * 4]! + 0.7152 * data[i * 4 + 1]! + 0.0722 * data[i * 4 + 2]!;
      history.push(luma);
      if (history.length < 3) continue;
      const [a, b, c] = history as [Float32Array, Float32Array, Float32Array];
      // Moitié haute de l'image, cadrée sur la chevelure ; même zone pour les deux rendus.
      for (let i = 0; i < luma.length; i++) {
        const second = a[i]! - 2 * b[i]! + c[i]!;
        sum += second * second;
        light += b[i]!;
        n++;
      }
      history.shift();
    }
    hold(false);
    out[which] = Math.sqrt(sum / n);
    out[`${which}Luma`] = light / n;
  }
  return out;
}

async function init() {
  await studio.init();
  await studio.switchAvatar('metahuman');
  await settle();
  const buttons = [...form.querySelectorAll<HTMLButtonElement>('button')];
  // Un choix à la fois : deux constructions simultanées laisseraient deux chevelures affichées.
  let queue = Promise.resolve();
  const run = (next: Parameters<typeof show>[0]) =>
    (queue = queue
      .then(() => apply(next))
      .catch((error: Error) => {
        status.textContent = `Échec : ${error.message}`;
      }));
  const apply = async (next: Parameters<typeof show>[0]) => {
    status.textContent = 'Préparation…';
    await show(next);
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    status.textContent =
      mode === 'cards'
        ? 'Cartes actuelles du studio'
        : `${hair().strandHair!.shown.toLocaleString('fr-FR')} mèches · ${(hair().strandHair!.bytes / 1e6).toFixed(0)} Mo`;
  };
  for (const button of buttons) button.onclick = () => void run({ mode: button.dataset.mode as Mode });
  const field = (name: string) => form.elements.namedItem(name) as HTMLSelectElement;
  for (const { id, label } of STYLES) field('style').add(new Option(label, id));
  field('style').onchange = () => void run({ style: field('style').value as StrandStyle });
  field('count').onchange = () => void run({ count: Number(field('count').value) });
  field('thickness').oninput = () => void run({ thickness: Number(field('thickness').value) });
  field('view').onchange = () => view(field('view').value);
  for (const [name, option] of [
    ['light', 'lighting'],
    ['tint', 'hairTint'],
  ] as const)
    field(name).onchange = () => {
      studio.setOptions({ ...internal.options, [option]: field(name).value });
      void settle().then(() => run({}));
    };
  field('style').value = style;
  view('three');
  await run({ mode: 'strands' });
  form.hidden = false;
}
const ready = init().then(
  () => true,
  (error: Error) => {
    status.textContent = `Échec : ${error.message}`;
    throw error;
  },
);
Object.assign(window, {
  __strands: {
    ready,
    studio,
    internal,
    show,
    override: (next: Partial<StudioOptions>) => studio.setOptions({ ...internal.options, ...next }),
    view,
    groom,
    grey,
    sheet,
    shadows,
    timing,
    coverage,
    roots,
    nape,
    buried,
    hits,
    reshape: (values: Partial<Record<AnyFaceControl, number>>) =>
      studio.setFaceProfile(
        Object.entries(values).reduce(
          (profile, [id, value]) => withFaceParameter(profile, id as AnyFaceControl, value),
          studio.diagnostics().faceProfile,
        ),
      ),
    bob,
    flicker,
    pixels,
    hold,
    strandMinPixels,
    strandCoverageMode,
    strandCoverageRamp,
    HEAD_CENTRE,
    get build() {
      const strands = hair().strandHair;
      return (
        strands && {
          count: strands.set.count,
          bytes: strands.bytes,
          ...strands.stats,
        }
      );
    },
    get paused() {
      return paused;
    },
  },
});
