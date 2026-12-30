#!/usr/bin/env node
// face-motion-v1 : cuit les poses du rig Epic local (head.dna) en morphs creux, sommet par sommet,
// pour les GLB web déjà publiés. Aucun accès réseau ; les GLB ne sont pas réécrits.
// Usage : node scripts/prepare-face-motion.mjs [identifiant…] ; CHECK=1 recalcule et compare, sans rien écrire.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACES, SOURCES, bakeChannel, byteWriter, openFace } from './face-motion/bake-face.mjs';
import { FACE_MOTION_CHANNELS } from './face-motion/channels.mjs';

const CHECK = process.env.CHECK === '1',
  LID_MOVE = 0.05,
  FILL_ITERATIONS = 400;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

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
  const { directory, manifest, source, surfaces, meshes, pose } = openFace(id);
  const { push, concat } = byteWriter(),
    report = { channels: [] };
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
      const max = bakeChannel(surface, outputs[s], channel, start, target, push);
      reach = Math.max(reach, max);
    });
    report.channels.push({ id: channel.id, maxCentimetres: +reach.toFixed(4) });
  }
  const skinIndex = surfaces.findIndex(surface => surface.id === 'skin'),
    skin = surfaces[skinIndex];
  const patched = fillLidUV(skin, closedMove);
  const lidIndices = push(Buffer.from(Uint32Array.from(patched.map(p => p[0])).buffer));
  const lidUV = push(Buffer.from(Float32Array.from(patched.flatMap(p => [p[1], p[2]])).buffer));
  const bytes = concat(),
    sha256 = hash(bytes),
    file = `face-motion.${sha256.slice(0, 12)}.bin`;
  if (CHECK) {
    const known = JSON.parse(readFileSync(join(directory, 'face-motion.json'), 'utf8')).sha256;
    return { id, same: known === sha256, bytes: bytes.byteLength };
  }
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
