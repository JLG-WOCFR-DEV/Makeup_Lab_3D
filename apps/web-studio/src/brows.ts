import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { HAIR_TINTS, createHairMaterial, hairTint, isHairTint, type HairTint, type Melanin } from './hair-shading';

/**
 * epic-brow-cards-v1 : Epic's eyebrow cards (scripts/prepare-brow-cards.py) laid on each face by
 * scripts/prepare-brow-fit.mjs (UV0 binding on the skin, 0.25–2.5 mm above it). Display only: outside
 * the look, the fields and the project. Shaded by hair-shading-v1 with the hair tint or their own; they never
 * intercept the brush (the eyelid region reaches under the brow) and cast no shadow.
 */
export const BROWS = { model: 'epic-brow-cards-v1', directory: '/assets/avatars/brows/' } as const;
export const BROW_STYLES = [
  { id: 'none', label: 'Sans sourcils' },
  { id: 'natural', label: 'Naturels' },
  { id: 'fine', label: 'Fins' },
  { id: 'thin', label: 'Très fins' },
  { id: 'arch', label: 'Légèrement arqués' },
  { id: 'full', label: 'Fournis' },
  { id: 'thick', label: 'Épais' },
] as const;
export type BrowStyleId = typeof BROW_STYLES[number]['id'];
export type BrowCardStyle = Exclude<BrowStyleId, 'none'>;
export const isBrowStyle = (value: unknown): value is BrowStyleId => BROW_STYLES.some(style => style.id === value);

/** Brow colour: the hair tint by default, or one of its melanin presets. Display only. */
export const BROW_TINTS = [{ id: 'hair', label: 'Comme les cheveux' }, ...HAIR_TINTS.map(({ id, label }) => ({ id, label }))] as const;
export type BrowTint = 'hair' | HairTint;
export const isBrowTint = (value: unknown): value is BrowTint => value === 'hair' || isHairTint(value);
/** Shared by every brow material, like the hair tint: one studio renders at a time. */
const browMelanin: Melanin = { eumelanin: uniform(HAIR_TINTS[0].eumelanin), pheomelanin: uniform(HAIR_TINTS[0].pheomelanin) };
export function setBrowTint(tint: BrowTint, hair: HairTint) {
  const entry = hairTint(tint === 'hair' ? hair : tint);
  browMelanin.eumelanin.value = entry.eumelanin; browMelanin.pheomelanin.value = entry.pheomelanin;
}
const TINT_KEY = 'makeup-lab.brow-tint.v1';
export function preferredBrowTint(): BrowTint {
  try { const saved = localStorage.getItem(TINT_KEY); return isBrowTint(saved) ? saved : 'hair'; } catch { return 'hair'; }
}
export function rememberBrowTint(tint: BrowTint) {
  try { localStorage.setItem(TINT_KEY, tint); } catch { /* storage unavailable: choice stays for this session */ }
}

const PREFERENCE_KEY = 'makeup-lab.brows.v1';
export function preferredBrows(): BrowStyleId {
  try { const saved = localStorage.getItem(PREFERENCE_KEY); return isBrowStyle(saved) ? saved : 'natural'; } catch { return 'natural'; }
}
export function rememberBrows(style: BrowStyleId) {
  try { localStorage.setItem(PREFERENCE_KEY, style); } catch { /* storage unavailable: choice stays for this session */ }
}

interface BrowManifest { model: string; styles: Partial<Record<BrowCardStyle, { geometry: string; attribute: string; tangent: string; files: Record<string, { bytes: number; sha256: string }> }>> }
export interface BrowFit {
  model: string; geometrySha256: string; encoding: string;
  styles: Partial<Record<BrowCardStyle, { file: string; sha256: string; bytes: number; vertices: number; geometrySha256: string }>>;
}

