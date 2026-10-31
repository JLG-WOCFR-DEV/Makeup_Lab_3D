import * as THREE from 'three/webgpu';

/**
 * lash-styling-v1 : length, curl, density and colour of Epic's lash cards, and false lashes built from the
 * same cards (epic-eyelash-cards-v1, eyelashes.ts). Display only: outside the look, the fields and the project.
 *
 * Each card is a strip whose texture puts the lash roots at its lowest V (209 of the 211 cards of the five
 * faces agree with the geometry; the two others lie flat against the lid). A card belongs to the upper lid
 * when its root lies above the middle of the eye opening (roots of that eye, bounding box), and its place
 * along the lid, from the inner corner (0) to the outer one (1), is the |x| of its root.
 *
 * A styled card is scaled along its root→tip axis (its width is kept), twisted about that axis, then
 * curled about the lid tangent by an angle growing as along^1.5. False lashes are copies of the upper
 * cards with a length profile, glued on a thin band along the lash line. Defaults reproduce the Epic
 * geometry bit for bit. Constants are chosen by eye; lengths are relative to each Epic card.
 */
export const LASH_STYLING = {
  model: 'lash-styling-v1',
  length: { min: .7, max: 1.6 },
  /** Curl at the tip for curl = 1 (radians); lower lashes curl down by this fraction of it. */
  curl: .9, lowerCurl: .4,
  /** Copies of a card: spacing along the lid, twist about the card axis and length jitter. */
  copy: { spacingMm: .3, twist: .25, jitter: .12 },
  /** False lashes sit just outside the lash line; the band follows the roots, smoothed over neighbours. */
  falseLashes: { rootOffsetMm: .12, band: { radiusMm: .22, offsetMm: .12, sides: 6, smoothing: 2 } },
} as const;

export const FALSE_LASHES = [
  { id: 'none', label: 'Sans faux cils' },
  { id: 'natural', label: 'Naturels', length: [1.2, 1.3], profile: 'flat', copies: 1, curl: .45, band: true, from: 0 },
  { id: 'volume', label: 'Volume', length: [1.35, 1.45], profile: 'flat', copies: 2, curl: .55, band: true, from: 0 },
  { id: 'cat', label: 'Œil de chat', length: [1, 1.75], profile: 'outer', copies: 1, curl: .45, band: true, from: 0 },
  { id: 'doll', label: 'Poupée', length: [1.15, 1.65], profile: 'centre', copies: 2, curl: .75, band: true, from: 0 },
  { id: 'wispy', label: 'Effilés', length: [1.1, 1.7], profile: 'alternate', copies: 1, curl: .55, band: true, from: 0 },
  { id: 'dramatic', label: 'Dramatiques', length: [1.65, 1.85], profile: 'flat', copies: 3, curl: .6, band: true, from: 0 },
  { id: 'clusters', label: 'Bouquets individuels', length: [1.25, 1.5], profile: 'outer', copies: 3, curl: .5, band: false, from: .35 },
] as const;
export type FalseLashId = typeof FALSE_LASHES[number]['id'];
type FalseLashStyle = Extract<typeof FALSE_LASHES[number], { copies: number }>;

/** sRGB; natural keeps the Epic texture. False lashes take the chosen colour, black for natural. */
export const LASH_COLORS = [
  { id: 'natural', label: 'Couleur d’origine', hex: '' },
  { id: 'black', label: 'Noir mascara', hex: '#0c0a0a' },
  { id: 'brown', label: 'Brun', hex: '#2e1d14' },
  { id: 'navy', label: 'Bleu nuit', hex: '#101a3a' },
  { id: 'plum', label: 'Prune', hex: '#2c1122' },
] as const;
export type LashColorId = typeof LASH_COLORS[number]['id'];

