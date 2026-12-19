/**
 * hair-strands-v0 (banc d'OP-14, hors du studio) : mèches reconstruites, une par une, en rubans orientés caméra.
 * Source : fichier binaire `.hair` de Cem Yuksel, déjà recalé sur MakeupNeutral par pipeline/safehair (centimètres, Y haut).
 * Les fichiers SAFE-Hair sont réservés à la recherche non commerciale : ils restent locaux et hors git.
 */
import * as THREE from 'three/webgpu';
import { HEAD_CENTRE, SCALP_POLAR, headPolar, scalpGap } from '../../apps/web-studio/src/hair-scalp-geometry';
import '../../apps/web-studio/src/hair-scalp-radii';
import { HAIR_LOCKS, lockField } from '../../apps/web-studio/src/hair-locks';
import { HAIR_ROOTS } from '../../apps/web-studio/src/hair-color';

export interface Groom {
  strands: number;
  /** Premier point de chaque mèche, plus une borne finale. */
  starts: Uint32Array;
  /** Mètres, repère des cartes. */
  points: Float32Array;
}

export function parseHair(buffer: ArrayBuffer): Groom {
  const view = new DataView(buffer);
  if (buffer.byteLength < 128 || view.getUint32(0, false) !== 0x48414952) throw Error('En-tête HAIR absent.');
  const strands = view.getUint32(4, true),
    total = view.getUint32(8, true),
    flags = view.getUint32(12, true),
    segments = view.getUint32(16, true),
    perStrand = (flags & 1) !== 0;
  let at = 128;
  if (!(flags & 2) || buffer.byteLength < at + (perStrand ? strands * 2 : 0) + total * 12)
    throw Error('Fichier HAIR incomplet.');
  const starts = new Uint32Array(strands + 1);
  for (let s = 0; s < strands; s++) {
    starts[s + 1] = starts[s]! + (perStrand ? view.getUint16(at, true) : segments) + 1;
    if (perStrand) at += 2;
  }
  if (starts[strands] !== total) throw Error('Nombre de points incohérent.');
  const points = new Float32Array(buffer.slice(at, at + total * 12));
  for (let i = 0; i < points.length; i++) points[i]! *= 0.01;
  return { strands, starts, points };
}

const unit = (x: number) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
/** Ordre pseudo-aléatoire stable : tout préfixe est un échantillon réparti sur la tête. */
function order(count: number) {
  const list = Uint32Array.from({ length: count }, (_, i) => i);
  return list.sort((a, b) => unit(a + 1) - unit(b + 1) || a - b);
}

export interface StrandBuild {
  geometry: THREE.BufferGeometry;
  count: number;
  indicesPerStrand: number;
  bytes: number;
  ms: number;
  /** Points des mèches rentrés sous la peau avant correction, en part des points du crâne. */
  insideShare: number;
}

/**
 * Rubans : deux sommets par point, écartés dans le shader. Le premier point descend sur la peau : le groom reconstruit
 * commence 1,5 à 4,5 mm au-dessus.
 */
