/**
 * Anatomical acceptance measures of the five MetaHuman faces (benchmarks/2026-11-06-anatomie-rapport.md).
 * Geometry is read in the GLB's native metres, before the studio's display normalization; results are in mm.
 */
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  CATALOG,
  createStudyLook,
  kitFrom,
  type BrushStroke,
  type CanonicalUV,
  type DensityLook,
  type FaceRegion,
} from '../packages/domain/src';
import {
  buildMask,
  regionClassifier,
  regionCode,
  regionGrid,
  type CanonicalFace,
  type RegionGrid,
} from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimeline } from '../packages/paint-engine/src/film';

export const FACE_IDS = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri'] as const;
export type FaceId = (typeof FACE_IDS)[number];
export const PAINTED: FaceRegion[] = [
  'rightCheek',
  'leftCheek',
  'upperLip',
  'lowerLip',
  'rightEyelid',
  'leftEyelid',
  'faceSkin',
];
const PAIRS: [FaceRegion, FaceRegion][] = [
  ['rightCheek', 'leftCheek'],
  ['rightEyelid', 'leftEyelid'],
];

export interface LoadedFace {
  id: FaceId;
  root: THREE.Object3D;
  skin: THREE.Mesh;
  eyes: THREE.Mesh[];
  teeth: THREE.Mesh | null;
  surface: AvatarSurface;
  basecolor: string;
}

export async function loadFace(id: FaceId, face: CanonicalFace): Promise<LoadedFace> {
  const directory = `apps/web-studio/public/assets/avatars/${id}/`;
  const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
  const data = await readFile(directory + manifest.geometry);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '');
  let skin: THREE.Mesh | undefined,
    teeth: THREE.Mesh | null = null;
  const eyes: THREE.Mesh[] = [];
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const kind = (mesh.material as THREE.Material).userData.makeupSurface;
    if (kind === 'skin') skin = mesh;
    if (kind === 'eyes') eyes.push(mesh);
    if (kind === 'teeth') teeth = mesh;
  });
  if (!skin || eyes.length !== 2) throw new Error(`${id} : peau ou yeux absents.`);
  scene.updateMatrixWorld(true);
  return {
    id,
    root: scene,
    skin,
    eyes,
    teeth,
    surface: new AvatarSurface('metahuman', scene, skin, face),
    basecolor: directory + manifest.textures.skinColor.file,
  };
}

/** Minimal decoder for the non-interlaced 8-bit RGBA PNGs of the avatar exports. */
export async function decodePNG(path: string) {
  const file = await readFile(path);
  let offset = 8,
    width = 0,
    height = 0;
  const chunks: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset),
      type = file.toString('ascii', offset + 4, offset + 8),
      body = file.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error('PNG RGBA 8 bits non entrelacé attendu.');
    } else if (type === 'IDAT') chunks.push(body);
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)),
    stride = width * 4,
    pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!,
      line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)),
      out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[out + x - 4]! : 0,
        b = y ? pixels[out - stride + x]! : 0,
        c = x >= 4 && y ? pixels[out - stride + x - 4]! : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      const predictor =
        filter === 0
          ? 0
          : filter === 1
            ? a
            : filter === 2
              ? b
              : filter === 3
                ? (a + b) >> 1
                : pa <= pb && pa <= pc
                  ? a
                  : pb <= pc
                    ? b
                    : c;
      pixels[out + x] = (line[x]! + predictor) & 255;
    }
  }
  return { width, height, pixels };
}

/** CIELAB of an sRGB colour, D65. */
function lab(r: number, g: number, b: number) {
  const lin = (c: number) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r),
    G = lin(g),
    B = lin(b);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047),
    y = f(0.2126 * R + 0.7152 * G + 0.0722 * B),
    z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const quantile = (values: number[], q: number) => {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const round = (value: number, digits = 3) => (Number.isFinite(value) ? +value.toFixed(digits) : value);

function worldPositions(mesh: THREE.Mesh) {
  const attribute = mesh.geometry.getAttribute('position'),
    out = new Float64Array(attribute.count * 3),
    v = new THREE.Vector3();
  for (let i = 0; i < attribute.count; i++) {
    v.fromBufferAttribute(attribute, i).applyMatrix4(mesh.matrixWorld);
    out[i * 3] = v.x * 1000;
    out[i * 3 + 1] = v.y * 1000;
    out[i * 3 + 2] = v.z * 1000;
  }
  return out;
}
const indexOf = (mesh: THREE.Mesh) => {
  const index = mesh.geometry.index;
  return index
    ? Array.from(index.array)
    : Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) => i);
};

