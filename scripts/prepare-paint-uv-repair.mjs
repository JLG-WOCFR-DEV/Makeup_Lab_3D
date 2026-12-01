// skin-uv1-repair-v1 (lot 6, 1er décembre 2026) : correctif local et versionné des triangles retournés ou qui se
// recouvrent de l'UV de peinture de la peau MetaHuman (coins des yeux, plis de paupière prolongés, ailes du nez,
// commissures). Il est calculé hors ligne pour chacun des neuf visages, sur l'UV réellement lu par une nouvelle étude
// (UV1 + prolongement de paupière face-motion-v1 + raccord alar-mapping-v1), puis écrit à côté des assets (ignorés par
// git) : `paint-uv-repair.json` et `paint-uv-repair.<sha12>.bin`. Seuls les sommets déplacés et les sommets des poches
// alaires y figurent ; UV0, UV1, géométrie, indices et morphs ne changent jamais. Le studio ne l'applique qu'aux études
// qui portent `paintMapping: skin-uv1-repair-v1` (MakeupLook v0.24).
// Usage : node scripts/prepare-paint-uv-repair.mjs [visage,visage…] [--check]   (--check : ne rien écrire)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readGlb, readFaceMotion, paintUV } from './paint-uv-repair/paint-mesh.mjs';
import { paintMesh, orientationOf, faults, boundaryLoops, area3 } from './paint-uv-repair/mesh-faults.mjs';
import { untangle } from './paint-uv-repair/untangle.mjs';

export const PAINT_UV_REPAIR = {
  model: 'skin-uv1-repair-v1',
  virtualEps: 0.1,
  rings: [1, 2, 3, 4, 6, 8, 12],
  snapTexels: 0.25,
};
const FACES = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya'];
const root = new URL('../apps/web-studio/public/assets/avatars/', import.meta.url).pathname;
const args = process.argv.slice(2),
  check = args.includes('--check'),
  only = args.find(a => !a.startsWith('--'));
const list = only ? only.split(',') : FACES,
  summary = {};

function measure(skin, uv, valid) {
  const mesh = paintMesh(skin, { uv, valid }),
    P = mesh.nodes.map(n => n.p),
    Q = mesh.nodes.map(n => n.uv),
    pn = mesh.nodes.map(n => n.pnode);
  const o = orientationOf(P, Q, mesh.faces),
    f = faults(P, Q, mesh.faces, pn, o);
  const total = mesh.faces.reduce((s, x) => s + area3(P, x), 0),
    bad = [...f.all].reduce((s, t) => s + area3(P, mesh.faces[t]), 0);
  return {
    triangles: mesh.faces.length,
    flipped: f.flipped.size,
    overlapping: f.overlapping.size,
    overlappingPairs: f.pairs,
    faulty: f.all.size,
    faultyAreaShare: +(bad / total).toFixed(5),
  };
}

