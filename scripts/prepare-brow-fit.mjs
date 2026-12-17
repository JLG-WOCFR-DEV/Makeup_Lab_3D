import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// node scripts/prepare-brow-fit.mjs [--fit v2|v3] [face-id ...]
// epic-brow-cards-v1 fit: lays the raw Epic eyebrow cards (scripts/prepare-brow-cards.py) on every face.
// 1. Template → MakeupNeutral: translation and lateral scale that bring the cards onto the brow landmarks
//    of the canonical mapping (UV1), per style (the Epic templates do not share a height).
// 2. Binding: each card vertex is projected on the neutral skin; it keeps the UV0 of its closest point
//    and its height above the skin, clamped to [MIN_MM, MAX_MM].
// 3. Every face: the same UV0 point on its skin (same UV0 layout, located in 2D) plus the same height
//    along its normal. Like Unreal's groom binding, but static. Writes avatars/<face>/brows/, never the manifest.
const MODEL = 'epic-brow-cards-v1',
  MIN_MM = 0.25,
  MAX_MM = 2.5;
// brow-fit-v2 (21 novembre) : la v1 bornait chaque sommet à 2,5 mm. Les gabarits flottant de 3 à 6 mm, presque
// toute la nappe restait à 2,5 mm de la peau, racines comprises. La v2 pose la racine de chaque carte (son sommet
// le plus bas) sur la peau, garde son relief atténué et allonge chaque poil depuis sa racine. Écrit brows.v2.json,
// sans toucher brows.json ni les binaires v1.
const argv = process.argv.slice(2),
  fitIndex = argv.indexOf('--fit');
const FIT = fitIndex >= 0 ? argv[fitIndex + 1] : 'v1';
if (FIT !== 'v1' && FIT !== 'v2' && FIT !== 'v3') throw new Error('Ajustement inconnu.');
const FIT_V2 = { model: 'brow-fit-v2', rootMm: 0.05, rise: 0.5, maxMm: 1.2, lengthScale: 1.25 };
// brow-fit-v3 : la racine est la rangée de V natif minimal, celle que le coiffage tient fixe (fiber-groom).
const FIT_V3 = {
  model: 'brow-fit-v3',
  rootMm: 0.05,
  rise: 0.5,
  maxMm: 1.2,
  lengthScale: Number(process.env.BROW_LENGTH ?? 1.25),
};
const FIT_PARAMS = FIT === 'v3' ? FIT_V3 : FIT_V2;
// A targeted batch leaves already qualified faces untouched.
// Retirer « --fit <version> » seulement s'il est présent : sinon le premier visage demandé était ignoré.
const requestedFaces = fitIndex >= 0 ? argv.filter((_, i) => i !== fitIndex && i !== fitIndex + 1) : argv;
if (requestedFaces.some(id => !/^[a-z][a-z0-9-]*$/.test(id))) throw new Error('Identifiant de visage invalide.');
const FACES = requestedFaces.length
  ? [...new Set(requestedFaces)]
  : ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri'];
// Canonical brow landmarks: upper and lower lines of both brows.
const BROW = [70, 63, 105, 66, 107, 46, 53, 52, 65, 55, 300, 293, 334, 296, 336, 276, 283, 282, 295, 285];
const avatars = new URL('../apps/web-studio/public/assets/avatars/', import.meta.url);
const browManifest = JSON.parse(await readFile(new URL('brows/manifest.json', avatars), 'utf8'));
if (browManifest.model !== MODEL) throw new Error('Manifest de sourcils inattendu.');

/** Canonical landmark UVs (vt of each vertex), as packages/face-canonical parses them. */
const obj = await readFile(
  new URL('canonical/canonical_face_model.obj', new URL('../apps/web-studio/public/assets/', import.meta.url)),
  'utf8',
);
const texcoords = [],
  landmarkUv = new Map();
for (const row of obj.split(/\r?\n/)) {
  const [tag, ...parts] = row.trim().split(/\s+/);
  if (tag === 'vt') texcoords.push(parts.map(Number));
  if (tag === 'f')
    for (const part of parts) {
      const [v, t] = part.split('/').map(n => Number(n) - 1);
      landmarkUv.set(v, texcoords[t]);
    }
}