/** Orthographic depth buffer seen from the front (+Z), for the frontal visibility of the UV1 projection. */
class FrontDepth {
  private depth: Float64Array;
  private x0: number;
  private y0: number;
  private width: number;
  private height: number;
  constructor(
    meshes: { positions: Float64Array; index: number[] }[],
    private cell = 0.25,
  ) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const { positions } of meshes)
      for (let i = 0; i < positions.length; i += 3) {
        x0 = Math.min(x0, positions[i]!);
        x1 = Math.max(x1, positions[i]!);
        y0 = Math.min(y0, positions[i + 1]!);
        y1 = Math.max(y1, positions[i + 1]!);
      }
    this.x0 = x0;
    this.y0 = y0;
    this.width = Math.ceil((x1 - x0) / cell) + 1;
    this.height = Math.ceil((y1 - y0) / cell) + 1;
    this.depth = new Float64Array(this.width * this.height).fill(-Infinity);
    for (const { positions, index } of meshes)
      for (let t = 0; t < index.length; t += 3) {
        const p = [index[t]!, index[t + 1]!, index[t + 2]!].map(i => [
          (positions[i * 3]! - x0) / cell,
          (positions[i * 3 + 1]! - y0) / cell,
          positions[i * 3 + 2]!,
        ]) as number[][];
        const [a, b, c] = p as [number[], number[], number[]];
        const den = (b[1]! - c[1]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[1]! - c[1]!);
        if (Math.abs(den) < 1e-12) continue;
        const minX = Math.max(0, Math.floor(Math.min(a[0]!, b[0]!, c[0]!))),
          maxX = Math.min(this.width - 1, Math.ceil(Math.max(a[0]!, b[0]!, c[0]!)));
        const minY = Math.max(0, Math.floor(Math.min(a[1]!, b[1]!, c[1]!))),
          maxY = Math.min(this.height - 1, Math.ceil(Math.max(a[1]!, b[1]!, c[1]!)));
        for (let y = minY; y <= maxY; y++)
          for (let x = minX; x <= maxX; x++) {
            const w0 = ((b[1]! - c[1]!) * (x - c[0]!) + (c[0]! - b[0]!) * (y - c[1]!)) / den,
              w1 = ((c[1]! - a[1]!) * (x - c[0]!) + (a[0]! - c[0]!) * (y - c[1]!)) / den,
              w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            const z = w0 * a[2]! + w1 * b[2]! + w2 * c[2]!,
              k = y * this.width + x;
            if (z > this.depth[k]!) this.depth[k] = z;
          }
      }
  }
  /**
   * Visible when nothing lies more than 0.5 mm in front of the point (the tolerance of the projection), widened by the
   * depth change of the point's own slope across the cell, at most 2:1. `nz` is the z component of its unit normal.
   */
  visible(x: number, y: number, z: number, nz = 1) {
    const cx = Math.round((x - this.x0) / this.cell),
      cy = Math.round((y - this.y0) / this.cell);
    if (cx < 0 || cy < 0 || cx >= this.width || cy >= this.height) return true;
    const slope = Math.min(2, Math.sqrt(Math.max(0, 1 - nz * nz)) / Math.max(Math.abs(nz), 1e-3));
    return z >= this.depth[cy * this.width + cx]! - 0.5 - slope * this.cell;
  }
}

export interface Triangle {
  region: FaceRegion | null;
  ids: [number, number, number];
  area: number;
  uvArea: number;
  uvSign: number;
  sigma: [number, number];
  centroid: [number, number, number];
  normal: [number, number, number];
}

/** Region of each triangle at its UV1 centroid, as the shader reads it: UV1 never changes with the shape. */
const regionCache = new WeakMap<LoadedFace, (FaceRegion | null | undefined)[]>();