for (const face of list) {
  const dir = root + face + '/',
    manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
  const skin = readGlb(dir + manifest.geometry);
  if (skin.sha256 !== manifest.sha256) throw new Error(`${face} : GLB différent du manifeste.`);
  const fm = readFaceMotion(dir, skin.sha256),
    count = skin.uv1.length / 2;
  const base = paintUV(skin, fm, false),
    full = paintUV(skin, fm, true);
  const t0 = Date.now(),
    mesh = paintMesh(skin, full),
    P = mesh.nodes.map(n => n.p),
    Q = mesh.nodes.map(n => n.uv),
    pn = mesh.nodes.map(n => n.pnode);
  const orientation = orientationOf(P, Q, mesh.faces);
  const r = untangle(
    { P, Q, faces: mesh.faces, pnodeOf: pn, seam: mesh.seam, orientation },
    { rings: PAINT_UV_REPAIR.rings, snapTexels: PAINT_UV_REPAIR.snapTexels, log: () => {} },
  );
  // Entrées : instances des nœuds déplacés + toutes les instances des poches alaires (valeurs finales Float32, v glTF).
  const entries = new Map();
  for (const v of r.moved)
    for (const i of mesh.nodes[v].instances) entries.set(i, [Math.fround(r.Q[v][0]), Math.fround(1 - r.Q[v][1])]);
  for (let i = 0; i < count; i++)
    if (full.pocket[i] && !entries.has(i)) entries.set(i, [full.uv[i * 2], full.uv[i * 2 + 1]]);
  const ids = Uint32Array.from([...entries.keys()].sort((a, b) => a - b)),
    n = ids.length;
  const coords = new Float32Array(n * 2),
    flags = new Uint32Array(n);
  ids.forEach((id, k) => {
    const [u, v] = entries.get(id);
    coords[k * 2] = u;
    coords[k * 2 + 1] = v;
    flags[k] = full.pocket[id];
  });
  // Contrôle sur les valeurs stockées, avec et sans raccord alaire (poches exclues hors raccord).
  const apply = (paint, alar) => {
    const uv = Float32Array.from(paint.uv),
      valid = Uint8Array.from(paint.valid);
    ids.forEach((id, k) => {
      if (flags[k] && !alar) return;
      uv[id * 2] = coords[k * 2];
      uv[id * 2 + 1] = coords[k * 2 + 1];
      valid[id] = 1;
    });
    return { uv, valid };
  };
  const loops = boundaryLoops(P, mesh.faces).loops,
    outer = new Set(loops[0]);
  // Distance en anneaux au bord extérieur (collier skin-boundary-v1) des nœuds déplacés.
  const neighbours = Array.from({ length: P.length }, () => new Set());
  for (const f of mesh.faces) for (const a of f) for (const b of f) if (a !== b) neighbours[a].add(b);
  const ring = new Int32Array(P.length).fill(-1),
    queue = [...outer];
  for (const v of outer) ring[v] = 0;
  for (let at = 0; at < queue.length; at++)
    for (const u of neighbours[queue[at]])
      if (ring[u] < 0) {
        ring[u] = ring[queue[at]] + 1;
        queue.push(u);
      }
  const shifts = [...r.moved]
    .map(v => Math.hypot(r.Q[v][0] - Q[v][0], r.Q[v][1] - Q[v][1]) * 1024)
    .sort((a, b) => a - b);
  const q = p => +(shifts[Math.min(shifts.length - 1, Math.floor(shifts.length * p))] ?? 0).toFixed(2);
  const stats = {
    uv1Only: measure(
      skin,
      skin.uv1,
      Uint8Array.from({ length: count }, (_, i) =>
        skin.uv1[i * 2] >= 0 && skin.uv1[i * 2] <= 1 && skin.uv1[i * 2 + 1] >= 0 && skin.uv1[i * 2 + 1] <= 1 ? 1 : 0,
      ),
    ),
    before: { paint: measure(skin, base.uv, base.valid), paintAlar: measure(skin, full.uv, full.valid) },
    after: {
      paint: measure(skin, ...Object.values(apply(base, false))),
      paintAlar: measure(skin, ...Object.values(apply(full, true))),
    },
    paintNodes: mesh.nodes.length,
    movedNodes: r.moved.size,
    movedShare: +(r.moved.size / mesh.nodes.length).toFixed(4),
    snappedBack: r.snapped,
    movedInstances: [...r.moved].reduce((s, v) => s + mesh.nodes[v].instances.length, 0),
    pocketInstances: flags.reduce((s, x) => s + x, 0),
    shiftTexels: { median: q(0.5), p95: q(0.95), max: +(shifts.at(-1) ?? 0).toFixed(2) },
    minRingsFromOuterBoundary: Math.min(...[...r.moved].map(v => ring[v])),
    passes: r.report,
    ms: Date.now() - t0,
  };
  if (stats.after.paint.faulty || stats.after.paintAlar.faulty)
    throw new Error(
      `${face} : correctif incomplet (${stats.after.paint.faulty} / ${stats.after.paintAlar.faulty} triangles fautifs).`,
    );
  const bytes = Buffer.concat([Buffer.from(ids.buffer), Buffer.from(coords.buffer), Buffer.from(flags.buffer)]);
  const sha256 = createHash('sha256').update(bytes).digest('hex'),
    file = `paint-uv-repair.${sha256.slice(0, 12)}.bin`;
  const meta = {
    model: PAINT_UV_REPAIR.model,
    geometrySha256: manifest.sha256,
    faceMotionSha256: fm?.meta.sha256 ?? null,
    vertices: count,
    count: n,
    file,
    bytes: bytes.length,
    sha256,
    layout: { ids: 0, coordinates: n * 4, flags: n * 12 },
    coordinates: 'lidUV-gltf-v',
    flags: { pocket: 1 },
    solver: {
      energy: 'garanzha-2021-foldover-free',
      theta: 0.5,
      virtualWeight: 0.05,
      virtualEps: PAINT_UV_REPAIR.virtualEps,
      rings: PAINT_UV_REPAIR.rings,
      snapTexels: PAINT_UV_REPAIR.snapTexels,
    },
    stats,
    preparedAt: new Date().toISOString(),
  };
  summary[face] = { file, ...stats, passes: undefined };
  console.log(
    face,
    JSON.stringify({
      before: stats.before.paintAlar.faulty,
      after: stats.after.paintAlar.faulty,
      moved: stats.movedNodes,
      share: stats.movedShare,
      shift: stats.shiftTexels,
      ring: stats.minRingsFromOuterBoundary,
      ms: stats.ms,
    }),
  );
  if (check) continue;
  // Additif : un fichier binaire déjà présent n'est jamais réécrit (nom = empreinte du contenu).
  if (!existsSync(dir + file)) writeFileSync(dir + file, bytes);
  writeFileSync(dir + 'paint-uv-repair.json', JSON.stringify(meta, null, 1) + '\n');
}
mkdirSync(new URL('../output/lot6-uv1/', import.meta.url), { recursive: true });
writeFileSync(
  new URL(`../output/lot6-uv1/repair-${check ? 'check' : 'prepared'}.json`, import.meta.url),
  JSON.stringify(summary, null, 1),
);
