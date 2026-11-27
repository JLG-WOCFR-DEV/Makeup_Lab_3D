import * as THREE from 'three/webgpu';
import { abs, dFdx, dFdy, float, fract, fwidth, length, max, mix, screenCoordinate, select, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { DataUtils } from 'three';
import { REGION_IDS } from '../../../packages/face-canonical/src/model';
import { allowsPaintRegion } from '../../../packages/domain/src/outer-skin';
import { faceTarget } from '../../../packages/domain/src/face-subzones';
import { subzoneCells } from '../../../packages/paint-engine/src/contact';
import { primaryRegions } from '../../../packages/domain/src/layer-allocation';
import type { CosmeticProduct, FaceRegion } from '../../../packages/domain/src';

/**
 * zone-outlines-v1 : contours pointillés des zones maquillables, affichage uniquement (aucun champ, masque,
 * UV, solveur ni format ne change). La limite suit le masque réel de l'étude ouverte : un champ de distance
 * signée, en texels de l'atlas, est dérivé du masque 1024² sur le CPU puis lu par le fragment de peau aux
 * mêmes coordonnées de peinture que la composition, par un maillage de surimpression qui partage la géométrie
 * de la peau (morphs, forme du visage) : le matériau de peau, déjà à la limite de 16 textures par fragment sur
 * le chemin CPU et en WebGL2, n'est jamais modifié. Le shader déduit la distance à l'écran du gradient du champ :
 * trait et tirets gardent leur taille en pixels quel que soit le zoom. Un changement de produit ou de mode ne
 * fait que remplir de nouveau la texture.
 */
export const ZONE_OUTLINES = {
  model: 'zone-outlines-v1',
  /** Portée du champ, en texels : au-delà, la distance est saturée et aucun trait n'est tracé. */
  reach: 8,
  /** Demi-largeur du trait et lissage, en pixels CSS. */
  halfWidth: 1.1, feather: .6,
  /** Période des tirets en pixels CSS : tiret sombre, vide, tiret clair, vide. */
  period: 12,
  /** Au-delà de ce pas d'UV par pixel, deux fragments voisins lisent deux îlots différents : pas de trait. */
  seamUV: .05,
  /**
   * Pente maximale du champ, en texels par texel. Une vraie limite monte de 1 par texel ; en mode « toutes les
   * zones », le signe s'inverse aussi à l'intérieur d'une zone bordée de codes plus petits et plus grands, par un
   * saut d'au moins 2 : ce saut n'est pas une limite et n'est pas tracé.
   */
  lipschitz: 1.6,
  /** Couleurs linéaires des tirets : limite (sombre/clair), zones d'usage (rose du curseur #8b4056 / clair). */
  dark: [.012, .008, .011] as const, light: [.92, .88, .82] as const, usual: [.258, .05, .092] as const,
} as const;

export type ZoneOutlineMode = 'off' | 'product' | 'all';
export const ZONE_OUTLINE_MODES: readonly { id: ZoneOutlineMode; label: string; hint: string }[] = [
  { id: 'off', label: 'Désactivées', hint: 'aucun contour sur le visage' },
  { id: 'product', label: 'Zones du produit en main', hint: 'les pointillés noirs et blancs marquent la limite que le produit choisi ne franchit pas, les pointillés roses ses zones d’usage (paupières pour un fard, joues pour un blush) ; au mascara, les cils en tirets ; rien n’est tracé sans pinceau en main' },
  { id: 'all', label: 'Toutes les zones', hint: 'les pointillés séparent toutes les zones du visage ; survolez-en une pour lire son nom' },
];
export const isZoneOutlineMode = (value: unknown): value is ZoneOutlineMode => ZONE_OUTLINE_MODES.some(mode => mode.id === value);

const KEY = 'makeup-lab.zone-outlines.v1';
/** Préférence locale, hors MakeupLook et hors projet ; désactivée par défaut. */
export function preferredZoneOutlines(): ZoneOutlineMode {
  try { const value = localStorage.getItem(KEY); return isZoneOutlineMode(value) ? value : 'off'; } catch { return 'off'; }
}
export function rememberZoneOutlines(mode: ZoneOutlineMode) {
  try { localStorage.setItem(KEY, mode); } catch { /* Choix conservé pour cette session. */ }
}

/**
 * Classe de chaque texel : -1 hors de toute zone (neutre). « all » : le code de zone. « product » : 0 interdit,
 * 1 autorisé, 2 autorisé et zone d'usage du produit (`primaryRegions`).
 */
export function zoneClasses(mask: Uint8Array, size: number, mode: Exclude<ZoneOutlineMode, 'off'>, product?: CosmeticProduct | null, target = 'all'): Int8Array {
  const classes = new Int8Array(size * size);
  if (mode === 'all') { for (let i = 0; i < classes.length; i++) classes[i] = mask[i] ? mask[i]! : -1; return classes; }
  const allowed = new Uint8Array(256), usual = product ? primaryRegions(product) : [];
  REGION_IDS.forEach((region, index) => { if (product && allowsPaintRegion(product, region as FaceRegion)) allowed[index + 1] = usual.includes(region as FaceRegion) ? 2 : 1; });
  const bits = faceTarget(target).bits, cells = bits ? subzoneCells({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask }) : null;
  for (let i = 0; i < classes.length; i++) {
    const code = mask[i]!;
    classes[i] = !code ? -1 : allowed[code] && (!cells || cells[i]! & bits) ? allowed[code]! : 0;
  }
  return classes;
}

/** Les deux champs tracés : limite (classes séparées) et, en mode produit, contour des zones d'usage. */
export function zoneFields(classes: Int8Array, size: number, mode: Exclude<ZoneOutlineMode, 'off'>, reach: number = ZONE_OUTLINES.reach) {
  if (mode === 'all') return { limit: signedZoneField(classes, size, reach), usual: null };
  const limit = classes.map(c => c < 0 ? -1 : c > 0 ? 1 : 0), usual = classes.map(c => c < 0 ? -1 : c === 2 ? 1 : 0);
  return { limit: signedZoneField(limit, size, reach), usual: usual.includes(1) ? signedZoneField(usual, size, reach) : null };
}

/**
 * Distance signée (texels) de chaque centre de texel à la limite la plus proche entre deux classes non neutres,
 * saturée à ±reach. La limite passe au milieu de deux texels voisins ; le signe vaut + du côté de la classe la
 * plus grande, donc l'interpolation bilinéaire s'annule sur la limite. Les texels neutres reprennent la valeur
 * de leur voisin le plus proche (dilatation), pour que le filtrage au bord d'un îlot ne crée pas de faux trait.
 * Lignes rangées comme le masque : ligne 0 en haut (v = 1).
 */
export function signedZoneField(classes: Int8Array, size: number, reach: number = ZONE_OUTLINES.reach): Float32Array {
  // Carré de la distance, racine prise une seule fois à la fin.
  const best = new Float32Array(classes.length).fill(Infinity), sign = new Int8Array(classes.length).fill(1);
  const r = Math.ceil(reach);
  const splat = (mx: number, my: number, a: number, b: number) => {
    const x0 = Math.max(0, Math.ceil(mx - r)), x1 = Math.min(size - 1, Math.floor(mx + r));
    const y0 = Math.max(0, Math.ceil(my - r)), y1 = Math.min(size - 1, Math.floor(my + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * size + x, c = classes[i]!;
      if (c !== a && c !== b) continue;
      const dx = x - mx, dy = y - my, d = dx * dx + dy * dy;
      if (d < best[i]!) { best[i] = d; sign[i] = c > (c === a ? b : a) ? 1 : -1; }
    }
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, c = classes[i]!;
    if (c < 0) continue;
    if (x + 1 < size) { const n = classes[i + 1]!; if (n >= 0 && n !== c) splat(x + .5, y, c, n); }
    if (y + 1 < size) { const n = classes[i + size]!; if (n >= 0 && n !== c) splat(x, y + .5, c, n); }
  }
  const field = new Float32Array(classes.length);
  for (let i = 0; i < field.length; i++) field[i] = classes[i]! < 0 ? NaN : sign[i]! * Math.min(reach, Math.sqrt(best[i]!));
  // Dilatation des texels neutres sur `reach` passes : valeur du premier voisin non neutre.
  let frontier: number[] = [];
  for (let i = 0; i < field.length; i++) if (Number.isNaN(field[i]!)) frontier.push(i);
  for (let pass = 0; pass < r && frontier.length; pass++) {
    const next: number[] = [], filled: [number, number][] = [];
    for (const i of frontier) {
      const x = i % size, y = (i - x) / size;
      const n = (x > 0 ? field[i - 1]! : NaN), e = (x + 1 < size ? field[i + 1]! : NaN), s = (y > 0 ? field[i - size]! : NaN), w = (y + 1 < size ? field[i + size]! : NaN);
      const value = [n, e, s, w].find(v => !Number.isNaN(v));
      if (value === undefined) next.push(i); else filled.push([i, value]);
    }
    for (const [i, value] of filled) field[i] = value;
    frontier = next;
  }
  for (const i of frontier) field[i] = reach;
  return field;
}

/** Texture du champ (RG16F, filtrée), surimpression de la peau et uniformes des cils ; libérés avec le studio. */
export class ZoneOutlines {
  readonly texture: THREE.DataTexture;
  /** 1 quand les contours sont visibles (mode actif, pinceau en main, hors comparaison avant/après). */
  readonly visible = uniform(0);
  private overlay: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private coordinates: THREE.Node<'vec2'> | null = null;
  /** 1 quand le produit en main maquille les cils : les brins reçoivent des tirets. */
  readonly lashes = uniform(0);
  readonly pixelRatio = uniform(1);
  private key = '';
  constructor(readonly size: number) {
    const data = new Uint16Array(size * size * 2).fill(DataUtils.toHalfFloat(ZONE_OUTLINES.reach));
    // R : limite ; G : zones d'usage du produit (saturé quand il n'y en a pas).
    this.texture = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType);
    // Lignes retournées à l'écriture : flipY reste à false (sûr pour les textures flottantes sur les deux moteurs).
    this.texture.flipY = false; this.texture.minFilter = THREE.LinearFilter; this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.NoColorSpace; this.texture.generateMipmaps = false; this.texture.needsUpdate = true;
  }
  /** Remplit le champ si la clé a changé ; renvoie true si la texture a été réécrite. */
  update(key: string, fields: () => { limit: Float32Array; usual: Float32Array | null }) {
    if (key === this.key) return false;
    this.key = key;
    const { limit, usual } = fields(), data = this.texture.image.data as Uint16Array, size = this.size, far = DataUtils.toHalfFloat(ZONE_OUTLINES.reach);
    for (let y = 0; y < size; y++) {
      const target = (size - 1 - y) * size, source = y * size;
      for (let x = 0; x < size; x++) {
        data[(target + x) * 2] = DataUtils.toHalfFloat(limit[source + x]!);
        data[(target + x) * 2 + 1] = usual ? DataUtils.toHalfFloat(usual[source + x]!) : far;
      }
    }
    this.texture.needsUpdate = true;
    return true;
  }
  /** Poids du trait (0…1) et couleur du tiret au fragment, pour les coordonnées de peinture données. */
  private stroke(coordinates: THREE.Node<'vec2'>, sd: THREE.Node<'float'>, light: readonly number[], dark: readonly number[]) {
    const { reach, halfWidth, feather, period, seamUV } = ZONE_OUTLINES;
    const gradient = vec2(dFdx(sd), dFdy(sd));
    const ratio = max(this.pixelRatio, float(1e-3));
    // Distance à la limite en pixels CSS : distance en texels / texels par pixel.
    const distance = abs(sd).div(max(length(gradient), float(1e-5))).div(ratio);
    const inside = coordinates.x.greaterThanEqual(0).and(coordinates.x.lessThanEqual(1)).and(coordinates.y.greaterThanEqual(0)).and(coordinates.y.lessThanEqual(1))
      .and(abs(sd).lessThan(reach - .25))
      .and(length(fwidth(coordinates)).lessThan(seamUV))
      .and(length(gradient).div(max(max(length(dFdx(coordinates)), length(dFdy(coordinates))).mul(this.size), float(1e-6))).lessThan(ZONE_OUTLINES.lipschitz));
    const line = float(1).sub(smoothstep(float(halfWidth - feather), float(halfWidth + feather), distance));
    // Tirets le long de l'axe d'écran le plus proche de la limite : taille constante à l'écran.
    const along = select(abs(gradient.y).greaterThan(abs(gradient.x)), screenCoordinate.x, screenCoordinate.y).div(ratio).div(period);
    const phase = fract(along);
    const soft = float(1 / period);
    const dash = (from: number, to: number) => smoothstep(float(from), float(from).add(soft), phase).mul(float(1).sub(smoothstep(float(to).sub(soft), float(to), phase)));
    const darkDash = dash(0, .38), lightDash = dash(.5, .88);
    const weight = select(inside, line, float(0)).mul(darkDash.add(lightDash));
    return { weight, color: mix(vec3(...light), vec3(...dark), darkDash) };
  }
  /**
   * Surimpression de la peau : même géométrie (positions, morphs, UV), matériau sans lumière, transparent, sans
   * écriture de profondeur ni picking, hors ombres et pré-passe d'occlusion. Recréée seulement si la peau change.
   */
  attach(skin: THREE.Mesh, coordinates: THREE.Node<'vec2'>) {
    if (this.overlay?.parent === skin && this.overlay.geometry === skin.geometry && this.coordinates === coordinates) return this.overlay;
    this.detach();
    const field = texture(this.texture, coordinates);
    const usual = this.stroke(coordinates, field.g, ZONE_OUTLINES.light, ZONE_OUTLINES.usual);
    const limit = this.stroke(coordinates, field.r, ZONE_OUTLINES.light, ZONE_OUTLINES.dark);
    // Limite par-dessus les zones d'usage (opérateur « over ») : là où elles coïncident, la limite reste lisible.
    const alpha = limit.weight.add(usual.weight.mul(float(1).sub(limit.weight)));
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      side: (skin.material as THREE.Material).side });
    material.colorNode = limit.color.mul(limit.weight).add(usual.color.mul(usual.weight).mul(float(1).sub(limit.weight))).div(max(alpha, float(1e-4)));
    material.opacityNode = alpha;
    material.name = ZONE_OUTLINES.model;
    const overlay = new THREE.Mesh(skin.geometry, material);
    overlay.name = ZONE_OUTLINES.model; overlay.renderOrder = 5; overlay.frustumCulled = false;
    overlay.castShadow = overlay.receiveShadow = false; overlay.userData.skipAOPrepass = true;
    overlay.raycast = () => {};
    overlay.morphTargetInfluences = skin.morphTargetInfluences; overlay.morphTargetDictionary = skin.morphTargetDictionary;
    skin.add(overlay);
    this.overlay = overlay; this.coordinates = coordinates;
    return overlay;
  }
  /** Visibilité de la surimpression ; les poids des morphs restent ceux de la peau (même tableau). */
  show(visible: boolean) {
    if (!this.overlay) return;
    this.overlay.visible = visible;
    const skin = this.overlay.parent as THREE.Mesh | null;
    if (skin && this.overlay.morphTargetInfluences !== skin.morphTargetInfluences) { this.overlay.morphTargetInfluences = skin.morphTargetInfluences; this.overlay.morphTargetDictionary = skin.morphTargetDictionary; }
  }
  detach() {
    if (!this.overlay) return;
    this.overlay.removeFromParent(); this.overlay.material.dispose();
    this.overlay = null; this.coordinates = null;
  }
  /** Brins de cils en tirets d'écran, quand le produit en main les maquille (mascara). */
  outlineLashes(color: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
    const period = ZONE_OUTLINES.period * .75, ratio = max(this.pixelRatio, float(1e-3));
    const phase = fract(screenCoordinate.x.add(screenCoordinate.y).div(ratio).div(period));
    const dark = smoothstep(float(.05), float(.12), phase).mul(float(1).sub(smoothstep(float(.38), float(.45), phase)));
    const light = smoothstep(float(.55), float(.62), phase).mul(float(1).sub(smoothstep(float(.88), float(.95), phase)));
    const ink = mix(vec3(...ZONE_OUTLINES.light), vec3(...ZONE_OUTLINES.usual), dark);
    return mix(color, ink, dark.add(light).mul(.7).mul(this.lashes).mul(this.visible));
  }
  dispose() { this.detach(); this.texture.dispose(); }
}

/** Le produit en main maquille-t-il les cils ? */
export const productPaintsLashes = (product: CosmeticProduct | null | undefined) =>
  !!product && (allowsPaintRegion(product, 'rightEyelashes') || allowsPaintRegion(product, 'leftEyelashes'));