/** Mapped skin triangles (three corners in the atlas), with their region, 3D area, normal and UV1 Jacobian. */
export function triangles(loaded: LoadedFace, classify: ReturnType<typeof regionClassifier>) {
  const positions = worldPositions(loaded.skin),
    index = indexOf(loaded.skin),
    coords = loaded.skin.geometry.getAttribute('uv1');
  let regions = regionCache.get(loaded);
  if (!regions) regionCache.set(loaded, (regions = []));
  const out: Triangle[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!,
      b = index[t + 1]!,
      c = index[t + 2]!;
    const ua = coords.getX(a),
      va = 1 - coords.getY(a),
      ub = coords.getX(b),
      vb = 1 - coords.getY(b),
      uc = coords.getX(c),
      vc = 1 - coords.getY(c);
    if (!(Math.min(ua, va, ub, vb, uc, vc) >= 0 && Math.max(ua, va, ub, vb, uc, vc) <= 1)) continue;
    const e1 = [0, 1, 2].map(k => positions[b * 3 + k]! - positions[a * 3 + k]!),
      e2 = [0, 1, 2].map(k => positions[c * 3 + k]! - positions[a * 3 + k]!);
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const area = Math.hypot(n[0]!, n[1]!, n[2]!) / 2;
    const d1u = ub - ua,
      d1v = vb - va,
      d2u = uc - ua,
      d2v = vc - va,
      det = d1u * d2v - d1v * d2u;
    // J = [e1 e2]·[d1 d2]⁻¹ : mm per UV unit along the two singular directions.
    let sigma: [number, number] = [Infinity, Infinity];
    if (Math.abs(det) > 1e-14) {
      let A = 0,
        B = 0,
        C = 0;
      for (let k = 0; k < 3; k++) {
        const ju = (e1[k]! * d2v - e2[k]! * d1v) / det,
          jv = (e2[k]! * d1u - e1[k]! * d2u) / det;
        A += ju * ju;
        B += ju * jv;
        C += jv * jv;
      }
      const mean = (A + C) / 2,
        spread = Math.sqrt(((A - C) / 2) ** 2 + B * B);
      sigma = [Math.sqrt(mean + spread), Math.sqrt(Math.max(0, mean - spread))];
    }
    const centroid = [0, 1, 2].map(
      k => (positions[a * 3 + k]! + positions[b * 3 + k]! + positions[c * 3 + k]!) / 3,
    ) as [number, number, number];
    let region = regions[t / 3];
    if (region === undefined) region = regions[t / 3] = classify({ u: (ua + ub + uc) / 3, v: (va + vb + vc) / 3 });
    out.push({
      region,
      ids: [a, b, c],
      area,
      uvArea: Math.abs(det) / 2,
      uvSign: Math.sign(det),
      sigma,
      centroid,
      normal: n.map(x => x / (2 * area || 1)) as [number, number, number],
    });
  }
  return { triangles: out, positions };
}

/**
 * Right and left eyeballs (anatomical right is −X, one mesh each): centre, median radius and the surface radius
 * in any direction (largest radius of the sampled triangles in 1,5° bins of the direction from the centre, cornea included).
 */
export function eyeballs(loaded: LoadedFace) {
  const BINS = 120;
  const bin = (d: number[]) => {
    const r = Math.hypot(d[0]!, d[1]!, d[2]!);
    return (
      Math.min(BINS - 1, Math.floor((Math.acos(d[1]! / r) / Math.PI) * BINS)) * BINS * 2 +
      Math.min(BINS * 2 - 1, Math.floor(((Math.atan2(d[2]!, d[0]!) + Math.PI) / Math.PI) * BINS))
    );
  };
  return loaded.eyes
    .map(mesh => {
      const positions = worldPositions(mesh),
        points: number[][] = [],
        index = indexOf(mesh);
      for (let i = 0; i < positions.length; i += 3) points.push([positions[i]!, positions[i + 1]!, positions[i + 2]!]);
      const centre = [0, 1, 2].map(k => points.reduce((s, p) => s + p[k]!, 0) / points.length);
      const surface = new Float64Array(BINS * BINS * 2);
      // Échantillonne les triangles, pas les sommets : la plupart des cases n'en contiennent aucun hors de la cornée dense.
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [points[index[t]!]!, points[index[t + 1]!]!, points[index[t + 2]!]!];
        const steps = Math.min(
          32,
          Math.ceil(
            Math.max(
              Math.hypot(...a.map((x, k) => x - b[k]!)),
              Math.hypot(...b.map((x, k) => x - c[k]!)),
              Math.hypot(...c.map((x, k) => x - a[k]!)),
            ) / 0.15,
          ),
        );
        for (let i = 0; i <= steps; i++)
          for (let j = 0; j <= steps - i; j++) {
            const u = i / steps,
              v = j / steps,
              d = a.map((x, k) => x * u + b[k]! * v + c[k]! * (1 - u - v) - centre[k]!),
              cell = bin(d);
            surface[cell] = Math.max(surface[cell]!, Math.hypot(d[0]!, d[1]!, d[2]!));
          }
      }
      const radius = quantile(
        points.map(p => Math.hypot(p[0]! - centre[0]!, p[1]! - centre[1]!, p[2]! - centre[2]!)),
        0.5,
      );
      /** Signed distance of a point outside the globe's surface along its direction from the centre (mm). */
      const clearance = (p: number[]) => {
        const d = p.map((x, k) => x - centre[k]!);
        return Math.hypot(d[0]!, d[1]!, d[2]!) - (surface[bin(d)] || radius);
      };
      return { centre, radius, clearance };
    })
    .sort((a, b) => a.centre[0]! - b.centre[0]!) as [Eyeball, Eyeball];
}
interface Eyeball {
  centre: number[];
  radius: number;
  clearance: (p: number[]) => number;
}

