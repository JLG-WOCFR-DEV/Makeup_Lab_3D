import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { shadeEyelashes } from '../apps/web-studio/src/eyelashes';
import { DEFAULT_LASHES, FALSE_LASHES, analyseLashCards, falseLashes, isLashSettings, lashBand, naturalLashes, type LashSource } from '../apps/web-studio/src/lash-styling';
import { EYE_COLORS, EyeColorControls, isEyeColor } from '../apps/web-studio/src/eye-shading';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

const root = 'apps/web-studio/public/assets/avatars/';
async function gltf(path: string) { return new GLTFLoader().parseAsync(new Uint8Array(await readFile(path)).buffer, ''); }
async function lashMesh(face: string) {
  const meta = JSON.parse(await readFile(`${root}${face}/eyelashes.json`, 'utf8'));
  let mesh: THREE.Mesh | undefined;
  (await gltf(`${root}${face}/${meta.geometry.file}`)).scene.traverse(object => { if ((object as THREE.Mesh).isMesh) mesh = object as THREE.Mesh; });
  return mesh!;
}
function source(mesh: THREE.Mesh) {
  const g = mesh.geometry;
  return analyseLashCards(new Float32Array(g.getAttribute('position').array), new Float32Array(g.getAttribute('normal').array),
    new Float32Array(g.getAttribute('uv').array), g.index!.array);
}
const MM = .1; // Epic lash cards: centimetres under a 0.01 node scale.

