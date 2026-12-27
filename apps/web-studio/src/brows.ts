import { readChoice, writePreference } from './preference-store';
import { imageType, losslessImage } from './lossless-assets';
import * as THREE from 'three/webgpu';
import { attribute as attributeNode, uniform } from 'three/tsl';
import { HAIR_TINTS, hairTint, isHairTint, type HairTint } from './hair-shading';
import {
  bindBrowGel,
  createBrowMaterial,
  createBrowFiberMaterial,
  createBrowContactMaterial,
  type BrowMelanin,
  type BrowGelSource,
} from './brow-material';
import { buildBrowFibres } from './brow-fibres';

/**
 * epic-brow-cards-v1 : Epic's eyebrow cards (scripts/prepare-brow-cards.py) laid on each face by
 * scripts/prepare-brow-fit.mjs (UV0 binding on the skin, 0.25–2.5 mm above it). Le style reste hors
 * look/projet ; brow-cosmetics-v1 peut habiller ses fibres depuis les champs du look. Shaded by
 * hair-shading-v1 with the hair tint or their own; they never
 * intercept the brush (the eyelid region reaches under the brow) and cast no shadow ; brow-contact-v1
 * (brow-material.ts) assombrit seulement la peau autour de leurs racines.
 */
export const BROWS = { model: 'epic-brow-cards-v1', directory: '/assets/avatars/brows/' } as const;
// Lot 20261217 (17 décembre) : les neuf autres grooms Epic à cartes, rangés parmi les six premiers par famille.
// Les identifiants sont mémorisés (makeup-lab.brows.v1) : ne jamais en renommer un.
export const BROW_STYLES = [
  { id: 'none', label: 'Sans sourcils' },
  { id: 'natural', label: 'Naturels' },
  { id: 'fine', label: 'Fins' },
  { id: 'thin', label: 'Très fins' },
  { id: 'flat-thin', label: 'Droits fins' },
  { id: 'arch', label: 'Légèrement arqués' },
  { id: 'swept', label: 'Brossés vers le haut' },
  { id: 'full', label: 'Fournis' },
  { id: 'dense', label: 'Denses' },
  { id: 'wide', label: 'Larges' },
  { id: 'thick', label: 'Épais' },
  { id: 'flat-thick', label: 'Droits épais' },
  { id: 'messy', label: 'En bataille' },
  { id: 'unruly', label: 'Indisciplinés' },
  { id: 'scraggly', label: 'Clairsemés' },
  { id: 'slit', label: 'Avec une fente' },
] as const;
export type BrowStyleId = (typeof BROW_STYLES)[number]['id'];
export type BrowCardStyle = Exclude<BrowStyleId, 'none'>;
export const isBrowStyle = (value: unknown): value is BrowStyleId => BROW_STYLES.some(style => style.id === value);

/** Brow colour: the hair tint by default, or one of its melanin presets. Display only. */
export const BROW_TINTS = [
  { id: 'hair', label: 'Comme les cheveux' },
  ...HAIR_TINTS.map(({ id, label }) => ({ id, label })),
] as const;
export type BrowTint = 'hair' | HairTint;
export const isBrowTint = (value: unknown): value is BrowTint => value === 'hair' || isHairTint(value);
/** Shared by every brow material, like the hair tint: one studio renders at a time. */
export const browMelanin: BrowMelanin = {
  eumelanin: uniform(HAIR_TINTS[0].eumelanin),
  pheomelanin: uniform(HAIR_TINTS[0].pheomelanin),
};
export function setBrowTint(tint: BrowTint, hair: HairTint) {
  const entry = hairTint(tint === 'hair' ? hair : tint);
  browMelanin.eumelanin.value = entry.eumelanin;
  browMelanin.pheomelanin.value = entry.pheomelanin;
}
const TINT_KEY = 'makeup-lab.brow-tint.v1';
export function preferredBrowTint(): BrowTint {
  return readChoice(TINT_KEY, isBrowTint, 'hair');
}
export function rememberBrowTint(tint: BrowTint) {
  writePreference(TINT_KEY, tint);
}

const PREFERENCE_KEY = 'makeup-lab.brows.v1';
export function preferredBrows(): BrowStyleId {
  return readChoice(PREFERENCE_KEY, isBrowStyle, 'natural');
}
export function rememberBrows(style: BrowStyleId) {
  writePreference(PREFERENCE_KEY, style);
}