export interface RegionMetrics {
  triangles: number;
  areaMm2: number;
  centroidIPD: number[];
  visibleFraction: number;
  grazingFraction: number;
  cellMm: { p50: number; p95: number; max: number };
  anisotropyP95: number;
  folds: { triangles: number; areaMm2: number; visibleMm2: number };
  eyelid?: { clearanceMinMm: number; clearanceP05Mm: number; aboveEyeFraction: number };
}

/** Placement, frontal visibility and effective resolution of each region; `resolution` = cells per UV unit. */
export function measureRegions(
  loaded: LoadedFace,
  classify: ReturnType<typeof regionClassifier>,
  resolution: (region: FaceRegion) => number,
  visibility = true,
) {
  const { triangles: list, positions } = triangles(loaded, classify);
  const [right, left] = eyeballs(loaded),
    ipd = Math.hypot(...left.centre.map((x, k) => x - right.centre[k]!));
  const origin = left.centre.map((x, k) => (x + right.centre[k]!) / 2),
    ex = left.centre.map((x, k) => (x - right.centre[k]!) / ipd);
  const up = [0, 1, 0].map((x, k) => x - ex[1]! * ex[k]!),
    upLength = Math.hypot(...up),
    ey = up.map(x => x / upLength);
  const ez = [ex[1]! * ey[2]! - ex[2]! * ey[1]!, ex[2]! * ey[0]! - ex[0]! * ey[2]!, ex[0]! * ey[1]! - ex[1]! * ey[0]!];
  const frame = (p: number[]) => {
    const d = p.map((x, k) => x - origin[k]!);
    return [ex, ey, ez].map(axis => d.reduce((s, x, k) => s + x * axis[k]!, 0));
  };
  // The UV1 orientation of most painted triangles; the other sign is a fold of the projection.
  const orientation = Math.sign(list.reduce((s, t) => s + t.uvSign, 0));
  const depth = visibility
    ? new FrontDepth(
        [loaded.skin, ...loaded.eyes, ...(loaded.teeth ? [loaded.teeth] : [])].map(mesh => ({
          positions: worldPositions(mesh),
          index: indexOf(mesh),
        })),
      )
    : null;
  const regions = {} as Record<FaceRegion, RegionMetrics>;
  for (const region of PAINTED) {
    const own = list.filter(t => t.region === region);
    if (!own.length) throw new Error(`${loaded.id} : région ${region} vide.`);
    const area = own.reduce((s, t) => s + t.area, 0),
      folds = own.filter(t => t.uvSign !== orientation);
    const centroid = [0, 1, 2].map(k => own.reduce((s, t) => s + t.centroid[k]! * t.area, 0) / area);
    const cells = own.filter(t => t.uvSign === orientation).map(t => t.sigma[0] / resolution(region));
    const metrics: RegionMetrics = {
      triangles: own.length,
      areaMm2: round(area, 1),
      centroidIPD: frame(centroid).map(x => round(x / ipd, 4)),
      visibleFraction: depth
        ? round(own.reduce((s, t) => s + (depth.visible(...t.centroid, t.normal[2]) ? t.area : 0), 0) / area, 4)
        : NaN,
      grazingFraction: round(
        own.reduce((s, t) => s + (t.normal.reduce((d, x, k) => d + x * ez[k]!, 0) < 0.3 ? t.area : 0), 0) / area,
        4,
      ),
      cellMm: {
        p50: round(quantile(cells, 0.5), 4),
        p95: round(quantile(cells, 0.95), 4),
        max: round(Math.max(...cells), 4),
      },
      anisotropyP95: round(
        quantile(
          own.filter(t => t.uvSign === orientation).map(t => t.sigma[0] / t.sigma[1]),
          0.95,
        ),
        2,
      ),
      folds: {
        triangles: folds.length,
        areaMm2: round(
          folds.reduce((s, t) => s + t.area, 0),
          2,
        ),
        visibleMm2: depth
          ? round(
              folds.filter(t => depth.visible(...t.centroid, t.normal[2])).reduce((s, t) => s + t.area, 0),
              2,
            )
          : NaN,
      },
    };
    if (region === 'rightEyelid' || region === 'leftEyelid') {
      const eye = region === 'rightEyelid' ? right : left,
        clearances: number[] = [];
      for (const t of own)
        for (const i of t.ids)
          clearances.push(eye.clearance([positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]));
      metrics.eyelid = {
        clearanceMinMm: round(Math.min(...clearances)),
        clearanceP05Mm: round(quantile(clearances, 0.05)),
        aboveEyeFraction: round(own.reduce((s, t) => s + (t.centroid[1] > eye.centre[1]! ? t.area : 0), 0) / area, 4),
      };
    }
    regions[region] = metrics;
  }
  const symmetry = Object.fromEntries(
    PAIRS.map(([r, l]) => {
      const a = regions[r],
        b = regions[l];
      return [
        `${r}/${l}`,
        {
          areaRatio: round(a.areaMm2 / b.areaMm2, 4),
          mirroredCentroidMm: round(
            Math.hypot(
              a.centroidIPD[0]! + b.centroidIPD[0]!,
              a.centroidIPD[1]! - b.centroidIPD[1]!,
              a.centroidIPD[2]! - b.centroidIPD[2]!,
            ) * ipd,
            2,
          ),
        },
      ];
    }),
  );
  // Pointe du nez : sommet le plus avant, lu sur la géométrie seule, donc indépendant de l'UV1 mesuré ici.
  let noseTip = [0, 0, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const p = frame([positions[i]!, positions[i + 1]!, positions[i + 2]!]);
    if (p[2]! > noseTip[2]!) noseTip = p;
  }
  return {
    ipdMm: round(ipd, 2),
    eyeRadiusMm: [round(right.radius), round(left.radius)],
    forward: ez.map(x => round(x, 4)),
    noseTipIPD: noseTip.map(x => round(x / ipd, 4)),
    regions,
    symmetry,
    triangles: list,
    depth,
  };
}

