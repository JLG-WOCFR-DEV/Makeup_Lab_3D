import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  JEWELRY_MODEL,
  JEWELRY_EARRINGS,
  JEWELRY_EXTENSION,
  JEWELRY_SLOTS,
  jewelryStyles,
  jewelrySettings,
  type JewelrySlot,
} from '../apps/web-studio/src/jewelry';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { historyFixture } from './history-proof';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

const host = document.querySelector<HTMLDivElement>('#stage')!,
  status = document.querySelector<HTMLElement>('#status')!;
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
  jewelryMotion: false,
  brows: 'none',
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
const runtime = studio as unknown as {
  surface: AvatarSurface;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; update(): void };
};
const earrings = new URLSearchParams(location.search).has('earrings');
let demo = jewelrySettings({
  ...jewelrySettings(),
  slots: {
    leftLobe1: 'hoop',
    leftLobe2: 'stud',
    leftLobe3: 'hoop',
    rightLobe1: 'hoop',
    rightLobe2: 'stud',
    rightLobe3: 'stud',
    leftNostril: 'stud',
    rightNostril: 'hoop',
    septum: 'horseshoe',
    leftHelix: 'hoop',
    rightHelix: 'stud',
    leftTragus: 'disc',
    rightTragus: 'hoop',
    leftEyebrow: 'curved-barbell',
    rightEyebrow: 'curved-spikes',
    labret: 'stud',
    leftLip: 'hoop',
    rightLip: 'disc',
    medusa: 'disc',
  },
});
if (earrings)
  demo = jewelrySettings({
    ...demo,
    slots: { ...demo.slots, leftLobe1: 'large-hoop', rightLobe1: 'drop' },
    individual: {
      leftLobe1: { metal: 'gold', size: 1.1 },
      leftLobe2: { metal: 'black', size: 0.9 },
      rightLobe1: { metal: 'silver', size: 1.15 },
      rightLobe2: { metal: 'rose', size: 0.8 },
    },
  });

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const sameBits = (a: Float32Array, b: Float32Array) => {
  if (a.length !== b.length) return false;
  const aa = new Uint32Array(a.buffer, a.byteOffset, a.length),
    bb = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < aa.length; i++) if (aa[i] !== bb[i]) return false;
  return true;
};
function setJewelry(value = demo) {
  options.jewelry = value;
  studio.setOptions({ ...options });
}
function focusSlot(slot: JewelrySlot) {
  const point = runtime.surface.jewelry!.anchors.get(slot)!.sample().position.toArray();
  if (earrings && slot.includes('Lobe')) {
    point[1]! -= 0.007;
    focus(point, [slot.startsWith('left') ? 0.09 : -0.09, 0.005, 0.12]);
  } else if (slot.includes('Lobe') || slot.endsWith('Helix') || slot.endsWith('Tragus')) {
    point[1]! += 0.006;
    focus(point, [slot.startsWith('left') ? 0.085 : -0.085, 0.005, 0.1]);
  } else {
    point[1]! += 0.01;
    focus(point, [0, 0, 0.15]);
  }
}
function focus(point: number[], offset: number[]) {
  const target = runtime.surface.root.localToWorld(new THREE.Vector3(...point));
  const camera = runtime.surface.root.localToWorld(new THREE.Vector3(...point).add(new THREE.Vector3(...offset)));
  runtime.controls.target.copy(target);
  runtime.camera.position.copy(camera);
  runtime.controls.update();
  studio.screenshot();
}
function button(label: string, action: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = action;
  document.querySelector('#controls')!.append(b);
}
async function qualify() {
  const failures: string[] = [],
    rows: unknown[] = [],
    params = new URLSearchParams(location.search),
    sink = params.get('sink');
  const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'gpu-cpu' : 'gpu';
  const check = (pass: boolean, message: string) => {
    if (!pass) failures.push(message);
  };
  const post = async (name: string, body: Blob | string) => {
    if (sink && /^\d{4,5}$/.test(sink))
      await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body });
  };
  const settle = async () => {
    await wait(150);
    studio.screenshot();
    await wait(250);
    studio.screenshot();
    await wait(100);
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Rendu indisponible');
  };
  const shot = async (name: string) => {
    await settle();
    const data = studio.screenshot(),
      figure = document.createElement('figure'),
      image = document.createElement('img'),
      label = document.createElement('figcaption');
    image.src = data;
    image.alt = name;
    label.textContent = name;
    figure.append(label, image);
    document.querySelector('#captures')!.append(figure);
    await post(`${name}.png`, await (await fetch(data)).blob());
    return data;
  };
  try {
    await studio.load(historyFixture(2));
    const before = await studio.captureProject(),
      look = JSON.stringify(studio.exportLook());
    setJewelry(jewelrySettings());
    studio.view('front');
    await settle();
    const empty = studio.screenshot();
    setJewelry();
    const full = await shot('neutre-portrait');
    check(empty !== full, 'Les bijoux ne changent pas le portrait');
    focusSlot('leftLobe1');
    await shot('neutre-oreille-gauche');
    if (earrings) {
      const pieces = () => runtime.surface.jewelry!.root.children as THREE.Mesh[];
      const neighbors = () =>
        JSON.stringify(
          pieces()
            .filter(mesh => mesh.name !== 'jewelry_leftLobe1')
            .map(mesh => ({
              name: mesh.name,
              matrix: mesh.matrix.toArray(),
              color: (mesh.material as THREE.MeshPhysicalNodeMaterial).color.getHex(),
            })),
        );
      const untouched = neighbors();
      for (const size of [0.6, 1.5]) {
        setJewelry(
          jewelrySettings({ ...demo, individual: { ...demo.individual, leftLobe1: { metal: 'rose', size } } }),
        );
        await shot(`taille-${size}`);
        check(neighbors() === untouched, 'Un réglage individuel change un autre bijou');
      }
      setJewelry();
      focusSlot('rightLobe1');
      await shot('goutte');
      setJewelry(jewelrySettings({ ...demo, slots: { ...demo.slots, rightLobe1: 'bar-drop' } }));
      await shot('barrette');
      setJewelry();
    }
    focus([0.077, 1.594, 0.013], [0.11, 0, 0.08]);
    await shot('cartilage');
    focus([0, 1.625, 0.115], [0, 0, 0.15]);
    await shot('arcades');
    focus([0, 1.542, 0.127], [0, 0, 0.15]);
    await shot('levres');
    focusSlot('septum');
    const nose = await shot('neutre-nez');
    const profile = neutralFaceProfile();
    profile.parameters.noseWidth = 1;
    profile.parameters.noseLength = 1;
    profile.parameters.faceLength = -0.8;
    profile.parameters.lipVolume = 1;
    profile.parameters.mouthWidth = -1;
    studio.setFaceProfile(profile);
    await shot('morphologie');
    if (earrings) {
      focusSlot('leftLobe1');
      await shot('morphologie-creole');
      focusSlot('rightLobe1');
      await shot('morphologie-pendante');
    }
    focusSlot('labret');
    await shot('morphologie-levres');
    focusSlot('leftEyebrow');
    await shot('morphologie-arcade');
    studio.undoFace();
    focusSlot('septum');
    studio.redoFace();
    studio.undoFace();
    await settle();
    check(nose === studio.screenshot(), 'Annuler la forme ne restaure pas les pixels');
    studio.redoFace();
    await settle();
    const deformed = studio.screenshot();
    setJewelry(jewelrySettings());
    setJewelry();
    await settle();
    check(deformed === studio.screenshot(), 'Réajout sur forme modifiée différent');
    studio.setFaceProfile(neutralFaceProfile());
    await settle();
    check(nose === studio.screenshot(), 'Retour au neutre non identique');
    setJewelry({ ...demo, metal: 'gold', size: 1.2 });
    await shot('or-grand');
    // Les variantes faciales historiques ; les nouvelles pendantes sont contrôlées ci-dessus.
    for (let variation = 1; variation <= 3; variation++) {
      setJewelry(
        jewelrySettings({
          ...demo,
          slots: Object.fromEntries(
            JEWELRY_SLOTS.map(({ id }) => [
              id,
              jewelryStyles(id)[(variation % (jewelryStyles(id).length - 1)) + 1]!.value,
            ]),
          ),
        }),
      );
      focus([0, 1.542, 0.127], [0, 0, 0.15]);
      await shot(`variantes-${variation}-levres`);
      focus([0, 1.625, 0.115], [0, 0, 0.15]);
      await shot(`variantes-${variation}-arcades`);
    }
    setJewelry();
    for (const face of METAHUMAN_FACES) {
      status.textContent = `Vérification ${face.label}`;
      if (runtime.surface.metahumanFace !== face.id) await studio.switchAvatar('metahuman', face.id);
      check(
        runtime.surface.jewelry?.count === JEWELRY_SLOTS.length && !runtime.surface.jewelry.error,
        `${face.id}: bijoux absents`,
      );
      focusSlot('leftLobe1');
      await shot(`${face.id}-oreille`);
      if (earrings) {
        focusSlot('rightLobe1');
        await shot(`${face.id}-pendante`);
      }
      focusSlot('septum');
      await shot(`${face.id}-nez`);
      focusSlot('leftEyebrow');
      await shot(`${face.id}-arcade`);
      focusSlot('labret');
      await shot(`${face.id}-levres`);
      focusSlot('leftHelix');
      await shot(`${face.id}-cartilage`);
      studio.setFaceProfile(profile);
      if (earrings) {
        focusSlot('leftLobe1');
        await shot(`${face.id}-creole-modifiee`);
        focusSlot('rightLobe1');
        await shot(`${face.id}-pendante-modifiee`);
      }
      focusSlot('labret');
      await shot(`${face.id}-levres-modifiees`);
      studio.setFaceProfile(neutralFaceProfile());
      rows.push({
        face: face.id,
        count: runtime.surface.jewelry!.count,
        triangles: runtime.surface.jewelry!.triangles,
        geometryBytes: runtime.surface.jewelry!.bytes,
      });
    }
    await studio.switchAvatar('metahuman', 'makeup-neutral');
    studio.view('front');
    setJewelry(jewelrySettings());
    await settle();
    check(empty === studio.screenshot(), 'Retrait des bijoux non pixel-identique');
    setJewelry();
    options.hairStyle = 'bob';
    studio.setOptions({ ...options });
    await runtime.surface.setHair('bob');
    await runtime.surface.scalpPending;
    await shot('avec-cheveux');
    options.brows = 'natural';
    studio.setOptions({ ...options });
    await runtime.surface.setBrows('natural');
    focus([0, 1.625, 0.115], [0, 0, 0.15]);
    await shot('avec-sourcils');
    if (earrings) {
      studio.view('front');
      await shot('ensemble');
    }
    const after = await studio.captureProject();
    check(look === JSON.stringify(studio.exportLook()), 'Look modifié');
    const unchangedFields =
      sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
      sameBits(before.checkpoint.material, after.checkpoint.material) &&
      sameBits(before.checkpoint.brush!.values, after.checkpoint.brush!.values);
    check(unchangedFields, 'Champs ou réserves modifiés');
    const report = {
      model: JEWELRY_MODEL,
      earrings: earrings ? JEWELRY_EARRINGS : null,
      extension: JEWELRY_EXTENSION,
      passed: failures.length === 0,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      checkedAt: new Date().toISOString(),
      rows,
      unchangedFields,
      unchangedLook: look === JSON.stringify(studio.exportLook()),
      failures,
    };
    document.querySelector('#report')!.textContent = JSON.stringify(report, null, 2);
    await post('report.json', JSON.stringify(report, null, 2));
    status.textContent = report.passed ? 'Contrôles réussis.' : 'Échec des contrôles.';
  } catch (error) {
    status.textContent = String(error);
    document.querySelector('#report')!.textContent = error instanceof Error ? error.stack! : String(error);
  }
}
try {
  await studio.init();
  if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
  button('Visage', () => studio.view('front'));
  button('Oreille gauche', () => focusSlot('leftLobe1'));
  button('Oreille droite', () => focusSlot('rightLobe1'));
  button('Nez', () => focusSlot('septum'));
  button('Cartilage gauche', () => focus([0.077, 1.594, 0.013], [0.11, 0, 0.08]));
  button('Arcades', () => focus([0, 1.625, 0.115], [0, 0, 0.15]));
  button('Lèvres', () => focus([0, 1.542, 0.127], [0, 0, 0.15]));
  button('Bijoux', () => setJewelry());
  button('Sans bijoux', () => setJewelry(jewelrySettings()));
  button('Qualifier', () => {
    void qualify();
  });
  host.addEventListener('click', event => {
    const rect = host.getBoundingClientRect(),
      ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      ),
      runtime.camera,
    );
    const hit = ray.intersectObject(runtime.surface.paintMesh)[0];
    if (!hit) return;
    document.querySelector('#probe')!.textContent = JSON.stringify(
      { point: runtime.surface.root.worldToLocal(hit.point).toArray(), uv: hit.uv?.toArray(), triangle: hit.faceIndex },
      null,
      2,
    );
  });
  status.textContent = 'Prêt — repérage des attaches';
  setJewelry();
  if (new URLSearchParams(location.search).has('audit')) await qualify();
} catch (error) {
  status.textContent = String(error);
}
if (import.meta.hot) import.meta.hot.dispose(() => studio.dispose());