describe('Cartes de cils Epic (lash-styling-v1)', () => {
  const sources = new Map<string, LashSource>();
  beforeAll(async () => { for (const { id } of METAHUMAN_FACES) sources.set(id, source(await lashMesh(id))); });

  it('retrouve 211 cartes par visage, racines au V minimal et paupières séparées', () => {
    for (const [face, lashes] of sources) {
      expect(lashes.cards, face).toHaveLength(211);
      const upper = lashes.cards.filter(card => card.upper);
      // 129 to 147 upper cards on the five faces.
      expect(upper.length, face).toBeGreaterThan(115); expect(upper.length, face).toBeLessThan(160);
      // The texture's roots agree with the geometry: the tip lies farther from the middle of the eye opening.
      let agree = 0;
      for (const side of [-1, 1]) {
        const own = lashes.cards.filter(card => card.side === side);
        const centre = own.reduce((sum, card) => sum.add(card.root), new THREE.Vector3()).multiplyScalar(1 / own.length);
        agree += own.filter(card => card.tip.distanceTo(centre) > card.root.distanceTo(centre)).length;
      }
      expect(agree, face).toBeGreaterThanOrEqual(205);
      expect(Math.min(...upper.map(card => card.t))).toBe(0); expect(Math.max(...upper.map(card => card.t))).toBe(1);
    }
  });
  it('reproduit la géométrie Epic au bit près avec les réglages par défaut', async () => {
    const mesh = await lashMesh('makeup-neutral'), built = naturalLashes(sources.get('makeup-neutral')!, DEFAULT_LASHES, MM);
    expect(sameBits(built.position, mesh.geometry.getAttribute('position').array)).toBe(true);
    expect(sameBits(built.normal, mesh.geometry.getAttribute('normal').array)).toBe(true);
    expect(Array.from(built.index)).toEqual(Array.from(mesh.geometry.index!.array));
  });
  it('allonge le long de la carte et recourbe vers le haut les cils supérieurs', () => {
    const lashes = sources.get('makeup-neutral')!, plain = naturalLashes(lashes, DEFAULT_LASHES, MM);
    const longer = naturalLashes(lashes, { ...DEFAULT_LASHES, length: 1.5 }, MM), curled = naturalLashes(lashes, { ...DEFAULT_LASHES, curl: 1 }, MM);
    const point = (array: Float32Array, i: number) => new THREE.Vector3().fromArray(array, i * 3);
    let ratio = Infinity, up = 0, down = 0, upper = 0, lower = 0, rise = 0;
    for (const card of lashes.cards) {
      const tip = card.vertices.reduce((best, v) => lashes.along[v]! > lashes.along[best]! ? v : best);
      ratio = Math.min(ratio, point(longer.position, tip).sub(card.root).dot(card.axis) / point(plain.position, tip).sub(card.root).dot(card.axis));
      const dy = point(curled.position, tip).y - point(plain.position, tip).y;
      if (card.upper) { upper++; rise += dy; if (dy > 0) up++; } else { lower++; if (dy < 0) down++; }
    }
    expect(ratio).toBeCloseTo(1.5, 4);
    // Lashes already pointing up pass the vertical and go back toward the brow: their tip drops a little.
    expect(up / upper).toBeGreaterThan(.9); expect(rise / upper).toBeGreaterThan(.15 * MM * 10); expect(down / lower).toBeGreaterThan(.9);
  });
  it('pose les faux cils sur les seules paupières supérieures, avec un ruban sauf pour les bouquets', () => {
    const lashes = sources.get('makeup-neutral')!, upper = lashes.cards.filter(card => card.upper);
    const upperVertices = upper.reduce((sum, card) => sum + card.vertices.length, 0);
    for (const style of FALSE_LASHES) {
      const cards = falseLashes(lashes, style.id, MM), band = lashBand(lashes, style.id, MM);
      if (style.id === 'none') { expect(cards).toBeNull(); expect(band).toBeNull(); continue; }
      expect(cards!.position.length / 3, style.id).toBeLessThanOrEqual(upperVertices * style.copies);
      expect(cards!.position.every(Number.isFinite), style.id).toBe(true);
      expect(band !== null, style.id).toBe(style.band);
    }
    // Cat eye: longer at the outer corner than at the inner one.
    const cat = falseLashes(lashes, 'cat', MM)!;
    let offset = 0; const length = (card: typeof upper[number]) => card.vertices.length;
    const tips = lashes.cards.flatMap(card => {
      if (!card.upper) return [];
      const start = offset; offset += length(card);
      const tip = card.vertices.reduce((best, v, i) => lashes.along[v]! > lashes.along[card.vertices[best]!]! ? i : best, 0);
      return [{ t: card.t, reach: new THREE.Vector3().fromArray(cat.position, (start + tip) * 3).distanceTo(card.root) / card.tip.distanceTo(card.root) }];
    });
    const mean = (list: typeof tips) => list.reduce((sum, entry) => sum + entry.reach, 0) / list.length;
    expect(mean(tips.filter(entry => entry.t > .8))).toBeGreaterThan(mean(tips.filter(entry => entry.t < .2)) + .3);
  });
  it('valide strictement les réglages et les couleurs d’iris', () => {
    expect(isLashSettings(DEFAULT_LASHES)).toBe(true);
    for (const patch of [{ length: 2 }, { curl: -.1 }, { density: NaN }, { color: 'red' }, { falseLashes: '../x' }, { extra: 1 }])
      expect(isLashSettings({ ...DEFAULT_LASHES, ...patch }), JSON.stringify(patch)).toBe(false);
    const controls = new EyeColorControls();
    controls.set('blue'); expect(controls.amount.value).toBe(1); expect(controls.outer.value.b).toBeGreaterThan(controls.outer.value.r);
    controls.set('natural'); expect(controls.amount.value).toBe(0);
    expect(EYE_COLORS.every(color => isEyeColor(color.id))).toBe(true); expect(isEyeColor('red')).toBe(false);
  });
});