/**
 * Outer lip border against each face's own albedo. Frontal-visible samples within `band` mm of the border
 * between the lip regions and the face skin are split in two colour clusters (2-means in CIELAB, seeded by
 * each side). overPaint = inner band coloured like skin; underPaint = outer band coloured like lips.
 */
export async function lipBorder(loaded: LoadedFace, list: Triangle[], depth: FrontDepth, band = 2.5) {
  const image = await decodePNG(loaded.basecolor),
    uv0 = loaded.skin.geometry.getAttribute('uv'),
    raw = loaded.skin.geometry.getAttribute('position');
  const isLip = (t: Triangle) => t.region === 'upperLip' || t.region === 'lowerLip';
  const key = (i: number) => `${raw.getX(i)},${raw.getY(i)},${raw.getZ(i)}`,
    sides = new Map<string, number>();
  for (const t of list)
    if (isLip(t) || t.region === 'faceSkin')
      for (const i of t.ids) sides.set(key(i), (sides.get(key(i)) ?? 0) | (isLip(t) ? 1 : 2));
  const world = worldPositions(loaded.skin),
    borderMm = [...new Set(list.filter(isLip).flatMap(t => t.ids))]
      .filter(i => sides.get(key(i)) === 3)
      .map(i => [world[i * 3]!, world[i * 3 + 1]!, world[i * 3 + 2]!]);
  const near = (p: number[]) => {
    let d = Infinity;
    for (const q of borderMm) d = Math.min(d, Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!));
    return d;
  };
  const samples: { lab: number[]; weight: number; inside: boolean }[] = [];
  const bary = [
    [1 / 3, 1 / 3],
    [2 / 3, 1 / 6],
    [1 / 6, 2 / 3],
    [1 / 6, 1 / 6],
    [0.45, 0.45],
    [0.1, 0.45],
    [0.45, 0.1],
  ];
  for (const t of list) {
    if ((!isLip(t) && t.region !== 'faceSkin') || near(t.centroid) > band + 2) continue;
    for (const [a, b] of bary) {
      const w = [a!, b!, 1 - a! - b!],
        point = [0, 1, 2].map(k => w.reduce((s, x, j) => s + x * world[t.ids[j]! * 3 + k]!, 0));
      if (near(point) > band || !depth.visible(point[0]!, point[1]!, point[2]!, t.normal[2])) continue;
      const u = w.reduce((s, x, j) => s + x * uv0.getX(t.ids[j]!), 0),
        v = w.reduce((s, x, j) => s + x * uv0.getY(t.ids[j]!), 0);
      const k =
        (Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height))) * image.width +
          Math.min(image.width - 1, Math.max(0, Math.floor(u * image.width)))) *
        4;
      samples.push({
        lab: lab(image.pixels[k]!, image.pixels[k + 1]!, image.pixels[k + 2]!),
        weight: t.area / bary.length,
        inside: isLip(t),
      });
    }
  }
  const mean = (list: typeof samples) => {
    const w = list.reduce((s, x) => s + x.weight, 0);
    return [0, 1, 2].map(c => list.reduce((s, x) => s + x.lab[c]! * x.weight, 0) / w);
  };
  let lipColour = mean(samples.filter(x => x.inside)),
    skinColour = mean(samples.filter(x => !x.inside));
  const distance = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const lipLike = (x: (typeof samples)[number]) => distance(x.lab, lipColour) < distance(x.lab, skinColour);
  for (let iteration = 0; iteration < 20; iteration++) {
    const lips = samples.filter(lipLike),
      skin = samples.filter(x => !lipLike(x));
    if (!lips.length || !skin.length) break;
    lipColour = mean(lips);
    skinColour = mean(skin);
  }
  const share = (inside: boolean, lip: boolean) => {
    const side = samples.filter(x => x.inside === inside);
    return (
      side.filter(x => lipLike(x) === lip).reduce((s, x) => s + x.weight, 0) / side.reduce((s, x) => s + x.weight, 0)
    );
  };
  return {
    bandMm: band,
    samples: samples.length,
    borderVertices: borderMm.length,
    contrastDeltaE: round(distance(lipColour, skinColour), 2),
    lipLab: lipColour.map(x => round(x, 1)),
    skinLab: skinColour.map(x => round(x, 1)),
    overPaint: round(share(true, false), 4),
    underPaint: round(share(false, true), 4),
  };
}

