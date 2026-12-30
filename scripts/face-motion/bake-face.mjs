// Cuisson des poses du rig Epic local (head.dna) sur les GLB web : lecture d'un visage, correspondance des sommets,
// canal de morph creux et quantifié. Partagé par `prepare-face-motion.mjs` et `prepare-open-smile.mjs`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readDNA } from './dna-reader.mjs';
import { readGLB } from './glb-reader.mjs';
import { RigPose } from './rig-pose.mjs';
import { vertexMatcher } from './vertex-match.mjs';

export const AVATARS = join(import.meta.dirname, '../../apps/web-studio/public/assets/avatars');
export const SOURCES = join(import.meta.dirname, '../../assets-source/metahuman');
export const FACES = {
  'makeup-neutral': 'MakeupNeutral',
  vivian: 'Vivian',
  aoi: 'Aoi',
  lani: 'Lani',
  zuri: 'Zuri',
  aera: 'Aera',
  asha: 'Asha',
  ada: 'Ada',
  tuya: 'Tuya',
};
const NORMAL_AGREEMENT = 0.995,
  FOLD_MOVE = 0.02,
  MATCH_TOLERANCE = 0.002,
  POSITION_FLOOR = 0.0004,
  NORMAL_FLOOR = 0.002;

export function dnaPath(id) {
  const name = FACES[id];
  if (id === 'makeup-neutral') return join(SOURCES, 'dcc-20261023_234843/MakeupNeutral/head.dna');
  const root = join(SOURCES, 'faces', name);
  const runs = readdirSync(root)
    .filter(entry => entry.startsWith('dcc-'))
    .sort()
    .reverse();
  const run = runs.find(entry => existsSync(join(root, entry, name, 'head.dna')));
  if (!run) throw new Error(`head.dna absent pour ${name}.`);
  return join(root, run, name, 'head.dna');
}

/** Normales par sommet DNA, pondérées par l’aire ; un polygone est découpé en éventail. */
function vertexNormals(mesh, positions) {
  const out = new Float32Array(positions.length),
    map = mesh.layouts.positions;
  for (const face of mesh.faces) {
    const a = map[face[0]] * 3;
    for (let i = 1; i + 1 < face.length; i++) {
      const b = map[face[i]] * 3,
        c = map[face[i + 1]] * 3;
      const ux = positions[b] - positions[a],
        uy = positions[b + 1] - positions[a + 1],
        uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a],
        vy = positions[c + 1] - positions[a + 1],
        vz = positions[c + 2] - positions[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        out[k] += nx;
        out[k + 1] += ny;
        out[k + 2] += nz;
      }
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const length = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= length;
    out[i + 1] /= length;
    out[i + 2] /= length;
  }
  return out;
}

function restPositions(mesh) {
  const count = mesh.positions.x.length,
    out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = mesh.positions.x[i];
    out[i * 3 + 1] = mesh.positions.y[i];
    out[i * 3 + 2] = mesh.positions.z[i];
  }
  return out;
}

function glbSurfaces(directory, manifest, lashes) {
  const surfaces = [];
  const add = (file, filter) => {
    const { json, acc } = readGLB(join(directory, file));
    for (const mesh of json.meshes)
      for (const [primitive, p] of mesh.primitives.entries()) {
        const material = json.materials[p.material].name,
          positions = acc(p.attributes.POSITION);
        const surface = filter(material, positions);
        if (!surface) continue;
        surfaces.push({
          id: surface.id,
          dna: surface.dna,
          file,
          primitive,
          positions,
          normals: acc(p.attributes.NORMAL),
          indices: acc(p.indices),
          uv1: p.attributes.TEXCOORD_1 === undefined ? null : acc(p.attributes.TEXCOORD_1),
        });
      }
  };
  add(manifest.geometry, (name, positions) => {
    if (name.includes('skin')) return { id: 'skin', dna: 'head_lod0_mesh' };
    if (name.includes('teeth')) return { id: 'teeth', dna: 'teeth_lod0_mesh' };
    if (name.includes('eyes'))
      return positions[0] > 0
        ? { id: 'eyeLeft', dna: 'eyeLeft_lod0_mesh' }
        : { id: 'eyeRight', dna: 'eyeRight_lod0_mesh' };
    return null;
  });
  if (manifest.eyeDetails)
    add(manifest.eyeDetails.file, name =>
      name.includes('eyeShell')
        ? { id: 'eyeShell', dna: 'eyeshell_lod0_mesh' }
        : name.includes('tearLine')
          ? { id: 'tearLine', dna: 'eyeEdge_lod0_mesh' }
          : null,
    );
  add(lashes.geometry.file, name =>
    name.includes('eyelashes') ? { id: 'eyelashes', dna: 'eyelashes_lod0_mesh' } : null,
  );
  return surfaces;
}