export interface LashSettings { length: number; curl: number; density: number; color: LashColorId; falseLashes: FalseLashId }
export const DEFAULT_LASHES: LashSettings = { length: 1, curl: 0, density: 0, color: 'natural', falseLashes: 'none' };
const inRange = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
export function isLashSettings(value: unknown): value is LashSettings {
  const settings = value as Partial<LashSettings> | null;
  return !!settings && typeof settings === 'object' && Object.keys(settings).sort().join() === 'color,curl,density,falseLashes,length'
    && inRange(settings.length, LASH_STYLING.length.min, LASH_STYLING.length.max) && inRange(settings.curl, 0, 1) && inRange(settings.density, 0, 1)
    && LASH_COLORS.some(color => color.id === settings.color) && FALSE_LASHES.some(style => style.id === settings.falseLashes);
}
export const sameLashes = (a: LashSettings, b: LashSettings) => a.length === b.length && a.curl === b.curl && a.density === b.density && a.color === b.color && a.falseLashes === b.falseLashes;
const PREFERENCE_KEY = 'makeup-lab.lash-style.v1';
export function preferredLashes(): LashSettings {
  try { const saved = JSON.parse(localStorage.getItem(PREFERENCE_KEY) ?? 'null'); if (isLashSettings(saved)) return saved; } catch { /* storage unavailable or invalid */ }
  return { ...DEFAULT_LASHES };
}
export function rememberLashes(settings: LashSettings) {
  try { localStorage.setItem(PREFERENCE_KEY, JSON.stringify(settings)); } catch { /* storage unavailable: choice stays for this session */ }
}

export interface LashCard {
  vertices: number[];
  /** First index of each of its triangles in the source index. */
  triangles: number[];
  root: THREE.Vector3; tip: THREE.Vector3;
  /** Unit root→tip axis and lid tangent (the lateral axis made orthogonal to it). */
  axis: THREE.Vector3; tangent: THREE.Vector3;
  /** Sign of the rotation about `tangent` that lifts the tip. */
  lift: 1 | -1;
  upper: boolean;
  /** Along the lid, inner corner 0 → outer corner 1 (upper cards; lower cards use the same scale). */
  t: number;
  side: -1 | 1;
}
export interface LashSource { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; along: Float32Array; cards: LashCard[] }

/** Cards of the lash mesh (connected components), in its own coordinates. */
export function analyseLashCards(position: Float32Array, normal: Float32Array, uv: Float32Array, index: ArrayLike<number>): LashSource {
  const count = position.length / 3, parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  for (let t = 0; t < index.length; t += 3) { const a = find(index[t]!); parent[find(index[t + 1]!)] = a; parent[find(index[t + 2]!)] = a; }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < count; i++) { const root = find(i); const group = groups.get(root); if (group) group.push(i); else groups.set(root, [i]); }
  const along = new Float32Array(count), point = (i: number) => new THREE.Vector3().fromArray(position, i * 3);
  const cards: LashCard[] = [...groups.values()].map(vertices => {
    let low = Infinity, high = -Infinity;
    for (const i of vertices) { low = Math.min(low, uv[i * 2 + 1]!); high = Math.max(high, uv[i * 2 + 1]!); }
    const end = (v: number) => { const row = vertices.filter(i => Math.abs(uv[i * 2 + 1]! - v) < 1e-5); return row.reduce((sum, i) => sum.add(point(i)), new THREE.Vector3()).multiplyScalar(1 / row.length); };
    for (const i of vertices) along[i] = high > low ? (uv[i * 2 + 1]! - low) / (high - low) : 0;
    const root = end(low), tip = end(high), axis = tip.clone().sub(root).normalize();
    const tangent = new THREE.Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
    const lift = new THREE.Vector3().crossVectors(tangent, axis).y >= 0 ? 1 : -1;
    return { vertices, triangles: [], root, tip, axis, tangent, lift, upper: false, t: 0, side: root.x >= 0 ? 1 : -1 } as LashCard;
  });
  const owner = new Int32Array(count);
  cards.forEach((card, c) => { for (const v of card.vertices) owner[v] = c; });
  for (let t = 0; t < index.length; t += 3) cards[owner[index[t]!]!]!.triangles.push(t);
  for (const side of [-1, 1] as const) {
    const own = cards.filter(card => card.side === side);
    const ys = own.map(card => card.root.y), middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    for (const card of own) card.upper = card.root.y > middle;
    const xs = own.filter(card => card.upper).map(card => Math.abs(card.root.x)), inner = Math.min(...xs), outer = Math.max(...xs);
    for (const card of own) card.t = THREE.MathUtils.clamp((Math.abs(card.root.x) - inner) / Math.max(outer - inner, 1e-9), 0, 1);
    // Lid tangent: the curve of the roots on the same lid, made orthogonal to the card (a curler turns about it).
    for (const upper of [true, false]) {
      const lid = own.filter(card => card.upper === upper).sort((a, b) => Math.abs(a.root.x) - Math.abs(b.root.x));
      lid.forEach((card, i) => {
        const along = lid[Math.min(i + 2, lid.length - 1)]!.root.clone().sub(lid[Math.max(i - 2, 0)]!.root);
        along.addScaledVector(card.axis, -along.dot(card.axis));
        if (along.lengthSq() > 1e-12) card.tangent.copy(along.normalize());
        card.lift = new THREE.Vector3().crossVectors(card.tangent, card.axis).y >= 0 ? 1 : -1;
      });
    }
  }
  return { position, normal, uv, index: Uint32Array.from(index), along, cards };
}