/**
 * UV0 seams: split vertices at one position must carry the same UV1, or the makeup would crack along the seam.
 * Where only some copies are in the atlas, the other side is the atlas edge or a hidden UV0 island (nostril,
 * inner canthus, mouth). A hole is a frontal-visible unmapped triangle whose three corners all sit on painted
 * positions of a region: an unpainted gap surrounded by makeup.
 */
export function seams(loaded: LoadedFace, classify: ReturnType<typeof regionClassifier>, depth: FrontDepth) {
  const positions = loaded.skin.geometry.getAttribute('position'),
    uv1 = loaded.skin.geometry.getAttribute('uv1'),
    groups = new Map<string, number[]>();
  const key = (i: number) => `${positions.getX(i)},${positions.getY(i)},${positions.getZ(i)}`;
  for (let i = 0; i < positions.count; i++) {
    const group = groups.get(key(i));
    if (group) group.push(i);
    else groups.set(key(i), [i]);
  }
  const inside = (i: number) => uv1.getX(i) >= 0 && uv1.getX(i) <= 1 && uv1.getY(i) >= 0 && uv1.getY(i) <= 1;
  const painted = (i: number) =>
    groups.get(key(i))!.some(j => inside(j) && classify({ u: uv1.getX(j), v: 1 - uv1.getY(j) }) !== null);
  let split = 0,
    maxDelta = 0,
    mixed = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    split++;
    const mapped = group.filter(inside);
    if (mapped.length && mapped.length < group.length) mixed++;
    for (const i of mapped)
      for (const j of mapped)
        maxDelta = Math.max(maxDelta, Math.hypot(uv1.getX(i) - uv1.getX(j), uv1.getY(i) - uv1.getY(j)));
  }
  const index = indexOf(loaded.skin),
    world = worldPositions(loaded.skin);
  let holes = 0,
    holeArea = 0;
  for (let t = 0; t < index.length; t += 3) {
    const ids = [index[t]!, index[t + 1]!, index[t + 2]!];
    if (ids.every(inside) || !ids.every(painted)) continue;
    const p = ids.map(i => [world[i * 3]!, world[i * 3 + 1]!, world[i * 3 + 2]!]);
    const e1 = p[1]!.map((x, k) => x - p[0]![k]!),
      e2 = p[2]!.map((x, k) => x - p[0]![k]!);
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!],
      area = Math.hypot(n[0]!, n[1]!, n[2]!) / 2;
    const c = [0, 1, 2].map(k => (p[0]![k]! + p[1]![k]! + p[2]![k]!) / 3);
    if (!depth.visible(c[0]!, c[1]!, c[2]!, n[2]! / (2 * area || 1))) continue;
    holes++;
    holeArea += area;
  }
  return {
    splitPositions: split,
    maxUV1Delta: maxDelta,
    mixedMapping: mixed,
    visibleHoles: holes,
    visibleHoleMm2: round(holeArea, 2),
  };
}