/** Visage ouvert : surfaces web, maillages DNA au repos, et `pose(entrée, contrôles)`. */
export function openFace(id) {
  const directory = join(AVATARS, id),
    manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
  const lashes = JSON.parse(readFileSync(join(directory, 'eyelashes.json'), 'utf8'));
  const source = dnaPath(id),
    dna = readDNA(source),
    rig = new RigPose(dna),
    names = dna.definition.meshes;
  const surfaces = glbSurfaces(directory, manifest, lashes);
  if (surfaces.length !== 7) throw new Error(`${id} : surfaces attendues 7, trouvées ${surfaces.length}.`);
  const meshes = new Map();
  for (const surface of surfaces) {
    const mesh = dna.meshes[names.indexOf(surface.dna)],
      find = vertexMatcher(mesh.positions.x, mesh.positions.y, mesh.positions.z);
    const count = surface.positions.length / 3,
      match = new Uint32Array(count);
    let worst = 0;
    for (let i = 0; i < count; i++) {
      const hit = find(surface.positions[i * 3], surface.positions[i * 3 + 1], surface.positions[i * 3 + 2]);
      if (hit.index < 0 || hit.distance > MATCH_TOLERANCE)
        throw new Error(`${id}/${surface.id} : sommet ${i} sans correspondance (${hit.distance} cm).`);
      match[i] = hit.index;
      worst = Math.max(worst, hit.distance);
    }
    surface.match = match;
    surface.worstMatch = worst;
    if (!meshes.has(surface.dna)) {
      const rest = restPositions(mesh);
      meshes.set(surface.dna, { mesh, rest, restNormals: vertexNormals(mesh, rest) });
    }
    // Les plis cachés de l'export portent des normales inutilisables, invisibles tant qu'ils restent fermés.
    const topology = meshes.get(surface.dna).restNormals;
    surface.badNormal = new Uint8Array(count);
    let agreement = 0;
    for (let i = 0; i < count; i++) {
      const k = match[i] * 3,
        dot =
          surface.normals[i * 3] * topology[k] +
          surface.normals[i * 3 + 1] * topology[k + 1] +
          surface.normals[i * 3 + 2] * topology[k + 2];
      agreement += dot;
      surface.badNormal[i] = dot < NORMAL_AGREEMENT ? 1 : 0;
    }
    surface.normalAgreement = agreement / count;
    if (surface.normalAgreement < 0.9)
      throw new Error(`${id}/${surface.id} : orientation des normales DNA incohérente (${surface.normalAgreement}).`);
  }
  const pose = (entry, controls) => {
    const positions = rig.skin(entry.mesh, rig.joints(controls));
    return { positions, normals: vertexNormals(entry.mesh, positions) };
  };
  return { directory, manifest, source, surfaces, meshes, pose };
}

/** Octets à la suite, chaque bloc aligné sur quatre. */
export function byteWriter() {
  const chunks = [];
  let offset = 0;
  const push = bytes => {
    const start = offset;
    chunks.push(bytes);
    offset += bytes.byteLength;
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      offset += pad;
    }
    return start;
  };
  return { push, concat: () => Buffer.concat(chunks) };
}

/** Écart `start` → `target` d'une surface, ajouté à `output.channels`. Rend le plus grand déplacement (cm). */
export function bakeChannel(surface, output, channel, start, target, push) {
  const ids = [],
    values = [];
  let max = 0,
    maxN = 0;
  for (let i = 0; i < output.vertices; i++) {
    const k = surface.match[i] * 3;
    const dx = target.positions[k] - start.positions[k],
      dy = target.positions[k + 1] - start.positions[k + 1],
      dz = target.positions[k + 2] - start.positions[k + 2];
    // Dans un pli serré, la normale d'export s'écarte de la topologie : un delta n'y donnerait plus un vecteur
    // unitaire. Le canal qui expose ce sommet vise donc la normale topologique absolue.
    const opens = channel.id.endsWith('Open') && Math.hypot(dx, dy, dz) > FOLD_MOVE;
    const bad = surface.badNormal[i] === 1 && opens,
      base = i * 3;
    const nx = target.normals[k] - (bad ? surface.normals[base] : start.normals[k]),
      ny = target.normals[k + 1] - (bad ? surface.normals[base + 1] : start.normals[k + 1]),
      nz = target.normals[k + 2] - (bad ? surface.normals[base + 2] : start.normals[k + 2]);
    const move = Math.hypot(dx, dy, dz),
      bend = Math.hypot(nx, ny, nz);
    if (move < POSITION_FLOOR && bend < NORMAL_FLOOR) continue;
    ids.push(i);
    values.push(dx, dy, dz, nx, ny, nz);
    max = Math.max(max, Math.abs(dx), Math.abs(dy), Math.abs(dz));
    maxN = Math.max(maxN, Math.abs(nx), Math.abs(ny), Math.abs(nz));
  }
  if (!ids.length) return 0;
  const quantized = new Int16Array(values.length);
  for (let i = 0; i < values.length; i += 6)
    for (let c = 0; c < 6; c++) quantized[i + c] = Math.round((values[i + c] / (c < 3 ? max : maxN)) * 32767);
  const indices = push(Buffer.from(Uint32Array.from(ids).buffer)),
    deltas = push(Buffer.from(quantized.buffer));
  output.channels.push({
    channel: channel.id,
    count: ids.length,
    indices,
    deltas,
    positionScale: max,
    normalScale: maxN,
  });
  return max;
}
