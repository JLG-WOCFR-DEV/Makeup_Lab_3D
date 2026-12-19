/**
 * Banc d'OP-14 : la même coupe en cartes (produit actuel) et en mèches une par une, dans le même studio et la même lumière.
 * Page locale à manipuler, et fonctions `window.__strands` pour le pilote hair-strands-drive.mjs. Aucun accès à l'étude.
 */
import * as THREE from 'three/webgpu';
import { float, vec3, attribute } from 'three/tsl';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { HAIR_LAYER, createHairMaterial, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
import { HEAD_CENTRE, headPolar } from '../apps/web-studio/src/hair-scalp-geometry';
import { buildStrands, parseHair, type Groom, type StrandBuild } from './hair-strands/groom';
import { STRANDS, applyStrandNodes, strandMinPixels, strandWidth } from './hair-strands/material';

type Mode = 'cards' | 'strands';
const STYLES = {
  'safehair-portrait': 'Long portrait',
  'safehair-sleek-long': 'Long lisse',
  'safehair-curls-long': 'Boucles longues',
  'safehair-waves-side': 'Ondulations',
  'safehair-shag-layered': 'Shag',
} as const;
type StrandStyle = keyof typeof STYLES;
export const VIEWS: Record<string, { target: [number, number, number]; position: [number, number, number] }> = {
  three: { target: [0, 5, 2], position: [-34, 13, 34] },
  face: { target: [0, 5, 2], position: [0, 8, 52] },
  back: { target: [0, 5, 0], position: [28, 12, -38] },
  profile: { target: [0, 5, 0], position: [50, 9, 4] },
  close: { target: [-4, 12, 4], position: [-16, 14, 15] },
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
  hairStyle: 'safehair-portrait',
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
  controls: { target: THREE.Vector3; update(): void };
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
}
const hair = () => internal.surface.visibleHair as unknown as HairInternals;
const grooms = new Map<StrandStyle, Groom>();
let mode: Mode = 'cards',
  style: StrandStyle = 'safehair-portrait',
  count = STRANDS.reference as number,
  samples = 24,
  millimetres = STRANDS.width * 1000,
  current: { mesh: THREE.Mesh; build: StrandBuild; key: string; material: THREE.Material } | null = null;
let paused = false;

async function groomOf(id: StrandStyle) {
  let groom = grooms.get(id);
  if (!groom) {
    const response = await fetch(`/@fs/Volumes/Dev/Code/Makeup_Lab_3D/assets-source/safehair/converted/${id}.hair`);
    if (!response.ok) throw Error(`Groom local absent : ${id}`);
    groom = parseHair(await response.arrayBuffer());
    grooms.clear();
    grooms.set(id, groom);
  }
  return groom;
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
/** Affiche les cartes du produit ou les mèches, jamais les deux. */
async function show(
  next: Partial<{ mode: Mode; style: StrandStyle; count: number; samples: number; width: number }> = {},
) {
  mode = next.mode ?? mode;
  style = next.style ?? style;
  count = next.count ?? count;
  samples = next.samples ?? samples;
  millimetres = next.width ?? millimetres;
  studio.setOptions({ ...internal.options, hairStyle: style as HairStyleId, hairFibres: mode === 'cards' ? 1 : 0 });
  await settle();
  const owner = hair(),
    key = `${style}/${samples}/${owner.root.uuid}`;
  if (mode === 'strands') {
    if (current?.key !== key) {
      current?.mesh.removeFromParent();
      current?.build.geometry.dispose();
      current?.material.dispose();
      const build = buildStrands(await groomOf(style), STRANDS.reference, samples);
      const material = applyStrandNodes(createHairMaterial(owner.attribute, owner.tangent, true, true, true));
      const mesh = new THREE.Mesh(build.geometry, material);
      mesh.name = STRANDS.model;
      mesh.layers.enable(HAIR_LAYER);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.userData.skipAOPrepass = true;
      mesh.raycast = () => {};
      owner.root.add(mesh);
      current = { mesh, build, key, material };
    }
    const shown = Math.min(count, current.build.count);
    current.build.geometry.setDrawRange(0, shown * current.build.indicesPerStrand);
    // Moins de mèches, plus larges : même couverture totale.
    strandWidth.value = (millimetres / 1000) * (STRANDS.reference / shown);
  }
  if (current) current.mesh.visible = mode === 'strands';
  for (const mesh of owner.meshes) mesh.visible = mode === 'cards';
  owner.shadowRevision++;
  internal.renderRequested = true;
}
function view(name: string) {
  const { target, position } = VIEWS[name]!;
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
  const results = variants.map(variant => ({ variant, times: [] as number[], draws: 0, triangles: 0 }));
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
  const headMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  headMaterial.colorNode = attribute('part', 'vec3') as unknown as THREE.Node<'vec3'>;
  const add = (mesh: THREE.Mesh, material?: THREE.Material, geometry = mesh.geometry) => {
    if (!material) {
      const flat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true }),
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
  const target = new THREE.RenderTarget(size, size, { samples: 4, depthBuffer: true });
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
async function coverage(names: string[], size = 700) {
  const groom = await groomOf(style);
  // Cuir chevelu : peau à moins de 8 mm d'une racine reconstruite.
  const cell = 0.008,
    grid = new Map<string, number[]>(),
    p = new THREE.Vector3();
  const cellOf = (v: THREE.Vector3) => [v.x, v.y, v.z].map(c => Math.floor(c / cell));
  for (let s = 0; s < groom.strands; s++) {
    const at = cellOf(p.fromArray(groom.points, groom.starts[s]! * 3)).join();
    (grid.get(at) ?? grid.set(at, []).get(at)!).push(s);
  }
  const stage = flatStage(point => {
    const [x, y, z] = cellOf(point);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const s of grid.get([x! + a, y! + b, z! + c].join()) ?? [])
            if (p.fromArray(groom.points, groom.starts[s]! * 3).distanceTo(point) < cell) return true;
    return false;
  }, size);
  const saved = mode,
    owner = hair();
  for (const which of ['cards', 'strands'] as const) {
    await show({ mode: which });
    const meshes = which === 'cards' ? [...owner.meshes, ...owner.fibreMeshes.filter(m => m.visible)] : [current!.mesh];
    stage.groups.push(meshes.map(mesh => stage.add(mesh)));
  }
  const results = await stage.compare(names, 'cards', 'strands');
  await show({ mode: saved });
  return results;
}

/** Carré court : sous-couche du dessus (hair-crown-density-v3) retirée puis affichée, au repos et aux flexions extrêmes. */
async function bob(face: 'makeup-neutral' | 'aera') {
  if (current) current.mesh.visible = false;
  await studio.switchAvatar('metahuman', face);
  studio.setOptions({ ...internal.options, hairStyle: 'bob', hairFibres: 1 });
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
  return { face, added, vertices: cards.geometry.getAttribute('position').count, bytesPerVertex, rest, motion, cost };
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
        : `${Math.min(count, current!.build.count).toLocaleString('fr-FR')} mèches · ${(current!.build.bytes / 1e6).toFixed(0)} Mo`;
  };
  for (const button of buttons) button.onclick = () => void run({ mode: button.dataset.mode as Mode });
  const field = (name: string) => form.elements.namedItem(name) as HTMLSelectElement;
  for (const [id, label] of Object.entries(STYLES)) field('style').add(new Option(label, id));
  field('style').onchange = () => void run({ style: field('style').value as StrandStyle });
  field('count').onchange = () => void run({ count: Number(field('count').value) });
  field('width').oninput = () => void run({ width: Number(field('width').value) });
  field('view').onchange = () => view(field('view').value);
  for (const [name, option] of [
    ['light', 'lighting'],
    ['tint', 'hairTint'],
  ] as const)
    field(name).onchange = () => {
      studio.setOptions({ ...internal.options, [option]: field(name).value });
      void settle().then(() => run({}));
    };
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
    timing,
    coverage,
    bob,
    flicker,
    pixels,
    hold,
    strandMinPixels,
    HEAD_CENTRE,
    get build() {
      return current?.build;
    },
    get paused() {
      return paused;
    },
  },
});