export function buildStrands(groom: Groom, limit: number, samples = 24): StrandBuild {
  const started = performance.now(),
    chosen = order(groom.strands).subarray(0, Math.min(limit, groom.strands)),
    count = chosen.length,
    vertices = count * samples * 2;
  const position = new Float32Array(vertices * 3),
    normal = new Int8Array(vertices * 4),
    tangent = new Int16Array(vertices * 4),
    uv = new Uint16Array(vertices * 2),
    lock = new Int8Array(vertices * 4),
    index = new Uint32Array(count * (samples - 1) * 6);
  const p = new THREE.Vector3(),
    t = new THREE.Vector3(),
    n = new THREE.Vector3(),
    root = new THREE.Vector3(),
    line = new Float64Array(samples * 3),
    { tone, hue } = HAIR_LOCKS.fieldSize;
  let inside = 0,
    tested = 0;
  for (let s = 0; s < count; s++) {
    const from = groom.starts[chosen[s]!]!,
      size = groom.starts[chosen[s]! + 1]! - from;
    root.fromArray(groom.points, from * 3);
    const gap = headPolar(root) <= SCALP_POLAR ? scalpGap(root) : 0;
    // Le premier segment va de la peau (0,3 mm dessous) à la racine reconstruite.
    p.copy(root).sub(HEAD_CENTRE);
    p.multiplyScalar(1 - Math.max(0, Math.min(0.01, gap + 0.0003)) / p.length()).add(HEAD_CENTRE);
    const path = [p.x, p.y, p.z];
    for (let i = 0; i < size * 3; i++) path.push(groom.points[from * 3 + i]!);
    const along = [0];
    for (let i = 1; i <= size; i++)
      along.push(
        along[i - 1]! +
          Math.hypot(
            path[i * 3]! - path[i * 3 - 3]!,
            path[i * 3 + 1]! - path[i * 3 - 2]!,
            path[i * 3 + 2]! - path[i * 3 - 1]!,
          ),
      );
    const length = along[size]!;
    for (let i = 0, k = 0; i < samples; i++) {
      const at = (length * i) / (samples - 1);
      while (k < size - 1 && along[k + 1]! < at) k++;
      const f = Math.min(1, Math.max(0, (at - along[k]!) / Math.max(1e-9, along[k + 1]! - along[k]!)));
      for (let c = 0; c < 3; c++) line[i * 3 + c] = path[k * 3 + c]! + (path[k * 3 + 3 + c]! - path[k * 3 + c]!) * f;
      if (i) {
        p.fromArray(line, i * 3);
        if (headPolar(p) <= SCALP_POLAR) {
          tested++;
          const under = scalpGap(p);
          if (under < 0) {
            inside++;
            p.sub(HEAD_CENTRE);
            p.multiplyScalar(1 + (0.0008 - under) / p.length())
              .add(HEAD_CENTRE)
              .toArray(line, i * 3);
          }
        }
      }
    }
    // Multiple de 3 : hair-shading-v14 écarte deux graines sur trois dans la moitié haute (frisottis des fibres).
    const seed = Math.floor(unit(chosen[s]! * 7 + 3) * 21845) * 3;
    // Mèche : racines voisines de moins de 12 mm, comme une carte de hair-locks-v1.
    const cell = [root.x, root.y, root.z].map(v => Math.round(v / 0.012)),
      clump = unit(Math.imul(cell[0]!, 73856093) ^ Math.imul(cell[1]!, 19349663) ^ Math.imul(cell[2]!, 83492791));
    const locks = [
      clump * 2 - 1,
      lockField(root.x / tone, root.y / tone, root.z / tone, 0x51ed),
      lockField(root.x / hue, root.y / hue, root.z / hue, 0x27b3),
    ].map(v => Math.round(v * 127));
    for (let i = 0; i < samples; i++) {
      p.fromArray(line, i * 3);
      t.fromArray(line, Math.min(samples - 1, i + 1) * 3)
        .sub(n.fromArray(line, Math.max(0, i - 1) * 3))
        .normalize();
      // Vers l'extérieur de la masse : le crâne au-dessus de son centre, l'axe du cou en dessous.
      n.set(p.x - HEAD_CENTRE.x, Math.max(0, p.y - HEAD_CENTRE.y), p.z - HEAD_CENTRE.z);
      n.addScaledVector(t, -n.dot(t)).normalize();
      const metres = (length * i) / (samples - 1),
        distance = Math.round(Math.min(1, metres / HAIR_ROOTS.range) * 254) - 127;
      for (let side = 0; side < 2; side++) {
        const v = (s * samples + i) * 2 + side;
        p.toArray(position, v * 3);
        for (const [c, value] of [n.x, n.y, n.z].entries()) normal[v * 4 + c] = Math.round(value * 127);
        for (const [c, value] of [t.x, t.y, t.z, side ? 1 : -1].entries())
          tangent[v * 4 + c] = Math.round(value * 32767);
        uv[v * 2] = Math.round((i / (samples - 1)) * 65535);
        uv[v * 2 + 1] = seed;
        lock.set([locks[0]!, locks[1]!, locks[2]!, distance], v * 4);
      }
      if (i) {
        const a = (s * samples + i - 1) * 2;
        index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], (s * (samples - 1) + i - 1) * 6);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('tangent', new THREE.BufferAttribute(tangent, 4, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  geometry.setAttribute('hairLock', new THREE.BufferAttribute(lock, 4, true));
  geometry.setAttribute('hairStrand', new THREE.BufferAttribute(new Float32Array(vertices).fill(1), 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return {
    geometry,
    count,
    indicesPerStrand: (samples - 1) * 6,
    bytes: index.byteLength + Object.values(geometry.attributes).reduce((sum, a) => sum + a.array.byteLength, 0),
    ms: performance.now() - started,
    insideShare: tested ? inside / tested : 0,
  };
}