/** Each UV0 point keeps the UV1 of MakeupNeutral: the transfer contract, checked on the loaded GLB. */
export function uv1Signature(loaded: LoadedFace) {
  const uv0 = loaded.skin.geometry.getAttribute('uv'),
    uv1 = loaded.skin.geometry.getAttribute('uv1'),
    map = new Map<string, Set<string>>();
  for (let i = 0; i < uv0.count; i++) {
    const key = `${uv0.getX(i)},${uv0.getY(i)}`,
      value = `${uv1.getX(i)},${uv1.getY(i)}`;
    const set = map.get(key);
    if (set) set.add(value);
    else map.set(key, new Set([value]));
  }
  return map;
}

/**
 * Joints between layers of one product at different densities (atlas-density-v1), sampled at 2048²:
 * points inside the product's regions read by no layer (gap) or by two (overlap). Widths in UV.
 */
export function densityJoints(face: CanonicalFace, regions: FaceRegion[], resolution: (region: FaceRegion) => number) {
  const size = 2048,
    mask = buildMask(face, size, 'p1-regions-v2'),
    codes = regions.map(regionCode);
  const grids = regions.map(region => gridOf(face, region, resolution(region)));
  const covered = (x: number, y: number) => {
    let n = 0;
    grids.forEach((g, k) => {
      // Same reading as PaintAtlas.cellReader: sample centre nudged by 1e-3 cell.
      const gx = Math.floor(((x + 0.5) / size) * g.resolution - 1e-3) - g.x0,
        gy = Math.floor(((y + 0.5) / size) * g.resolution - 1e-3) - g.y0;
      if (gx >= 0 && gy >= 0 && gx < g.width && gy < g.height && g.mask[gy * g.width + gx] === codes[k]) n++;
    });
    return n;
  };
  const state = new Uint8Array(size * size); // 1 gap, 2 overlap
  let gaps = 0,
    overlaps = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!codes.includes(mask[i]!)) continue;
      const n = covered(x, y);
      if (n === 0) {
        state[i] = 1;
        gaps++;
      } else if (n > 1) {
        state[i] = 2;
        overlaps++;
      }
    }
  // Thickness of a joint: at each flagged sample, the shorter of its horizontal and vertical runs.
  const width = (kind: number) => {
    const row = new Uint16Array(size * size),
      column = new Uint16Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size;) {
        if (state[y * size + x] !== kind) {
          x++;
          continue;
        }
        let end = x;
        while (end < size && state[y * size + end] === kind) end++;
        for (let k = x; k < end; k++) row[y * size + k] = end - x;
        x = end;
      }
    for (let x = 0; x < size; x++)
      for (let y = 0; y < size;) {
        if (state[y * size + x] !== kind) {
          y++;
          continue;
        }
        let end = y;
        while (end < size && state[end * size + x] === kind) end++;
        for (let k = y; k < end; k++) column[k * size + x] = end - y;
        y = end;
      }
    let best = 0;
    for (let i = 0; i < state.length; i++) if (state[i] === kind) best = Math.max(best, Math.min(row[i]!, column[i]!));
    return best / size;
  };
  return {
    gapAreaUV: gaps / size / size,
    overlapAreaUV: overlaps / size / size,
    gapWidthUV: width(1),
    overlapWidthUV: width(2),
  };
}

