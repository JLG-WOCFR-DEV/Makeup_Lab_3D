import { readChoice, writePreference } from './preference-store';
import * as THREE from 'three/webgpu';
import {
  abs,
  dFdx,
  dFdy,
  float,
  fract,
  fwidth,
  length,
  max,
  mix,
  screenCoordinate,
  select,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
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
  halfWidth: 1.1,
  feather: 0.6,
  /** Période des tirets en pixels CSS : tiret sombre, vide, tiret clair, vide. */
  period: 12,
  /** Au-delà de ce pas d'UV par pixel, deux fragments voisins lisent deux îlots différents : pas de trait. */
  seamUV: 0.05,
  /**
   * Pente maximale du champ, en texels par texel. Une vraie limite monte de 1 par texel ; en mode « toutes les
   * zones », le signe s'inverse aussi à l'intérieur d'une zone bordée de codes plus petits et plus grands, par un
   * saut d'au moins 2 : ce saut n'est pas une limite et n'est pas tracé.
   */
  lipschitz: 1.6,
  /** Couleurs linéaires des tirets : limite (sombre/clair), zones d'usage (rose du curseur #8b4056 / clair). */
  dark: [0.012, 0.008, 0.011] as const,
  light: [0.92, 0.88, 0.82] as const,
  usual: [0.258, 0.05, 0.092] as const,
} as const;

export type ZoneOutlineMode = 'off' | 'product' | 'all';
export const ZONE_OUTLINE_MODES: readonly { id: ZoneOutlineMode; label: string; hint: string }[] = [
  { id: 'off', label: 'Désactivées', hint: 'aucun contour sur le visage' },
  {
    id: 'product',
    label: 'Zones du produit en main',
    hint: 'les pointillés noirs et blancs marquent la limite que le produit choisi ne franchit pas, les pointillés roses ses zones d’usage (paupières pour un fard, joues pour un blush) ; au mascara, les cils en tirets ; rien n’est tracé sans pinceau en main',
  },
  {
    id: 'all',
    label: 'Toutes les zones',
    hint: 'les pointillés séparent toutes les zones du visage ; survolez-en une pour lire son nom',
  },
];
export const isZoneOutlineMode = (value: unknown): value is ZoneOutlineMode =>
  ZONE_OUTLINE_MODES.some(mode => mode.id === value);

const KEY = 'makeup-lab.zone-outlines.v1';
/** Préférence locale, hors MakeupLook et hors projet ; désactivée par défaut. */
export function preferredZoneOutlines(): ZoneOutlineMode {
  return readChoice(KEY, isZoneOutlineMode, 'off');
}
export function rememberZoneOutlines(mode: ZoneOutlineMode) {
  writePreference(KEY, mode);
}

/**
 * Classe de chaque texel : -1 hors de toute zone (neutre). « all » : le code de zone. « product » : 0 interdit,
 * 1 autorisé, 2 autorisé et zone d'usage du produit (`primaryRegions`).
 */
export function zoneClasses(
  mask: Uint8Array,
  size: number,
  mode: Exclude<ZoneOutlineMode, 'off'>,
  product?: CosmeticProduct | null,
  target = 'all',
): Int8Array {
  const classes = new Int8Array(size * size);
  if (mode === 'all') {
    for (let i = 0; i < classes.length; i++) classes[i] = mask[i] ? mask[i]! : -1;
    return classes;
  }
  const allowed = new Uint8Array(256),
    usual = product ? primaryRegions(product) : [];
  REGION_IDS.forEach((region, index) => {
    if (product && allowsPaintRegion(product, region as FaceRegion))
      allowed[index + 1] = usual.includes(region as FaceRegion) ? 2 : 1;
  });
  const bits = faceTarget(target).bits,
    cells = bits ? subzoneCells({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask }) : null;
  for (let i = 0; i < classes.length; i++) {
    const code = mask[i]!;
    classes[i] = !code ? -1 : allowed[code] && (!cells || cells[i]! & bits) ? allowed[code]! : 0;
  }
  return classes;
}