interface FileMetadata {
  bytes: number;
  sha256: string;
}
interface BrowCards {
  geometry: string;
  attribute: string;
  tangent: string;
  files: Record<string, FileMetadata>;
}
interface BrowManifest {
  model: string;
  version: number;
  atlasLayout: string;
  textureColorSpace: string;
  uvConvention: string;
  geometry: string;
  styles: Partial<Record<BrowCardStyle, BrowCards>>;
}
/** brow-fit-v2 : racine de chaque carte sur la peau, relief atténué, poils allongés (scripts/prepare-brow-fit.mjs --fit v2). */
export const BROW_FIT_V2 = { model: 'brow-fit-v2', rootMm: 0.05, rise: 0.5, maxMm: 1.2, lengthScale: 1.25 } as const;
/** brow-fit-v3 : même profil, mais la racine posée est la rangée de V natif minimal, celle que le coiffage tient fixe. */
export const BROW_FIT_V3 = { model: 'brow-fit-v3', rootMm: 0.05, rise: 0.5, maxMm: 1.2, lengthScale: 1.25 } as const;
export type BrowFitVersion = 'v1' | 'v2' | 'v3';
export interface BrowFit {
  model: string;
  fit?: typeof BROW_FIT_V2 | typeof BROW_FIT_V3;
  geometrySha256: string;
  encoding: string;
  styles: Partial<
    Record<BrowCardStyle, { file: string; sha256: string; bytes: number; vertices: number; geometrySha256: string }>
  >;
}

const hash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const metadata = (value: unknown): value is FileMetadata => {
  const file = value as Partial<FileMetadata> | null;
  return (
    !!file &&
    Number.isSafeInteger(file.bytes) &&
    file.bytes! > 0 &&
    file.bytes! <= 16 * 1024 * 1024 &&
    hash(file.sha256)
  );
};

/** A local, versioned atlas: reject incompatible conventions and paths before loading any resources. */
export function parseBrowManifest(value: unknown): BrowManifest {
  const result = value as Partial<BrowManifest> | null;
  if (
    !result ||
    result.model !== BROWS.model ||
    result.version !== 1 ||
    result.atlasLayout !== 'compact' ||
    result.textureColorSpace !== 'linear' ||
    result.uvConvention !== 'gltf-flipY-false' ||
    result.geometry !== 'epic-template-metres-y-up' ||
    !result.styles ||
    typeof result.styles !== 'object'
  )
    throw new Error('Sourcils incompatibles.');
  for (const [style, cards] of Object.entries(result.styles)) {
    if (
      !isBrowStyle(style) ||
      style === 'none' ||
      !cards ||
      cards.geometry !== `${style}.glb` ||
      cards.attribute !== `${style}-attribute.png` ||
      cards.tangent !== `${style}-tangent.png` ||
      !cards.files ||
      ![cards.geometry, cards.attribute, cards.tangent].every(file => metadata(cards.files[file]))
    )
      throw new Error('Cartes de sourcils incompatibles.');
  }
  return result as BrowManifest;
}

/** Checks the fit of a face against its head GLB and the shared card geometry; throws on any mismatch. */
export function parseBrowFit(value: unknown, geometrySha256: string, style: BrowCardStyle, cardsSha256: string) {
  const fit = value as Partial<BrowFit> | null;
  if (!fit || fit.model !== BROWS.model || fit.encoding !== 'float32-xyz-metres')
    throw new Error('Sourcils incompatibles.');
  if (
    fit.fit !== undefined &&
    ![BROW_FIT_V2, BROW_FIT_V3].some(known => JSON.stringify(fit.fit) === JSON.stringify(known))
  )
    throw new Error('Ajustement de sourcils inconnu.');
  if (!hash(geometrySha256) || fit.geometrySha256 !== geometrySha256)
    throw new Error('Sourcils ajustés pour un autre GLB.');
  const entry = fit.styles?.[style];
  if (
    !entry ||
    !metadata(entry) ||
    entry.file !== `${style}.${entry.sha256.slice(0, 12)}.bin` ||
    !Number.isSafeInteger(entry.vertices) ||
    entry.vertices <= 0 ||
    entry.bytes !== entry.vertices * 12
  )
    throw new Error('Sourcils incomplets.');
  if (!hash(cardsSha256) || entry.geometrySha256 !== cardsSha256)
    throw new Error('Sourcils ajustés pour d’autres cartes.');
  return entry;
}