/** Deterministic per-card noise in [0, 1). */
const hash = (card: number, copy: number) => { const x = Math.sin(card * 12.9898 + copy * 78.233) * 43758.5453; return x - Math.floor(x); };
function falseLength(style: FalseLashStyle, t: number, seed: number) {
  const [min, max] = style.length;
  const shape = style.profile === 'outer' ? t ** 1.6 : style.profile === 'centre' ? Math.sin(Math.PI * t) ** 1.5
    : style.profile === 'alternate' ? (seed > .5 ? .8 + .2 * seed : .2 * seed) : seed;
  return min + (max - min) * shape;
}

interface CardCopy { card: number; length: number; curl: number; twist: number; offset: THREE.Vector3 }
interface Built { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array }

function rotate(vector: THREE.Vector3, axis: THREE.Vector3, angle: number) { return angle === 0 ? vector : vector.applyAxisAngle(axis, angle); }
const identity = (copy: CardCopy) => copy.length === 1 && copy.curl === 0 && copy.twist === 0 && copy.offset.lengthSq() === 0;
/** Places every copy; the Epic arrays are copied unchanged when a copy is the identity. */
function buildCards(source: LashSource, copies: CardCopy[]): Built {
  // Default style: the Epic mesh itself, vertex and triangle order included.
  if (copies.length === source.cards.length && copies.every((copy, c) => copy.card === c && identity(copy))) {
    return { position: source.position.slice(), normal: source.normal.slice(), uv: source.uv.slice(), index: source.index.slice() };
  }
  const vertices = copies.reduce((sum, copy) => sum + source.cards[copy.card]!.vertices.length, 0);
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), uv = new Float32Array(vertices * 2), indices: number[] = [];
  const d = new THREE.Vector3(), n = new THREE.Vector3();
  let next = 0;
  for (const copy of copies) {
    const card = source.cards[copy.card]!, local = new Map<number, number>();
    const same = identity(copy);
    for (const v of card.vertices) {
      local.set(v, next);
      uv[next * 2] = source.uv[v * 2]!; uv[next * 2 + 1] = source.uv[v * 2 + 1]!;
      if (same) {
        for (let k = 0; k < 3; k++) { position[next * 3 + k] = source.position[v * 3 + k]!; normal[next * 3 + k] = source.normal[v * 3 + k]!; }
      } else {
        d.fromArray(source.position, v * 3).sub(card.root);
        const axial = d.dot(card.axis);
        d.addScaledVector(card.axis, axial * (copy.length - 1));
        n.fromArray(source.normal, v * 3);
        rotate(d, card.axis, copy.twist); rotate(n, card.axis, copy.twist);
        const angle = copy.curl * source.along[v]! ** 1.5;
        rotate(d, card.tangent, angle); rotate(n, card.tangent, angle);
        d.add(card.root).add(copy.offset).toArray(position, next * 3); n.normalize().toArray(normal, next * 3);
      }
      next++;
    }
    for (const t of card.triangles) for (let k = 0; k < 3; k++) indices.push(local.get(source.index[t + k]!)!);
  }
  return { position, normal, uv, index: Uint32Array.from(indices) };
}