/** Les deux champs tracés : limite (classes séparées) et, en mode produit, contour des zones d'usage. */
export function zoneFields(
  classes: Int8Array,
  size: number,
  mode: Exclude<ZoneOutlineMode, 'off'>,
  reach: number = ZONE_OUTLINES.reach,
) {
  if (mode === 'all') return { limit: signedZoneField(classes, size, reach), usual: null };
  const n = classes.length,
    limit = new Int8Array(n),
    usual = new Int8Array(n);
  let hasUsual = false;
  for (let i = 0; i < n; i++) {
    const c = classes[i]!;
    if (c < 0) {
      limit[i] = -1;
      usual[i] = -1;
    } else if (c === 2) {
      limit[i] = 1;
      usual[i] = 1;
      hasUsual = true;
    } else {
      limit[i] = c > 0 ? 1 : 0;
      usual[i] = 0;
    }
  }
  return { limit: signedZoneField(limit, size, reach), usual: hasUsual ? signedZoneField(usual, size, reach) : null };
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
  const n = classes.length,
    best = new Float32Array(n);
  // Une frontière est à demi-texel : zéro peut donc indiquer une cellule encore intacte.
  const touched: number[] = [];
  const r = Math.ceil(reach);
  const splat = (mx: number, my: number, a: number, b: number) => {
    const x0 = Math.max(0, Math.ceil(mx - r)),
      x1 = Math.min(size - 1, Math.floor(mx + r));
    const y0 = Math.max(0, Math.ceil(my - r)),
      y1 = Math.min(size - 1, Math.floor(my + r));
    for (let y = y0; y <= y1; y++) {
      const yOff = y * size,
        dy = y - my,
        dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const i = yOff + x,
          c = classes[i]!;
        if (c !== a && c !== b) continue;
        const dx = x - mx,
          d = dx * dx + dy2;
        const old = best[i]!;
        if (old === 0) touched.push(i);
        if (old === 0 || d < Math.abs(old)) best[i] = c > (c === a ? b : a) ? d : -d;
      }
    }
  };
  // 0 = neutre, 1 = en attente, 2 = valeur disponible pour la vague suivante.
  const state = new Uint8Array(n);
  let wave: number[] = [];
  const source = new DataView(classes.buffer, classes.byteOffset, classes.byteLength);
  const availability = new DataView(state.buffer);
  const classSignBits = 0x80808080;
  for (let y = 0; y < size; y++) {
    const yOff = y * size,
      hasNextRow = y + 1 < size;
    for (let x = 0; x < size; x++) {
      const i = yOff + x,
        c = classes[i]!;
      // Deux lectures décalées égales garantissent cinq classes consécutives identiques.
      // Si le dessous est identique aussi, ces quatre cellules ne portent aucune frontière.
      // Pour du neutre, vérifier en plus la gauche et le signe des quatre voisins du dessus.
      if (x > 0 && x + 4 < size && y > 0 && hasNextRow) {
        const block = source.getUint32(i, true);
        if (
          block === source.getUint32(i + 1, true) &&
          block === source.getUint32(i + size, true) &&
          (c >= 0 || (classes[i - 1]! < 0 && ((block ^ source.getUint32(i - size, true)) & classSignBits) === 0))
        ) {
          if (c >= 0) availability.setUint32(i, 0x02020202, true);
          x += 3;
          continue;
        }
      }
      if (c < 0) {
        if (
          r > 0 &&
          ((x > 0 && classes[i - 1]! >= 0) ||
            (x + 1 < size && classes[i + 1]! >= 0) ||
            (y > 0 && classes[i - size]! >= 0) ||
            (hasNextRow && classes[i + size]! >= 0))
        ) {
          wave.push(i);
          state[i] = 1;
        }
        continue;
      }
      state[i] = 2;
      if (x + 1 < size) {
        const nb = classes[i + 1]!;
        if (nb >= 0 && nb !== c) splat(x + 0.5, y, c, nb);
      }
      if (hasNextRow) {
        const nb = classes[i + size]!;
        if (nb >= 0 && nb !== c) splat(x, y + 0.5, c, nb);
      }
    }
  }
  const field = new Float32Array(n).fill(reach);
  for (const i of touched) {
    const squared = best[i]!;
    const distance = Math.min(reach, Math.sqrt(Math.abs(squared)));
    field[i] = squared < 0 ? -distance : distance;
  }
  if (wave.length) {
    for (let pass = 0; pass < r && wave.length; pass++) {
      const values = new Float32Array(wave.length);
      for (let k = 0; k < wave.length; k++) {
        const i = wave[k]!,
          x = i % size,
          y = (i - x) / size;
        let value = NaN;
        if (x > 0 && state[i - 1] === 2) value = field[i - 1]!;
        else if (x + 1 < size && state[i + 1] === 2) value = field[i + 1]!;
        else if (y > 0 && state[i - size] === 2) value = field[i - size]!;
        else if (y + 1 < size && state[i + size] === 2) value = field[i + size]!;
        values[k] = value;
      }
      for (let k = 0; k < wave.length; k++) {
        const i = wave[k]!;
        field[i] = values[k]!;
        state[i] = 2;
      }
      if (pass + 1 >= r) break;
      const next: number[] = [];
      for (let k = 0; k < wave.length; k++) {
        const i = wave[k]!,
          x = i % size,
          y = (i - x) / size;
        if (x > 0) {
          const j = i - 1;
          if (state[j] === 0) {
            state[j] = 1;
            next.push(j);
          }
        }
        if (x + 1 < size) {
          const j = i + 1;
          if (state[j] === 0) {
            state[j] = 1;
            next.push(j);
          }
        }
        if (y > 0) {
          const j = i - size;
          if (state[j] === 0) {
            state[j] = 1;
            next.push(j);
          }
        }
        if (y + 1 < size) {
          const j = i + size;
          if (state[j] === 0) {
            state[j] = 1;
            next.push(j);
          }
        }
      }
      wave = next;
    }
  }
  return field;
}