const hex = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
let manifest: Promise<BrowManifest> | null = null;
async function fetchJSON(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Sourcils indisponibles (${response.status}).`);
  return response.json() as Promise<unknown>;
}

async function fetchBrowFit(faceDirectory: string, version: BrowFitVersion) {
  if (version !== 'v1') {
    // Le serveur de développement renvoie la page HTML (200) pour un fichier absent : seul un JSON compte.
    const response = await fetch(faceDirectory + `brows/brows.${version}.json`, {
      headers: { Accept: 'application/json' },
    });
    const json = response.headers.get('content-type')?.includes('json');
    if (response.ok && json) return response.json() as Promise<unknown>;
    if (response.ok || response.status === 404) return fetchJSON(faceDirectory + 'brows/brows.json');
    throw new Error(`Sourcils indisponibles (${response.status}).`);
  }
  return fetchJSON(faceDirectory + 'brows/brows.json');
}

/** Validate the exact bytes before handing them to GLTFLoader or the image decoder. */
export async function verifyBrowBytes(bytes: ArrayBuffer, expected: FileMetadata) {
  if (!metadata(expected) || bytes.byteLength !== expected.bytes || (await hex(bytes)) !== expected.sha256)
    throw new Error('Sourcils modifiés ou incomplets.');
  return bytes;
}
async function fetchBytes(url: string, expected: FileMetadata) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Sourcils indisponibles (${response.status}).`);
  return verifyBrowBytes(await response.arrayBuffer(), expected);
}
const fetchImage = async (url: string, expected: FileMetadata) =>
  (await losslessImage(url, expected)) ?? fetchBytes(url, expected);
function decodeTexture(bytes: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([bytes], { type: imageType(bytes) }));
  return new Promise<THREE.Texture>((resolve, reject) => {
    let texture: THREE.Texture | undefined;
    texture = new THREE.TextureLoader().load(url, resolve, undefined, error => {
      texture?.dispose();
      reject(error);
    });
  }).finally(() => URL.revokeObjectURL(url));
}
function disposeScene(scene: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

/** Cards of one style on one face, in the avatar's metres, with their own material and atlases. */
export class AvatarBrows {
  readonly root = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  readonly fiberMeshes: THREE.Mesh[] = [];
  private fiberMaterial: ReturnType<typeof createBrowMaterial> | null = null;
  private material: ReturnType<typeof createBrowMaterial>;
  private contactMaterial: THREE.MeshBasicNodeMaterial;
  private disposed = false;
  constructor(
    readonly style: BrowCardStyle,
    private attribute: THREE.Texture,
    private tangent: THREE.Texture,
    readonly bytes: number,
  ) {
    this.root.name = `brows_${style}`;
    for (const tex of [attribute, tangent]) {
      tex.flipY = false;
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
    }
    this.material = createBrowMaterial(attribute, tangent, browMelanin);
    this.contactMaterial = createBrowContactMaterial(attribute, tangent);
  }
  /** brow-contact-v1 : ombre de contact enfant de la carte, mêmes géométrie et morphs, hors ombres, picking et pré-passe. */
  private addContact(mesh: THREE.Mesh) {
    const contact = new THREE.Mesh(mesh.geometry, this.contactMaterial);
    contact.name = `${mesh.name || 'brow'}_contact`;
    Object.defineProperty(contact, 'morphTargetInfluences', { get: () => mesh.morphTargetInfluences });
    Object.defineProperty(contact, 'morphTargetDictionary', { get: () => mesh.morphTargetDictionary });
    contact.castShadow = false;
    contact.receiveShadow = false;
    contact.raycast = () => {};
    contact.frustumCulled = mesh.frustumCulled;
    contact.renderOrder = 1;
    contact.userData.skipAOPrepass = true;
    mesh.add(contact);
  }
  add(mesh: THREE.Mesh) {
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    mesh.material = this.material;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    this.root.add(mesh);
    this.meshes.push(mesh);
    this.addContact(mesh);
  }
  get triangles() {
    return [...this.meshes, ...this.fiberMeshes]
      .filter(mesh => mesh.visible)
      .reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3, 0);
  }
  prepareFibres() {
    if (this.fiberMaterial) return;
    this.fiberMaterial = createBrowFiberMaterial(this.attribute, this.tangent, browMelanin);
    for (const source of this.meshes) {
      const mesh = new THREE.Mesh(buildBrowFibres(source), this.fiberMaterial);
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      this.root.add(mesh);
      this.fiberMeshes.push(mesh);
      this.addContact(mesh);
    }
  }
  setIndividual(enabled: boolean) {
    for (const mesh of this.meshes) mesh.visible = !enabled;
    for (const mesh of this.fiberMeshes) mesh.visible = enabled;
  }
  setGel(source: BrowGelSource | null) {
    if (source && this.meshes.some(mesh => !mesh.geometry.getAttribute('browCanonicalUV')))
      throw new Error('Sourcils sans UV de maquillage.');
    // brow-mapping-v2 : le gel se lit au point de la bande le plus proche (browCosmeticUV) ; un maillage lié par
    // l'ancienne correspondance garde browCanonicalUV.
    const name = this.meshes.every(mesh => mesh.geometry.getAttribute('browCosmeticUV'))
      ? 'browCosmeticUV'
      : 'browCanonicalUV';
    bindBrowGel(
      this.material,
      this.attribute,
      this.tangent,
      browMelanin,
      source ? source(attributeNode(name, 'vec2')) : null,
    );
    if (this.fiberMaterial)
      bindBrowGel(
        this.fiberMaterial,
        this.attribute,
        this.tangent,
        browMelanin,
        source ? source(attributeNode(name, 'vec2')) : null,
      );
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const mesh of this.meshes) mesh.geometry.dispose();
    for (const mesh of this.fiberMeshes) mesh.geometry.dispose();
    this.fiberMaterial?.dispose();
    this.contactMaterial.dispose();
    this.material.dispose();
    this.attribute.dispose();
    this.tangent.dispose();
  }
}

