/**
 * hair-strands-v0 (comparaison du banc) : reconstructions SAFE-Hair, `.hair` de Cem Yuksel, locales et hors git. Recherche
 * non commerciale seulement : jamais dans le studio, où les mèches viennent des grooms Epic (src/hair-strands.ts).
 */
import * as THREE from 'three/webgpu';
import { HEAD_CENTRE, SCALP_POLAR, headPolar, scalpGap } from '../../apps/web-studio/src/hair-scalp-geometry';
import '../../apps/web-studio/src/hair-scalp-radii';
import { strandLengths, type StrandSet } from '../../apps/web-studio/src/hair-strands';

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

/**
 * SAFE-Hair : `samples` points réguliers par mèche. Le premier descend sur la peau, car le groom reconstruit commence
 * 1,5 à 4,5 mm au-dessus.
 */
export function strandsFromHair(groom: Groom, limit: number, width: number, samples = 24): StrandSet {
  const chosen = order(groom.strands).subarray(0, Math.min(limit, groom.strands)),
    count = chosen.length,
    starts = Uint32Array.from({ length: count + 1 }, (_, i) => i * samples),
    points = new Float32Array(count * samples * 3),
    p = new THREE.Vector3(),
    root = new THREE.Vector3();
  for (let s = 0; s < count; s++) {
    const from = groom.starts[chosen[s]!]!,
      size = groom.starts[chosen[s]! + 1]! - from;
    root.fromArray(groom.points, from * 3);
    const gap = headPolar(root) <= SCALP_POLAR ? scalpGap(root) : 0;
    p.copy(root).sub(HEAD_CENTRE);
    p.multiplyScalar(1 - Math.max(0, Math.min(0.01, gap + 0.0003)) / p.length()).add(HEAD_CENTRE);
    const path = [p.x, p.y, p.z, ...groom.points.subarray(from * 3, (from + size) * 3)],
      along = strandLengths(path);
    for (let i = 0, k = 0; i < samples; i++) {
      const at = (along[size]! * i) / (samples - 1);
      while (k < size - 1 && along[k + 1]! < at) k++;
      const f = Math.min(1, Math.max(0, (at - along[k]!) / Math.max(1e-9, along[k + 1]! - along[k]!)));
      for (let c = 0; c < 3; c++) p.setComponent(c, path[k * 3 + c]! + (path[k * 3 + 3 + c]! - path[k * 3 + c]!) * f);
      const under = i && headPolar(p) <= SCALP_POLAR ? scalpGap(p) : 0;
      if (under < 0) {
        p.sub(HEAD_CENTRE);
        p.multiplyScalar(1 + (0.0008 - under) / p.length()).add(HEAD_CENTRE);
      }
      p.toArray(points, (s * samples + i) * 3);
    }
  }
  return { count, starts, points, width };
}