/** Region grids and the 1024² v2 mask (resolution 0), built once per canonical face. */
const grids = new WeakMap<CanonicalFace, Map<string, RegionGrid>>();
function gridOf(face: CanonicalFace, region: FaceRegion, resolution: number): RegionGrid {
  let cache = grids.get(face);
  if (!cache) grids.set(face, (cache = new Map()));
  const key = `${region}@${resolution}`;
  let grid = cache.get(key);
  if (!grid)
    cache.set(
      key,
      (grid = resolution
        ? regionGrid(face, 'p1-regions-v2', region, resolution)
        : {
            region,
            resolution: 1024,
            x0: 0,
            y0: 0,
            width: 1024,
            height: 1024,
            mask: buildMask(face, 1024, 'p1-regions-v2'),
          }),
    );
  return grid;
}

/**
 * Deposit across a region boundary, as the studio paints it: one pointer path, cut into one stroke per
 * region (Studio.paintPointer), replayed by the CPU solver without a finite reserve so that the deposit per
 * stamp is constant. `deficit` = 1 − minimum near the boundary / plateau on both sides.
 */
export function seamProfile(
  face: CanonicalFace,
  product: string,
  from: CanonicalUV,
  to: CanonicalUV,
  radiusUV: number,
) {
  const classify = regionClassifier(face, 'p1-regions-v2'),
    steps = Math.round(Math.hypot(to.u - from.u, to.v - from.v) / 0.002);
  const at = (t: number) => ({ u: from.u + (to.u - from.u) * t, v: from.v + (to.v - from.v) * t });
  const look = createStudyLook(kitFrom(CATALOG, [product])) as DensityLook;
  let current: BrushStroke | null = null,
    tick = 0;
  for (let i = 0; i <= steps; i++) {
    const uv = at(i / steps),
      region = classify(uv);
    if (!region) {
      current = null;
      continue;
    }
    if (current?.layerId !== `${product}-${region}`) {
      current = {
        id: `seam-${look.strokes.length}`,
        layerId: `${product}-${region}`,
        mode: 'deposit',
        radiusUV,
        load: 0.65,
        seed: 7,
        applicator: 'precision-tip',
        material: { model: 'surface-film-v1' },
        samples: [],
      };
      look.strokes.push(current);
    }
    current.samples.push({ uv, pressure: 0.6, angleRad: 0, tMs: tick * 33, simulationTick: tick });
    tick++;
  }
  look.simulation.tick = tick;
  const atlas = new PaintAtlas(1024, gridOf(face, 'faceSkin', 0).mask, (region, resolution) =>
    gridOf(face, region, resolution),
  );
  atlas.configureSimulation(look);
  replayFilmTimeline(look, atlas);
  const samples = Math.round(Math.hypot(to.u - from.u, to.v - from.v) / 0.0005),
    profile: { t: number; region: FaceRegion | null; pigment: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples,
      uv = at(t);
    let pigment = 0;
    for (const layer of look.layers) {
      const field = atlas.materialFields.get(layer.id);
      if (!field) continue;
      const g = atlas.gridOf(layer.id),
        x = Math.floor(uv.u * g.resolution - 1e-3) - g.x0,
        y = Math.floor((1 - uv.v) * g.resolution - 1e-3) - g.y0;
      if (x >= 0 && y >= 0 && x < g.width && y < g.height && g.mask[y * g.width + x])
        pigment += field[(y * g.width + x) * 4]!;
    }
    profile.push({ t, region: classify(uv), pigment });
  }
  const length = Math.hypot(to.u - from.u, to.v - from.v),
    boundary = profile.findIndex((p, i) => i > 0 && p.region !== profile[i - 1]!.region);
  const near = (p: (typeof profile)[number], lo: number, hi: number) => {
    const d = (p.t - profile[boundary]!.t) * length;
    return d >= lo && d <= hi;
  };
  const median = (list: number[]) => quantile(list, 0.5);
  const plateau = Math.min(
    median(profile.filter(p => near(p, -2.5 * radiusUV, -1.5 * radiusUV)).map(p => p.pigment)),
    median(profile.filter(p => near(p, 1.5 * radiusUV, 2.5 * radiusUV)).map(p => p.pigment)),
  );
  const band = profile.filter(p => near(p, -1.5 * radiusUV, 1.5 * radiusUV));
  return {
    regions: [...new Set(look.strokes.map(s => s.layerId))],
    strokes: look.strokes.length,
    plateau: round(plateau, 5),
    minimum: round(Math.min(...band.map(p => p.pigment)), 5),
    deficit: round(1 - Math.min(...band.map(p => p.pigment)) / plateau, 3),
    bandUV: round((band.filter(p => p.pigment < 0.9 * plateau).length * length) / samples, 4),
    boundary: profile[boundary]!.t,
  };
}