/** Nombre maximal de textures de contours gardées en cache LRU (uniquement lorsque les contours ont été activés). */
export const ZONE_OUTLINES_CACHE_LIMIT = 12;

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
  private cache = new Map<string, Uint16Array>();
  constructor(
    readonly size: number,
    private readonly cacheLimit = ZONE_OUTLINES_CACHE_LIMIT,
  ) {
    const data = new Uint16Array(size * size * 2).fill(DataUtils.toHalfFloat(ZONE_OUTLINES.reach));
    // R : limite ; G : zones d'usage du produit (saturé quand il n'y en a pas).
    this.texture = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType);
    // Lignes retournées à l'écriture : flipY reste à false (sûr pour les textures flottantes sur les deux moteurs).
    this.texture.flipY = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }
  /** Remplit le champ si la clé a changé (avec cache LRU par clé) ; renvoie true si la texture a été réécrite. */
  update(key: string, fields: () => { limit: Float32Array; usual: Float32Array | null }) {
    if (key === this.key) return false;
    this.key = key;
    const data = this.texture.image.data as Uint16Array;
    const cached = this.cache.get(key);
    if (cached) {
      // Rafraîchit la priorité LRU puis recopie le tampon half-float sans recalculer les champs.
      this.cache.delete(key);
      this.cache.set(key, cached);
      data.set(cached);
      this.texture.needsUpdate = true;
      return true;
    }
    const { limit, usual } = fields(),
      size = this.size,
      far = DataUtils.toHalfFloat(ZONE_OUTLINES.reach);
    for (let y = 0; y < size; y++) {
      const target = (size - 1 - y) * size,
        source = y * size;
      for (let x = 0; x < size; x++) {
        data[(target + x) * 2] = DataUtils.toHalfFloat(limit[source + x]!);
        data[(target + x) * 2 + 1] = usual ? DataUtils.toHalfFloat(usual[source + x]!) : far;
      }
    }
    if (this.cacheLimit > 0) {
      if (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, data.slice());
    }
    this.texture.needsUpdate = true;
    return true;
  }
  /** Poids du trait (0…1) et couleur du tiret au fragment, pour les coordonnées de peinture données. */
  private stroke(
    coordinates: THREE.Node<'vec2'>,
    sd: THREE.Node<'float'>,
    light: readonly number[],
    dark: readonly number[],
  ) {
    const { reach, halfWidth, feather, period, seamUV } = ZONE_OUTLINES;
    const gradient = vec2(dFdx(sd), dFdy(sd));
    const ratio = max(this.pixelRatio, float(1e-3));
    // Distance à la limite en pixels CSS : distance en texels / texels par pixel.
    const distance = abs(sd)
      .div(max(length(gradient), float(1e-5)))
      .div(ratio);
    const inside = coordinates.x
      .greaterThanEqual(0)
      .and(coordinates.x.lessThanEqual(1))
      .and(coordinates.y.greaterThanEqual(0))
      .and(coordinates.y.lessThanEqual(1))
      .and(abs(sd).lessThan(reach - 0.25))
      .and(length(fwidth(coordinates)).lessThan(seamUV))
      .and(
        length(gradient)
          .div(max(max(length(dFdx(coordinates)), length(dFdy(coordinates))).mul(this.size), float(1e-6)))
          .lessThan(ZONE_OUTLINES.lipschitz),
      );
    const line = float(1).sub(smoothstep(float(halfWidth - feather), float(halfWidth + feather), distance));
    // Tirets le long de l'axe d'écran le plus proche de la limite : taille constante à l'écran.
    const along = select(abs(gradient.y).greaterThan(abs(gradient.x)), screenCoordinate.x, screenCoordinate.y)
      .div(ratio)
      .div(period);
    const phase = fract(along);
    const soft = float(1 / period);
    const dash = (from: number, to: number) =>
      smoothstep(float(from), float(from).add(soft), phase).mul(
        float(1).sub(smoothstep(float(to).sub(soft), float(to), phase)),
      );
    const darkDash = dash(0, 0.38),
      lightDash = dash(0.5, 0.88);
    const weight = select(inside, line, float(0)).mul(darkDash.add(lightDash));
    return { weight, color: mix(vec3(...light), vec3(...dark), darkDash) };
  }
  /**
   * Surimpression de la peau : même géométrie (positions, morphs, UV), matériau sans lumière, transparent, sans
   * écriture de profondeur ni picking, hors ombres et pré-passe d'occlusion. Recréée seulement si la peau change.
   */
  attach(skin: THREE.Mesh, coordinates: THREE.Node<'vec2'>) {
    if (this.overlay?.parent === skin && this.overlay.geometry === skin.geometry && this.coordinates === coordinates)
      return this.overlay;
    this.detach();
    const field = texture(this.texture, coordinates);
    const usual = this.stroke(coordinates, field.g, ZONE_OUTLINES.light, ZONE_OUTLINES.usual);
    const limit = this.stroke(coordinates, field.r, ZONE_OUTLINES.light, ZONE_OUTLINES.dark);
    // Limite par-dessus les zones d'usage (opérateur « over ») : là où elles coïncident, la limite reste lisible.
    const alpha = limit.weight.add(usual.weight.mul(float(1).sub(limit.weight)));
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: (skin.material as THREE.Material).side,
    });
    material.colorNode = limit.color
      .mul(limit.weight)
      .add(usual.color.mul(usual.weight).mul(float(1).sub(limit.weight)))
      .div(max(alpha, float(1e-4)));
    material.opacityNode = alpha;
    material.name = ZONE_OUTLINES.model;
    const overlay = new THREE.Mesh(skin.geometry, material);
    overlay.name = ZONE_OUTLINES.model;
    overlay.renderOrder = 5;
    overlay.frustumCulled = false;
    overlay.castShadow = overlay.receiveShadow = false;
    overlay.userData.skipAOPrepass = true;
    overlay.raycast = () => {};
    overlay.morphTargetInfluences = skin.morphTargetInfluences;
    overlay.morphTargetDictionary = skin.morphTargetDictionary;
    skin.add(overlay);
    this.overlay = overlay;
    this.coordinates = coordinates;
    return overlay;
  }
  /** Visibilité de la surimpression ; les poids des morphs restent ceux de la peau (même tableau). */
  show(visible: boolean) {
    if (!this.overlay) return;
    this.overlay.visible = visible;
    const skin = this.overlay.parent as THREE.Mesh | null;
    if (skin && this.overlay.morphTargetInfluences !== skin.morphTargetInfluences) {
      this.overlay.morphTargetInfluences = skin.morphTargetInfluences;
      this.overlay.morphTargetDictionary = skin.morphTargetDictionary;
    }
  }
  detach() {
    if (!this.overlay) return;
    this.overlay.removeFromParent();
    this.overlay.material.dispose();
    this.overlay = null;
    this.coordinates = null;
  }
  /** Brins de cils en tirets d'écran, quand le produit en main les maquille (mascara). */
  outlineLashes(color: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
    const period = ZONE_OUTLINES.period * 0.75,
      ratio = max(this.pixelRatio, float(1e-3));
    const phase = fract(screenCoordinate.x.add(screenCoordinate.y).div(ratio).div(period));
    const dark = smoothstep(float(0.05), float(0.12), phase).mul(
      float(1).sub(smoothstep(float(0.38), float(0.45), phase)),
    );
    const light = smoothstep(float(0.55), float(0.62), phase).mul(
      float(1).sub(smoothstep(float(0.88), float(0.95), phase)),
    );
    const ink = mix(vec3(...ZONE_OUTLINES.light), vec3(...ZONE_OUTLINES.usual), dark);
    return mix(color, ink, dark.add(light).mul(0.7).mul(this.lashes).mul(this.visible));
  }
  dispose() {
    this.cache.clear();
    this.detach();
    this.texture.dispose();
  }
}

/** Le produit en main maquille-t-il les cils ? */
export const productPaintsLashes = (product: CosmeticProduct | null | undefined) =>
  !!product && (allowsPaintRegion(product, 'rightEyelashes') || allowsPaintRegion(product, 'leftEyelashes'));
