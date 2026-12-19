import * as THREE from 'three/webgpu';

/**
 * avatar-tshirt-v1 : t-shirt col rond posé sur le buste du MetaHuman.
 *
 * Construit depuis la peau neutre (repère natif, centimètres) : les triangles sous l'encolure sont recopiés puis
 * gonflés le long de leur normale, plus amples vers le bas. Aucun attribut ni texture n'est ajouté à la peau ; le
 * vêtement suit la morphologie et se libère avec l'avatar (enfant de sa racine). Réglage de rendu, hors look et hors
 * projet : option absente = buste nu, le rendu historique des bancs.
 */
export const AVATAR_TSHIRT = {
  model: 'avatar-tshirt-v1',
  /** Encolure, en centimètres du repère natif de MakeupNeutral ; `tshirtFit` la recale sur les autres bustes. */
  neckHalfWidth: 6.2,
  shoulderFrom: 7.4,
  backLine: 146.6,
  frontDip: 3.6,
  shoulderLine: 148.5,
  /** Épaisseur au col, puis surplus d'aisance au bas du buste (cm). */
  thickness: 0.3,
  ease: 0.45,
  easeFrom: 141,
  easeTo: 133,
  color: 0xe9e5de,
  /**
   * Points de l'encolure neutre, lus par UV0 : les neuf visages partagent ces UV, pas leur taille (le cou va de −9 à
   * +8 cm autour du neutre). Avant, arrière, puis les deux côtés.
   */
  landmarks: [
    { u: 0.5, v: 0.873102, x: 0, y: 143.5924 },
    { u: 0.002848, v: 0.898414, x: 0, y: 146.1522 },
    { u: 0.801393, v: 0.855405, x: 6.499, y: 146.6134 },
    { u: 0.18585, v: 0.853127, x: -6.4881, y: 146.8537 },
  ],
} as const;
export type TshirtModel = typeof AVATAR_TSHIRT.model | 'off';
/** Décalage vertical (cm) et largeur relative du cou par rapport à MakeupNeutral. */
export interface TshirtFit {
  dy: number;
  width: number;
}
export const NEUTRAL_TSHIRT_FIT: TshirtFit = { dy: 0, width: 1 };

/** Hauteur de l'encolure au-dessus de laquelle la peau reste nue. */
export function tshirtNeckline(x: number, z: number, fit: TshirtFit = NEUTRAL_TSHIRT_FIT) {
  const t = AVATAR_TSHIRT,
    neutralX = x / fit.width;
  const side = THREE.MathUtils.smoothstep(Math.abs(neutralX), t.neckHalfWidth, t.shoulderFrom);
  const front = THREE.MathUtils.clamp(z / 7, 0, 1);
  const across = 1 - Math.min(1, (neutralX / t.neckHalfWidth) ** 2);
  const collar = t.backLine - t.frontDip * front * Math.sqrt(Math.max(0, across));
  return collar + (t.shoulderLine - collar) * side + fit.dy;
}
/** Point de la peau (repère natif, centimètres) caché par le vêtement. */
export const tshirtCovers = (x: number, y: number, z: number, fit?: TshirtFit) => y < tshirtNeckline(x, z, fit);