async function skinOf(id) {
  const directory = new URL(id + '/', avatars);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
  const file = await readFile(new URL(manifest.geometry, directory));
  if (createHash('sha256').update(file).digest('hex') !== manifest.sha256) throw new Error(`GLB modifié : ${id}`);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
  scene.updateMatrixWorld(true);
  let skin;
  scene.traverse(object => {
    if (object.isMesh && object.material.userData.makeupSurface === 'skin') skin = object;
  });
  const geometry = skin.geometry,
    position = geometry.getAttribute('position'),
    index = geometry.index;
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.matrixWorld),
  );
  const triangles = [];
  for (let i = 0; i < index.count; i += 3) triangles.push([index.getX(i), index.getX(i + 1), index.getX(i + 2)]);
  return {
    id,
    directory,
    manifest,
    points,
    triangles,
    uv0: geometry.getAttribute('uv'),
    uv1: geometry.getAttribute('uv1'),
  };
}

/** World point of a canonical landmark: the mapped vertex nearest in UV1 (the GLB stores glTF V). */
function landmark(skin, id) {
  const [u, v] = landmarkUv.get(id);
  let best = -1,
    distance = Infinity;
  for (let i = 0; i < skin.uv1.count; i++) {
    const d = (skin.uv1.getX(i) - u) ** 2 + (1 - skin.uv1.getY(i) - v) ** 2;
    if (d < distance) {
      distance = d;
      best = i;
    }
  }
  if (distance > 1e-4) throw new Error(`Repère ${id} hors du mapping.`);
  return skin.points[best];
}

// Closest point on a triangle (Ericson, Real-Time Collision Detection 5.1.5), with barycentric weights.
const ab = new THREE.Vector3(),
  ac = new THREE.Vector3(),
  ap = new THREE.Vector3(),
  bp = new THREE.Vector3(),
  cp = new THREE.Vector3();
function closestOnTriangle(p, a, b, c) {
  ab.subVectors(b, a);
  ac.subVectors(c, a);
  ap.subVectors(p, a);
  const d1 = ab.dot(ap),
    d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  bp.subVectors(p, b);
  const d3 = ab.dot(bp),
    d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [1 - v, v, 0];
  }
  cp.subVectors(p, c);
  const d5 = ab.dot(cp),
    d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [1 - w, 0, w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [0, 1 - w, w];
  }
  const denom = 1 / (va + vb + vc),
    v = vb * denom,
    w = vc * denom;
  return [1 - v - w, v, w];
}
const mix3 = (points, [a, b, c], [wa, wb, wc]) =>
  points[a].clone().multiplyScalar(wa).addScaledVector(points[b], wb).addScaledVector(points[c], wc);
const faceNormal = (points, [a, b, c]) =>
  new THREE.Vector3()
    .subVectors(points[b], points[a])
    .cross(new THREE.Vector3().subVectors(points[c], points[a]))
    .normalize();

/** Triangles near the brows only: projection stays local and fast. */
function region(skin, centre, radius) {
  return skin.triangles.filter(t => t.some(i => skin.points[i].distanceTo(centre) < radius));
}
function project(skin, triangles, p) {
  let best = null;
  for (const t of triangles) {
    const w = closestOnTriangle(p, skin.points[t[0]], skin.points[t[1]], skin.points[t[2]]);
    const q = mix3(skin.points, t, w),
      d = q.distanceToSquared(p);
    if (!best || d < best.d) best = { t, w, q, d };
  }
  return best;
}
/** Locates a UV0 point among the triangles of a face (same UV0 layout, possibly other triangulation). */
function locate(skin, triangles, u, v) {
  let best = null;
  for (const t of triangles) {
    const [a, b, c] = t.map(i => [skin.uv0.getX(i), skin.uv0.getY(i)]);
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(det) < 1e-14) continue;
    const wa = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / det;
    const wb = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / det,
      wc = 1 - wa - wb;
    const outside = Math.max(0, -wa, -wb, -wc);
    if (!best || outside < best.outside) best = { t, w: [wa, wb, wc], outside };
    if (outside === 0) break;
  }
  return best;
}