describe('Cils et morphologie sur le vrai MetaHuman', () => {
  let surface: AvatarSurface, natural: THREE.Mesh, skin: THREE.Mesh;
  beforeAll(async () => {
    const face = parseCanonicalOBJ(await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
    const manifest = JSON.parse(await readFile(root + 'makeup-neutral/manifest.json', 'utf8'));
    const { scene } = await gltf(root + 'makeup-neutral/' + manifest.geometry);
    scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'skin') skin = mesh; });
    natural = await lashMesh('makeup-neutral');
    shadeEyelashes(natural, new THREE.Texture());
    scene.add(natural); scene.updateMatrixWorld(true);
    surface = new AvatarSurface('metahuman', scene, skin, face);
  });
  afterAll(() => surface?.dispose());
  const lashPoints = () => surface.root.children.filter(object => (object as THREE.Mesh).isMesh && object.name !== skin.name)
    .flatMap(object => { const mesh = object as THREE.Mesh, kind = (mesh.material as THREE.Material).userData.makeupSurface; return ['eyelashes', 'falseLashes', 'lashBand'].includes(kind) ? [mesh] : []; });

  it('centre les cils sur les vrais globes quand les yeux grandissent, puis revient exactement', () => {
    surface.setLashStyle({ ...DEFAULT_LASHES, falseLashes: 'volume', curl: .6 });
    expect(lashPoints().map(mesh => (mesh.material as THREE.Material).userData.makeupSurface).sort()).toEqual(['eyelashes', 'falseLashes', 'lashBand']);
    const rest = lashPoints().map(mesh => mesh.geometry.getAttribute('position').array.slice());
    const world = (mesh: THREE.Mesh, i: number) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(mesh.matrixWorld);
    // Centre of each globe, as local-face-shape-v1 refines it (bounds of the eye meshes, per side).
    const centres = [new THREE.Box3(), new THREE.Box3()];
    surface.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).userData.makeupSurface !== 'eyes') return;
      for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) { const p = world(mesh, i); centres[p.x >= 0 ? 1 : 0]!.expandByPoint(p); }
    });
    const centre = centres.map(box => box.getCenter(new THREE.Vector3()));
    const cards = analyseLashCards(new Float32Array(natural.geometry.getAttribute('position').array), new Float32Array(natural.geometry.getAttribute('normal').array),
      new Float32Array(natural.geometry.getAttribute('uv').array), natural.geometry.index!.array);
    const roots = cards.cards.map(card => card.vertices.find(v => cards.along[v] === 0)!), before = roots.map(v => world(natural, v));
    // Lash roots lie inside the full-weight part of the eye field: eye size scales them about the globe centre.
    const profile = neutralFaceProfile(); profile.parameters.eyeSize = .6; surface.setFaceProfile(profile);
    let worst = 0;
    roots.forEach((v, k) => {
      const expected = before[k]!.clone().sub(centre[before[k]!.x >= 0 ? 1 : 0]!).multiplyScalar(.12 * .6);
      worst = Math.max(worst, world(natural, v).sub(before[k]!).distanceTo(expected));
    });
    expect(worst).toBeLessThan(1e-6);
    // A new style while the face is shaped keeps the shape; the neutral face restores the styled geometry exactly.
    surface.setLashStyle({ ...DEFAULT_LASHES, falseLashes: 'cat', curl: .6 }); surface.setLashStyle({ ...DEFAULT_LASHES, falseLashes: 'volume', curl: .6 });
    expect(world(natural, roots[0]!).distanceTo(before[0]!)).toBeGreaterThan(1e-4);
    surface.setFaceProfile(neutralFaceProfile());
    lashPoints().forEach((mesh, k) => expect(sameBits(mesh.geometry.getAttribute('position').array, rest[k]!), String(k)).toBe(true));
    surface.setLashStyle(DEFAULT_LASHES);
    expect(lashPoints()).toHaveLength(1);
  });
  it('compte les triangles des faux cils et les masque avec les cils', () => {
    const base = surface.triangles;
    surface.setLashStyle({ ...DEFAULT_LASHES, falseLashes: 'dramatic' }); expect(surface.triangles).toBeGreaterThan(base);
    surface.setEyelashes(false); expect(lashPoints().every(mesh => !mesh.visible)).toBe(true);
    surface.setEyelashes(true); surface.setLashStyle(DEFAULT_LASHES); expect(surface.triangles).toBe(base);
  });
});