type Positions = ArrayLike<number>;
export function tshirtFit(uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, rest: Positions): TshirtFit {
  let dy = 0,
    wide = 0,
    neutralWide = 0;
  for (const mark of AVATAR_TSHIRT.landmarks) {
    let best = -1,
      distance = Infinity;
    for (let i = 0; i < uv.count; i++) {
      const d = (uv.getX(i) - mark.u) ** 2 + (uv.getY(i) - mark.v) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
    // Une autre topologie n'a pas ces repères : encolure neutre, sans recalage.
    if (best < 0 || distance > 1e-6) return NEUTRAL_TSHIRT_FIT;
    dy += (rest[best * 3 + 1]! - mark.y) / AVATAR_TSHIRT.landmarks.length;
    wide += Math.abs(mark.x && rest[best * 3]!);
    neutralWide += Math.abs(mark.x);
  }
  return { dy, width: wide / neutralWide };
}

/** `rest` : positions et normales neutres quand la peau affichée est déjà déformée par la morphologie. */
export function createTshirt(skin: THREE.Mesh, rest?: { position: Positions; normal: Positions }): THREE.Mesh | null {
  const g = skin.geometry,
    position = rest?.position ?? g.getAttribute('position')?.array,
    normal = rest?.normal ?? g.getAttribute('normal')?.array,
    uv = g.getAttribute('uv'),
    index = g.getIndex();
  if (!position || !normal || !uv || !index) return null;
  const t = AVATAR_TSHIRT,
    fit = tshirtFit(uv, position),
    count = position.length / 3;
  const X = (v: number) => position[v * 3]!,
    Y = (v: number) => position[v * 3 + 1]!,
    Z = (v: number) => position[v * 3 + 2]!;
  const cloth = new Uint8Array(count);
  for (let i = 0; i < count; i++) cloth[i] = Number(tshirtCovers(X(i), Y(i), Z(i), fit));
  const remap = new Int32Array(count).fill(-1);
  const kept: number[] = [];
  const triangles: number[] = [];
  /** Voisin habillé de chaque sommet nu gardé : l'ourlet se pose sur l'arête qui traverse l'encolure. */
  const below = new Int32Array(count).fill(-1);
  for (let f = 0; f < index.count; f += 3) {
    const a = index.getX(f),
      b = index.getX(f + 1),
      c = index.getX(f + 2);
    // Un triangle qui chevauche l'encolure est gardé : ses sommets nus sont rabattus sur la ligne (ourlet net).
    if (!cloth[a] && !cloth[b] && !cloth[c]) continue;
    for (const v of [a, b, c]) if (!cloth[v] && below[v]! < 0) below[v] = cloth[a] ? a : cloth[b] ? b : c;
    for (const v of [a, b, c]) {
      if (remap[v]! < 0) {
        remap[v] = kept.length;
        kept.push(v);
      }
      triangles.push(remap[v]!);
    }
  }
  if (!triangles.length) return null;
  // Les sommets de la peau sont dédoublés aux coutures d'UV : la normale lissée par position évite les fentes.
  const key = (v: number) => `${Math.round(X(v) * 1000)},${Math.round(Y(v) * 1000)},${Math.round(Z(v) * 1000)}`;
  const shared = new Map<string, THREE.Vector3>();
  for (const v of kept) {
    const k = key(v);
    const n = shared.get(k) ?? new THREE.Vector3();
    n.x += normal[v * 3]!;
    n.y += normal[v * 3 + 1]!;
    n.z += normal[v * 3 + 2]!;
    shared.set(k, n);
  }
  const positions = new Float32Array(kept.length * 3);
  kept.forEach((v, i) => {
    const n = shared.get(key(v))!.clone().normalize();
    let x = X(v),
      y = Y(v),
      z = Z(v);
    if (!cloth[v]) {
      const w = below[v]!;
      const lineTop = y - tshirtNeckline(x, z, fit),
        lineLow = Y(w) - tshirtNeckline(X(w), Z(w), fit);
      const k = lineTop - lineLow > 1e-6 ? lineTop / (lineTop - lineLow) : 1;
      x += (X(w) - x) * k;
      y += (Y(w) - y) * k;
      z += (Z(w) - z) * k;
    }
    const offset = t.thickness + t.ease * THREE.MathUtils.smoothstep(t.easeFrom + fit.dy - y, 0, t.easeFrom - t.easeTo);
    positions[i * 3] = x + n.x * offset;
    positions[i * 3 + 1] = y + n.y * offset;
    positions[i * 3 + 2] = z + n.z * offset;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const material = new THREE.MeshPhysicalNodeMaterial({
    color: t.color,
    roughness: 0.92,
    metalness: 0,
    sheen: 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(0xffffff),
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'MakeupNeutral_tshirt';
  mesh.position.copy(skin.position);
  mesh.quaternion.copy(skin.quaternion);
  mesh.scale.copy(skin.scale);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  // Ni maquillable ni lu par les lancers de rayon : le studio refuse lui-même la peau cachée (`tshirtCovers`).
  mesh.raycast = () => {};
  // L'occlusion lue sous le vêtement est celle de la peau, 3 à 7 mm derrière : un pipeline de moins au démarrage.
  mesh.userData.skipAOPrepass = true;
  mesh.userData.garment = true;
  mesh.userData.tshirtFit = fit;
  return mesh;
}