/** Checks the fit of a face against its head GLB and the shared card geometry; throws on any mismatch. */
export function parseBrowFit(value: unknown, geometrySha256: string, style: BrowCardStyle, cardsSha256: string) {
  const fit = value as Partial<BrowFit> | null;
  if (!fit || fit.model !== BROWS.model || fit.encoding !== 'float32-xyz-metres') throw new Error('Sourcils incompatibles.');
  if (fit.geometrySha256 !== geometrySha256) throw new Error('Sourcils ajustés pour un autre GLB.');
  const entry = fit.styles?.[style];
  if (!entry || !new RegExp(`^${style}\\.[0-9a-f]{12}\\.bin$`).test(entry.file) || entry.bytes !== entry.vertices * 12) throw new Error('Sourcils incomplets.');
  if (entry.geometrySha256 !== cardsSha256) throw new Error('Sourcils ajustés pour d’autres cartes.');
  return entry;
}

const hex = async (bytes: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
let manifest: Promise<BrowManifest> | null = null;
async function fetchJSON(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Sourcils indisponibles (${response.status}).`);
  return response.json() as Promise<unknown>;
}

/** Cards of one style on one face, in the avatar's metres, with their own material and atlases. */
export class AvatarBrows {
  readonly root = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  private material: THREE.Material;
  constructor(readonly style: BrowCardStyle, private attribute: THREE.Texture, private tangent: THREE.Texture, readonly bytes: number) {
    this.root.name = `brows_${style}`;
    for (const tex of [attribute, tangent]) { tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8; tex.needsUpdate = true; }
    this.material = createHairMaterial(attribute, tangent, browMelanin);
  }
  add(mesh: THREE.Mesh) {
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    mesh.material = this.material; mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.raycast = () => {};
    this.root.add(mesh); this.meshes.push(mesh);
  }
  get triangles() { return this.meshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3, 0); }
  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.meshes) mesh.geometry.dispose();
    this.material.dispose(); this.attribute.dispose(); this.tangent.dispose();
  }
}

/** Loads a style fitted to the face in `faceDirectory`, after checking every file against its hash. */
export async function loadBrows(faceDirectory: string, geometrySha256: string, style: BrowCardStyle) {
  manifest ??= fetchJSON(BROWS.directory + 'manifest.json').then(value => {
    if ((value as BrowManifest).model !== BROWS.model) throw new Error('Sourcils incompatibles.');
    return value as BrowManifest;
  }).catch(error => { manifest = null; throw error; });
  const cards = (await manifest).styles[style];
  if (!cards) throw new Error('Style de sourcils absent.');
  const cardsSha256 = cards.files[cards.geometry]!.sha256;
  const fit = parseBrowFit(await fetchJSON(faceDirectory + 'brows/brows.json'), geometrySha256, style, cardsSha256);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new THREE.TextureLoader();
  const [gltf, positions, attribute, tangent] = await Promise.all([
    new GLTFLoader().loadAsync(BROWS.directory + cards.geometry),
    fetch(faceDirectory + 'brows/' + fit.file).then(response => { if (!response.ok) throw new Error(`Sourcils indisponibles (${response.status}).`); return response.arrayBuffer(); }),
    loader.loadAsync(BROWS.directory + cards.attribute), loader.loadAsync(BROWS.directory + cards.tangent)]);
  const brows = new AvatarBrows(style, attribute, tangent, cards.files[cards.geometry]!.bytes + cards.files[cards.attribute]!.bytes + cards.files[cards.tangent]!.bytes + fit.bytes);
  try {
    if (await hex(positions) !== fit.sha256) throw new Error('Sourcils modifiés.');
    const fitted = new Float32Array(positions);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    // Same traversal order as the fit script.
    gltf.scene.traverse(object => { if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh); });
    let offset = 0;
    for (const mesh of meshes) {
      const geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld), position = geometry.getAttribute('position');
      if (!geometry.getAttribute('uv') || !geometry.getAttribute('tangent')) throw new Error('Sourcils sans UV ou tangentes.');
      if (offset + position.count * 3 > fitted.length) throw new Error('Sourcils incomplets.');
      (position.array as Float32Array).set(fitted.subarray(offset, offset + position.count * 3)); position.needsUpdate = true;
      offset += position.count * 3;
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      mesh.removeFromParent(); mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1);
      brows.add(mesh);
    }
    if (offset !== fitted.length) throw new Error('Sourcils incomplets.');
    return brows;
  } catch (error) {
    gltf.scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) mesh.geometry.dispose(); });
    brows.dispose();
    throw error;
  }
}