const neutral = await skinOf('makeup-neutral');
const neutralBrows = BROW.map(id => landmark(neutral, id));
const neutralCentre = neutralBrows.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(BROW.length);
const neutralSpan = landmark(neutral, 70).distanceTo(landmark(neutral, 300));
const neutralRegion = region(neutral, neutralCentre, 0.07);
const faces = [];
for (const id of FACES) {
  const skin = id === 'makeup-neutral' ? neutral : await skinOf(id);
  const centre = BROW.map(i => landmark(skin, i))
    .reduce((s, p) => s.add(p), new THREE.Vector3())
    .divideScalar(BROW.length);
  faces.push({ skin, triangles: region(skin, centre, 0.07) });
}

const report = {};
for (const [style, entry] of Object.entries(browManifest.styles)) {
  const file = await readFile(new URL('brows/' + entry.geometry, avatars));
  if (createHash('sha256').update(file).digest('hex') !== entry.files[entry.geometry].sha256)
    throw new Error(`Sourcils modifiés : ${style}`);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
  scene.updateMatrixWorld(true);
  const template = [],
    cards = [],
    nativeV = [];
  scene.traverse(object => {
    if (!object.isMesh) return;
    const position = object.geometry.getAttribute('position'),
      index = object.geometry.index,
      base = template.length,
      native = object.geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i++) {
      template.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
      nativeV.push(native.getY(i));
    }
    // Cartes = composantes connexes des triangles, pour la v2.
    const parent = Array.from({ length: position.count }, (_, i) => i),
      find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let k = 0; k < index.count; k += 3) {
      const a = find(index.getX(k));
      parent[find(index.getX(k + 1))] = a;
      parent[find(index.getX(k + 2))] = a;
    }
    const groups = new Map();
    for (let i = 0; i < position.count; i++) {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(base + i);
    }
    cards.push(...groups.values());
  });
  // 1. Template → neutral: centre on the brow landmarks; lateral scale from the outer brow span.
  const box = new THREE.Box3().setFromPoints(template),
    centre = box.getCenter(new THREE.Vector3());
  const scaleX = (neutralSpan / (box.max.x - box.min.x)) * 1.08;
  const placed = template.map(
    p =>
      new THREE.Vector3(
        (p.x - centre.x) * scaleX + neutralCentre.x,
        p.y - centre.y + neutralCentre.y,
        p.z - centre.z + neutralCentre.z,
      ),
  );
  const heightOf = p => {
    const hit = project(neutral, neutralRegion, p);
    return { hit, raw: p.clone().sub(hit.q).dot(faceNormal(neutral.points, hit.t)) };
  };
  let heights = null;
  if (FIT === 'v2' || FIT === 'v3') {
    // v2 : racine = sommet le plus bas. v3 : rangée de V natif minimal, comme fiber-groom ; à défaut, le sommet le plus bas.
    const raw = placed.map(p => heightOf(p).raw);
    const rootsOf = card => {
      if (FIT === 'v3') {
        const low = Math.min(...card.map(i => nativeV[i])),
          high = Math.max(...card.map(i => nativeV[i]));
        if (high - low >= 1e-6) return card.filter(i => (nativeV[i] - low) / (high - low) < 0.001);
      }
      return [card.reduce((best, i) => (raw[i] < raw[best] ? i : best), card[0])];
    };
    const roots = cards.map(rootsOf);
    cards.forEach((card, k) => {
      const root = roots[k].reduce((sum, i) => sum.add(placed[i]), new THREE.Vector3()).divideScalar(roots[k].length);
      for (const i of card) placed[i].sub(root).multiplyScalar(FIT_PARAMS.lengthScale).add(root);
    });
    const lifted = placed.map(p => heightOf(p).raw);
    heights = new Float64Array(placed.length);
    cards.forEach((card, k) => {
      const low =
        FIT === 'v3'
          ? roots[k].reduce((sum, i) => sum + lifted[i], 0) / roots[k].length
          : Math.min(...card.map(i => lifted[i]));
      // v3 : toute la rangée racine est posée à rootMm, même si elle est inclinée ; le relief du reste part d'elle.
      const anchored = FIT === 'v3' ? new Set(roots[k]) : null;
      for (const i of card)
        heights[i] =
          (FIT_PARAMS.rootMm +
            (anchored?.has(i)
              ? 0
              : THREE.MathUtils.clamp(
                  (lifted[i] - low) * 1000 * FIT_PARAMS.rise,
                  0,
                  FIT_PARAMS.maxMm - FIT_PARAMS.rootMm,
                ))) /
          1000;
    });
  }
  // 2. Binding on the neutral skin: UV0 of the closest point and clamped height (v1) or card profile (v2).
  const binding = placed.map((p, index) => {
    const { hit, raw } = heightOf(p);
    const height = heights ? heights[index] : THREE.MathUtils.clamp(raw, MIN_MM / 1000, MAX_MM / 1000);
    const u = hit.t.reduce((s, i, k) => s + neutral.uv0.getX(i) * hit.w[k], 0),
      v = hit.t.reduce((s, i, k) => s + neutral.uv0.getY(i) * hit.w[k], 0);
    return { u, v, height, drift: Math.sqrt(hit.d) };
  });
  report[style] = {
    scaleX: +scaleX.toFixed(4),
    shift: neutralCentre
      .clone()
      .sub(centre)
      .toArray()
      .map(v => +v.toFixed(4)),
    vertices: template.length,
    medianDriftMm: +(binding.map(b => b.drift).sort((a, b) => a - b)[binding.length >> 1] * 1000).toFixed(2),
    faces: {},
  };
  // 3. Each face: same UV0 point and height.
  for (const { skin, triangles } of faces) {
    const positions = new Float32Array(binding.length * 3);
    let worst = 0;
    binding.forEach(({ u, v, height }, i) => {
      // Les poils épars d'un groom large (Clairsemés) se lient parfois près du bord de la zone des sourcils
      // du neutre, hors de celle d'un visage plus étroit : chercher alors dans toute sa peau. Les styles déjà
      // posés trouvaient tous leur point dans la zone : leurs positions ne changent pas.
      let hit = locate(skin, triangles, u, v);
      if (hit.outside > 1e-3) hit = locate(skin, skin.triangles, u, v);
      worst = Math.max(worst, hit.outside);
      const w = hit.w.map(x => Math.max(0, x)),
        sum = w[0] + w[1] + w[2];
      const point = mix3(
        skin.points,
        hit.t,
        w.map(x => x / sum),
      ).addScaledVector(faceNormal(skin.points, hit.t), height);
      positions.set(point.toArray(), i * 3);
    });
    if (worst > 1e-3) throw new Error(`${skin.id}/${style} : point UV0 hors de la peau (${worst}).`);
    const bytes = new Uint8Array(positions.buffer),
      digest = createHash('sha256').update(bytes).digest('hex');
    const folder = new URL('brows/', skin.directory);
    await mkdir(folder, { recursive: true });
    const name = `${style}.${digest.slice(0, 12)}.bin`;
    await writeFile(new URL(name, folder), bytes);
    report[style].faces[skin.id] = { file: name, sha256: digest, bytes: bytes.length };
  }
}
for (const { skin } of faces) {
  const styles = Object.fromEntries(
    Object.entries(report).map(([style, entry]) => [
      style,
      {
        ...entry.faces[skin.id],
        vertices: entry.vertices,
        geometrySha256: browManifest.styles[style].files[browManifest.styles[style].geometry].sha256,
      },
    ]),
  );
  const metadata = {
    model: MODEL,
    ...(FIT === 'v1' ? { heightMm: [MIN_MM, MAX_MM] } : { fit: FIT_PARAMS }),
    geometrySha256: skin.manifest.sha256,
    encoding: 'float32-xyz-metres',
    styles,
    preparedAt: new Date().toISOString(),
  };
  await writeFile(
    new URL(FIT === 'v1' ? 'brows/brows.json' : `brows/brows.${FIT}.json`, skin.directory),
    JSON.stringify(metadata, null, 2) + '\n',
  );
}
console.log(
  JSON.stringify(
    Object.fromEntries(Object.entries(report).map(([style, { faces: _, ...rest }]) => [style, rest])),
    null,
    1,
  ),
);
