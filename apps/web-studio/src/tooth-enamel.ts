/**
 * tooth-enamel-v1 (OP-36) : émail des dents. Réglage de rendu, hors look et hors projet, éteint par défaut et chargé à la
 * demande. Les dents, les gencives et la langue partagent un maillage et une seule brillance ; ici, l'émail seul change :
 * - le reflet se resserre. L'indice reste celui d'origine : une dent mouillée ne renvoie pas plus de lumière, elle la
 *   renvoie plus nettement (film de salive, indice 1,33, sur un émail à 1,62 : 3 % environ de face). Le sourire ne blanchit
 *   donc pas ;
 * - le bord libre des incisives n'a pas de dentine derrière lui : il laisse voir le fond sombre de la bouche, et le bleu
 *   y est mieux renvoyé que le rouge. La couleur y baisse, elle ne monte jamais.
 * Aucune texture ajoutée : l'émail se reconnaît à sa couleur, dans les deux rangées de l'atlas. Constantes : choix visuels.
 * Les modifier exige un nouveau modèle.
 */
import * as THREE from 'three/webgpu';
import { attribute, float, materialColor, mix, smoothstep, step, uv, vec3 } from 'three/tsl';

export const TOOTH_ENAMEL = {
  model: 'tooth-enamel-v1',
  /** Rugosité de l'émail ; celle des gencives et de la langue reste à 0,4. */
  roughness: 0.2,
  base: 0.4,
  /** Vert sur rouge, en lumière linéaire : gencives et langue à 0,25, émail à 0,77. */
  white: [0.5, 0.68],
  /** Les deux rangées de dents occupent le haut de l'atlas (UV0), langue et gencives le bas. */
  row: 0.39,
  upper: 0.2,
  /** Bord translucide, en mm depuis le bord libre : plein, puis nul. */
  edge: [0.2, 1.8],
  /** Lumière gardée au bord même, par canal. */
  tint: [0.74, 0.81, 0.89],
  /** Largeur de peau dentaire où l'on cherche le bord libre, en mm : une demi-incisive. */
  near: 2.2,
  /** Demi-largeur des quatre incisives depuis le milieu, en mm : pleine, puis nulle. */
  incisors: { upper: [12.5, 15], lower: [9, 11] },
} as const;
/** Distance donnée hors des incisives : loin de tout bord. */
const FAR = 10;

/**
 * Distance au bord libre de chaque sommet, en mm, sur un visage au repos. Les deux faces d'une dent ont le même bord : on
 * le cherche dans les deux sens de l'horizontale. Points en mm, y vers le haut, z vers l'avant.
 */
export function toothEdges(points: ArrayLike<number>, uvs: ArrayLike<number>) {
  const { row, upper, near, incisors } = TOOTH_ENAMEL,
    count = uvs.length / 2,
    out = new Float32Array(count).fill(FAR);
  for (const top of [true, false]) {
    const list: number[] = [];
    for (let i = 0; i < count; i++) {
      const v = uvs[i * 2 + 1]!;
      if (v < row && v < upper === top) list.push(i);
    }
    if (!list.length) continue;
    const front = list.reduce((most, i) => Math.max(most, points[i * 3 + 2]!), -Infinity),
      // Milieu de l'arcade : elle n'est pas centrée au dixième près.
      xs = list.map(i => points[i * 3]!),
      middle = (Math.min(...xs) + Math.max(...xs)) / 2,
      [full, none] = incisors[top ? 'upper' : 'lower'],
      reach = (i: number) => Math.hypot(points[i * 3]! - middle, points[i * 3 + 2]! - front),
      teeth = list.filter(i => reach(i) < none + near),
      sign = top ? 1 : -1;
    for (const i of teeth) {
      let free = Infinity;
      for (const j of teeth)
        if (Math.hypot(points[j * 3]! - points[i * 3]!, points[j * 3 + 2]! - points[i * 3 + 2]!) < near)
          free = Math.min(free, sign * points[j * 3 + 1]!);
      const side = Math.min(1, Math.max(0, (reach(i) - full) / (none - full)));
      out[i] = Math.min(FAR, sign * points[i * 3 + 1]! - free + side * FAR);
    }
  }
  return out;
}

export interface ToothEnamel {
  colorNode: NonNullable<THREE.MeshPhysicalNodeMaterial['colorNode']>;
  roughnessNode: NonNullable<THREE.MeshPhysicalNodeMaterial['roughnessNode']>;
  /** Émail, puis bord translucide : lus par les contrôles. */
  masks: { enamel: THREE.Node<'float'>; clear: THREE.Node<'float'> };
}
/** Nœuds d'émail d'un maillage de dents ; `rest` et `millimetres` décrivent le visage neutre. */
export function toothEnamel(
  geometry: THREE.BufferGeometry,
  rest: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  millimetres: THREE.Matrix4,
): ToothEnamel {
  const uv0 = geometry.getAttribute('uv'),
    { count } = uv0,
    points = new Float32Array(count * 3),
    uvs = new Float32Array(count * 2),
    point = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    point
      .fromBufferAttribute(rest, i)
      .applyMatrix4(millimetres)
      .toArray(points, i * 3);
    uvs[i * 2] = uv0.getX(i);
    uvs[i * 2 + 1] = uv0.getY(i);
  }
  geometry.setAttribute('toothEdge', new THREE.BufferAttribute(toothEdges(points, uvs), 1));
  const { white, row, edge, tint, roughness, base } = TOOTH_ENAMEL,
    paint = materialColor as unknown as THREE.Node<'vec3'>,
    enamel = smoothstep(white[0], white[1], paint.g.div(paint.r.max(1e-4))).mul(step(uv().y, row)),
    clear = enamel.mul(smoothstep(edge[0], edge[1], attribute<'float'>('toothEdge', 'float')).oneMinus());
  return {
    colorNode: paint.mul(mix(vec3(1), vec3(...tint), clear)),
    roughnessNode: mix(float(base), float(roughness), enamel),
    masks: { enamel, clear },
  };
}