/** Loads a style fitted to the face in `faceDirectory`, after checking every file against its hash. */
export async function loadBrows(
  faceDirectory: string,
  geometrySha256: string,
  style: BrowCardStyle,
  fitVersion: BrowFitVersion = 'v3',
) {
  if (!isBrowStyle(style) || String(style) === 'none') throw new Error('Style de sourcils absent.');
  manifest ??= fetchJSON(BROWS.directory + 'manifest.json')
    .then(parseBrowManifest)
    .catch(error => {
      manifest = null;
      throw error;
    });
  const cards = (await manifest).styles[style];
  if (!cards) throw new Error('Style de sourcils absent.');
  const cardsSha256 = cards.files[cards.geometry]!.sha256;
  // brow-fit-v3 par défaut ; un visage sans ce fichier garde l'ajustement v1, conservé pour comparaison.
  const fit = parseBrowFit(await fetchBrowFit(faceDirectory, fitVersion), geometrySha256, style, cardsSha256);
  const [geometry, positions, attributeBytes, tangentBytes] = await Promise.all([
    fetchBytes(BROWS.directory + cards.geometry, cards.files[cards.geometry]!),
    fetchBytes(faceDirectory + 'brows/' + fit.file, fit),
    fetchImage(BROWS.directory + cards.attribute, cards.files[cards.attribute]!),
    fetchImage(BROWS.directory + cards.tangent, cards.files[cards.tangent]!),
  ]);
  const fitted = new Float32Array(positions);
  if (!fitted.every(Number.isFinite)) throw new Error('Positions de sourcils invalides.');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  // All results settle before cleanup, so a late successful decode cannot leak after another rejects.
  const [sceneResult, attributeResult, tangentResult] = await Promise.allSettled([
    new GLTFLoader().parseAsync(geometry, ''),
    decodeTexture(attributeBytes),
    decodeTexture(tangentBytes),
  ]);
  if (
    sceneResult.status === 'rejected' ||
    attributeResult.status === 'rejected' ||
    tangentResult.status === 'rejected'
  ) {
    if (sceneResult.status === 'fulfilled') disposeScene(sceneResult.value.scene);
    if (attributeResult.status === 'fulfilled') attributeResult.value.dispose();
    if (tangentResult.status === 'fulfilled') tangentResult.value.dispose();
    throw new Error('Décodage des sourcils impossible.');
  }
  const gltf = sceneResult.value,
    attribute = attributeResult.value,
    tangent = tangentResult.value;
  let brows: AvatarBrows | null = null;
  try {
    brows = new AvatarBrows(
      style,
      attribute,
      tangent,
      geometry.byteLength + positions.byteLength + attributeBytes.byteLength + tangentBytes.byteLength,
    );
    const meshes: THREE.Mesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    // Same traversal order as the fit script.
    gltf.scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    let offset = 0;
    for (const mesh of meshes) {
      const geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld),
        position = geometry.getAttribute('position');
      if (
        !(position.array instanceof Float32Array) ||
        position.itemSize !== 3 ||
        !geometry.getAttribute('normal') ||
        !geometry.getAttribute('uv') ||
        !geometry.getAttribute('tangent')
      )
        throw new Error('Sourcils sans UV ou tangentes.');
      if (offset + position.count * 3 > fitted.length) throw new Error('Sourcils incomplets.');
      (position.array as Float32Array).set(fitted.subarray(offset, offset + position.count * 3));
      position.needsUpdate = true;
      offset += position.count * 3;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      mesh.removeFromParent();
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      brows.add(mesh);
    }
    if (offset !== fitted.length) throw new Error('Sourcils incomplets.');
    return brows;
  } catch (error) {
    disposeScene(gltf.scene);
    if (brows) brows.dispose();
    else {
      attribute.dispose();
      tangent.dispose();
    }
    throw error;
  }
}
