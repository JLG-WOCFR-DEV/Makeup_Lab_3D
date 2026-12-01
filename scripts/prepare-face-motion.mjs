#!/usr/bin/env node
// face-motion-v1 : cuit les poses du rig Epic local (head.dna) en morphs creux, sommet par sommet,
// pour les GLB web déjà publiés. Aucun accès réseau ; les GLB ne sont pas réécrits.
// Usage : node scripts/prepare-face-motion.mjs [identifiant…]
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACE_MOTION_CHANNELS } from './face-motion/channels.mjs';
import { readDNA } from './face-motion/dna-reader.mjs';
import { readGLB } from './face-motion/glb-reader.mjs';
import { RigPose } from './face-motion/rig-pose.mjs';
import { vertexMatcher } from './face-motion/vertex-match.mjs';

const AVATARS = join(import.meta.dirname, '../apps/web-studio/public/assets/avatars');
const SOURCES = join(import.meta.dirname, '../assets-source/metahuman');
const FACES = {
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
  NORMAL_FLOOR = 0.002,
  LID_MOVE = 0.05,
  FILL_ITERATIONS = 400;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function dnaPath(id) {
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

/** UV1 valide → copie ; sommet de paupière caché de face → extension harmonique depuis ses voisins. */
function fillLidUV(skin, closed) {
  const { uv1, indices, match } = skin,
    count = uv1.length / 2;
  const valid = i => uv1[i * 2] >= 0 && uv1[i * 2] <= 1 && uv1[i * 2 + 1] >= 0 && uv1[i * 2 + 1] <= 1;
  const weld = i => match[i],
    neighbours = new Map(),
    value = new Map(),
    free = new Set();
  for (let i = 0; i < count; i++) {
    const w = weld(i);
    if (valid(i)) value.set(w, [uv1[i * 2], uv1[i * 2 + 1]]);
  }
  for (let i = 0; i < count; i++) {
    const w = weld(i);
    if (valid(i) || value.has(w) || !(closed[w] > LID_MOVE)) continue;
    free.add(w);
  }
  for (let t = 0; t < indices.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = weld(indices[t + e]),
        b = weld(indices[t + ((e + 1) % 3)]);
      if (!neighbours.has(a)) neighbours.set(a, new Set());
      if (!neighbours.has(b)) neighbours.set(b, new Set());
      neighbours.get(a).add(b);
      neighbours.get(b).add(a);
    }
  const field = new Map();
  for (let pass = 0; pass < FILL_ITERATIONS; pass++)
    for (const w of free) {
      let u = 0,
        v = 0,
        n = 0;
      for (const other of neighbours.get(w) ?? []) {
        const sample = value.get(other) ?? field.get(other);
        if (!sample) continue;
        u += sample[0];
        v += sample[1];
        n++;
      }
      if (n) field.set(w, [u / n, v / n]);
    }
  const patched = [];
  for (let i = 0; i < count; i++) {
    const sample = !valid(i) && (value.get(weld(i)) ?? field.get(weld(i)));
    if (sample) patched.push([i, sample[0], sample[1]]);
  }
  return patched;
}

function bake(id) {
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
  const chunks = [],
    report = { channels: [] };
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
  const outputs = surfaces.map(surface => ({
    id: surface.id,
    file: surface.file,
    primitive: surface.primitive,
    vertices: surface.positions.length / 3,
    channels: [],
  }));
  let closedMove = null;
  for (const channel of FACE_MOTION_CHANNELS) {
    let reach = 0;
    surfaces.forEach((surface, s) => {
      const entry = meshes.get(surface.dna),
        target = pose(entry, channel.controls),
        start = channel.from ? pose(entry, channel.from) : { positions: entry.rest, normals: entry.restNormals };
      if (surface.id === 'skin' && channel.id === 'blinkLeftClosed') {
        const both = pose(entry, { eyeBlinkL: 1, eyeBlinkR: 1 });
        closedMove = new Float32Array(entry.rest.length / 3);
        for (let i = 0; i < closedMove.length; i++)
          closedMove[i] = Math.hypot(
            both.positions[i * 3] - entry.rest[i * 3],
            both.positions[i * 3 + 1] - entry.rest[i * 3 + 1],
            both.positions[i * 3 + 2] - entry.rest[i * 3 + 2],
          );
      }
      const ids = [],
        values = [];
      let max = 0,
        maxN = 0;
      for (let i = 0; i < outputs[s].vertices; i++) {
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
      if (!ids.length) return;
      reach = Math.max(reach, max);
      const quantized = new Int16Array(values.length);
      for (let i = 0; i < values.length; i += 6)
        for (let c = 0; c < 6; c++) quantized[i + c] = Math.round((values[i + c] / (c < 3 ? max : maxN)) * 32767);
      const indices = push(Buffer.from(Uint32Array.from(ids).buffer)),
        deltas = push(Buffer.from(quantized.buffer));
      outputs[s].channels.push({
        channel: channel.id,
        count: ids.length,
        indices,
        deltas,
        positionScale: max,
        normalScale: maxN,
      });
    });
    report.channels.push({ id: channel.id, maxCentimetres: +reach.toFixed(4) });
  }
  const skinIndex = surfaces.findIndex(surface => surface.id === 'skin'),
    skin = surfaces[skinIndex];
  const patched = fillLidUV(skin, closedMove);
  const lidIndices = push(Buffer.from(Uint32Array.from(patched.map(p => p[0])).buffer));
  const lidUV = push(Buffer.from(Float32Array.from(patched.flatMap(p => [p[1], p[2]])).buffer));
  const bytes = Buffer.concat(chunks),
    sha256 = hash(bytes),
    file = `face-motion.${sha256.slice(0, 12)}.bin`;
  const stale = readdirSync(directory).filter(
    entry => /^face-motion\.[a-f0-9]{12}\.bin$/.test(entry) && entry !== file,
  );
  writeFileSync(join(directory, file), bytes);
  for (const entry of stale) unlinkSync(join(directory, entry));
  const meta = {
    model: 'face-motion-v1',
    geometrySha256: manifest.sha256,
    positionUnit: 'glb-centimetres',
    file,
    sha256,
    bytes: bytes.byteLength,
    channels: FACE_MOTION_CHANNELS.map(channel => channel.id),
    surfaces: outputs,
    lidUV: { count: patched.length, indices: lidIndices, coordinates: lidUV, set: 'uv1-gltf-v' },
    source: {
      rig: 'local head.dna',
      sha256: hash(readFileSync(source)),
      engine: 'RigLogic LOD0, évaluation hors ligne',
      jointsOnly: true,
    },
  };
  writeFileSync(join(directory, 'face-motion.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return {
    id,
    normals: Object.fromEntries(
      surfaces.map(surface => [
        surface.id,
        [+surface.normalAgreement.toFixed(3), surface.badNormal.reduce((sum, value) => sum + value, 0)],
      ]),
    ),
    source: source.replace(SOURCES, ''),
    bytes: bytes.byteLength,
    lid: patched.length,
    worstMatch: Math.max(...surfaces.map(surface => surface.worstMatch)),
    stale,
    channels: report.channels,
  };
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FACES);
for (const id of ids) {
  if (!FACES[id]) throw new Error(`Visage inconnu : ${id}`);
  const started = Date.now(),
    result = bake(id);
  console.log(JSON.stringify({ ...result, seconds: (Date.now() - started) / 1000 }));
}
