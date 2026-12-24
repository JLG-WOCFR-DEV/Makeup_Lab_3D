// Écriture des mèches pour le navigateur (formats MTS1 et MTS2, lus par parseEpicStrands dans hair-strands.ts) : points utiles de
// chaque courbe, ordre réparti, positions 16 bits en différences.
/** Centre du crâne neutre, en mètres, repère des cartes. */
export const CENTRE = [0, 1.632, 0.021];

export const unit = x => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** Simplification de Douglas-Peucker à budget borné : garde les points qui portent la courbure. */
export function simplify(path, count, { points, tolerance }) {
  const keep = [0, count - 1],
    [least, most] = points,
    spans = [[0, count - 1]];
  const worst = (a, b) => {
    let far = 0,
      at = -1;
    const dx = path[b * 3] - path[a * 3],
      dy = path[b * 3 + 1] - path[a * 3 + 1],
      dz = path[b * 3 + 2] - path[a * 3 + 2],
      length = dx * dx + dy * dy + dz * dz || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const px = path[i * 3] - path[a * 3],
        py = path[i * 3 + 1] - path[a * 3 + 1],
        pz = path[i * 3 + 2] - path[a * 3 + 2],
        t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / length)),
        d = Math.hypot(px - dx * t, py - dy * t, pz - dz * t);
      if (d > far) [far, at] = [d, i];
    }
    return [far, at];
  };
  let open = spans.map(([a, b]) => [a, b, ...worst(a, b)]);
  while (keep.length < Math.min(most, count)) {
    open.sort((a, b) => b[2] - a[2]);
    const [a, b, far, at] = open[0] ?? [];
    if (at === undefined || at < 0 || (far < tolerance && keep.length >= least)) break;
    open.shift();
    keep.push(at);
    open.push([a, at, ...worst(a, at)], [at, b, ...worst(at, b)]);
  }
  return keep.sort((a, b) => a - b);
}
/** Ordre réparti : racines triées par proximité, puis parcourues par bit inversé. Tout préfixe couvre la tête. */
export function spread(groom, most) {
  const key = new Float64Array(groom.strands),
    part = value => {
      let out = 0;
      for (let b = 9; b >= 0; b--) out = out * 8 + ((value >> b) & 1);
      return out;
    };
  for (let s = 0; s < groom.strands; s++) {
    const i = groom.starts[s] * 3,
      cell = c => Math.max(0, Math.min(1023, Math.floor((groom.points[i + c] - CENTRE[c] + 0.2) * 2560)));
    key[s] = part(cell(0)) * 4 + part(cell(1)) * 2 + part(cell(2));
  }
  const sorted = Uint32Array.from({ length: groom.strands }, (_, i) => i).sort((a, b) => key[a] - key[b] || a - b),
    count = Math.min(most, groom.strands),
    bits = Math.ceil(Math.log2(count)),
    chosen = [];
  for (let i = 0; chosen.length < count; i++) {
    let reversed = 0;
    for (let b = 0; b < bits; b++) reversed |= ((i >> b) & 1) << (bits - 1 - b);
    if (reversed < count) {
      // Une mèche au hasard dans son tronçon : la grille de tri ne doit pas se voir.
      const from = Math.floor((reversed / count) * groom.strands),
        to = Math.max(from + 1, Math.floor(((reversed + 1) / count) * groom.strands));
      chosen.push(sorted[from + Math.floor(unit(reversed + 1) * (to - from))]);
    }
  }
  return chosen;
}
/** `out` : points à la suite, `counts` : points de chaque mèche, `width` : largeur d'une mèche en mètres, `widths` : part de cette largeur, 1 à 255 (MTS2). */
export function encode(counts, out, width, widths = null) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < out.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], out[i]);
    hi[i % 3] = Math.max(hi[i % 3], out[i]);
  }
  const total = out.length / 3,
    // Pas commun aux trois axes ; premier point absolu, puis différences : le gzip y gagne.
    step = Math.max(...lo.map((v, c) => hi[c] - v)) / 65535,
    list = counts.length + (counts.length % 2),
    at = 32 + list * (widths ? 2 : 1),
    bytes = new ArrayBuffer(at + total * 6),
    head = new DataView(bytes),
    place = new Uint16Array(bytes, at, total * 3);
  head.setUint32(0, widths ? 0x3253544d : 0x3153544d, true); // MTS2 ou MTS1
  head.setUint32(4, counts.length, true);
  head.setUint32(8, total, true);
  lo.forEach((v, c) => head.setFloat32(12 + c * 4, v, true));
  head.setFloat32(24, step, true);
  head.setFloat32(28, width, true);
  new Uint8Array(bytes, 32, counts.length).set(counts);
  if (widths) new Uint8Array(bytes, 32 + list, counts.length).set(widths);
  const origin = [0, 1, 2].map(c => head.getFloat32(12 + c * 4, true)),
    unitStep = head.getFloat32(24, true);
  for (let s = 0, p = 0; s < counts.length; s++) {
    const last = [0, 0, 0];
    for (let i = 0; i < counts[s]; i++, p++)
      for (let c = 0; c < 3; c++) {
        const q = Math.max(0, Math.min(65535, Math.round((out[p * 3 + c] - origin[c]) / unitStep)));
        place[p * 3 + c] = q - last[c];
        last[c] = q;
      }
  }
  return Buffer.from(bytes);
}