/** Natural lashes: every card, longer or shorter, curled, with extra copies for density. */
export function naturalLashCopies(source: LashSource, settings: LashSettings, unitsPerMm: number): CardCopy[] {
  const { curl, lowerCurl, copy } = LASH_STYLING, copies: CardCopy[] = [];
  source.cards.forEach((card, c) => {
    const bend = settings.curl * curl * card.lift * (card.upper ? 1 : -lowerCurl);
    copies.push({ card: c, length: settings.length, curl: bend, twist: 0, offset: new THREE.Vector3() });
    if (hash(c, 0) < settings.density) {
      const sign = hash(c, 1) < .5 ? -1 : 1;
      copies.push({ card: c, length: settings.length * (1 - copy.jitter * hash(c, 2)), curl: bend, twist: sign * copy.twist,
        offset: card.tangent.clone().multiplyScalar(sign * copy.spacingMm * unitsPerMm) });
    }
  });
  return copies;
}

/** False lashes on the upper lids only. */
export function falseLashCopies(source: LashSource, id: FalseLashId, unitsPerMm: number): CardCopy[] {
  const style = FALSE_LASHES.find(entry => entry.id === id);
  if (!style || !('copies' in style)) return [];
  const { curl, copy, falseLashes } = LASH_STYLING, copies: CardCopy[] = [];
  source.cards.forEach((card, c) => {
    if (!card.upper || card.t < style.from) return;
    for (let k = 0; k < style.copies; k++) {
      const seed = hash(c, k + 3), offset = card.tangent.clone().multiplyScalar((k - (style.copies - 1) / 2 + (seed - .5) * .5) * copy.spacingMm * unitsPerMm)
        .addScaledVector(card.axis, falseLashes.rootOffsetMm * unitsPerMm);
      copies.push({ card: c, length: falseLength(style, card.t, hash(c, 7)) * (1 - copy.jitter * seed), curl: style.curl * curl * card.lift,
        twist: (seed - .5) * 2 * copy.twist, offset });
    }
  });
  return copies;
}

/** The strip's band: a thin tube along the smoothed roots of each upper lid. */
export function lashBand(source: LashSource, id: FalseLashId, unitsPerMm: number): Built | null {
  const style = FALSE_LASHES.find(entry => entry.id === id);
  if (!style || !('band' in style) || !style.band) return null;
  const { radiusMm, offsetMm, sides, smoothing } = LASH_STYLING.falseLashes.band;
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const side of [-1, 1]) {
    const cards = source.cards.filter(card => card.upper && card.side === side).sort((a, b) => a.t - b.t);
    if (cards.length < 3) continue;
    const centres = cards.map((_, i) => {
      const window = cards.slice(Math.max(0, i - smoothing), i + smoothing + 1);
      const centre = window.reduce((sum, card) => sum.add(card.root), new THREE.Vector3()).multiplyScalar(1 / window.length);
      const out = window.reduce((sum, card) => sum.add(card.axis), new THREE.Vector3()).normalize();
      return { centre: centre.addScaledVector(out, offsetMm * unitsPerMm), out };
    });
    const first = positions.length / 3;
    centres.forEach(({ centre, out }, i) => {
      const along = centres[Math.min(i + 1, centres.length - 1)]!.centre.clone().sub(centres[Math.max(i - 1, 0)]!.centre).normalize();
      const normal = out.clone().addScaledVector(along, -out.dot(along)).normalize(), binormal = new THREE.Vector3().crossVectors(along, normal);
      for (let k = 0; k < sides; k++) {
        const a = 2 * Math.PI * k / sides, direction = normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(binormal, Math.sin(a));
        centre.clone().addScaledVector(direction, radiusMm * unitsPerMm).toArray(positions, positions.length);
        direction.toArray(normals, normals.length);
      }
    });
    for (let i = 0; i + 1 < centres.length; i++) for (let k = 0; k < sides; k++) {
      const a = first + i * sides + k, b = first + i * sides + (k + 1) % sides, c = a + sides, d = b + sides;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { position: Float32Array.from(positions), normal: Float32Array.from(normals), uv: new Float32Array(positions.length / 3 * 2), index: Uint32Array.from(indices) };
}

export function lashGeometry(built: Built) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(built.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(built.normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(built.uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(built.index, 1));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
export const naturalLashes = (source: LashSource, settings: LashSettings, unitsPerMm: number) => buildCards(source, naturalLashCopies(source, settings, unitsPerMm));
export const falseLashes = (source: LashSource, id: FalseLashId, unitsPerMm: number) => {
  const copies = falseLashCopies(source, id, unitsPerMm);
  return copies.length ? buildCards(source, copies) : null;
};
