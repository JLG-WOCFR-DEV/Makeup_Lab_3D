#!/usr/bin/env node
// open-smile-v2 : cuit un seul canal, le sourire à dents visibles, à côté de face-motion-v1 qui ne change pas.
// Un fichier par visage, `open-smile-v2.json`, données compressées comprises. Local, sans réseau ; GLB non réécrits.
// Usage : node scripts/prepare-open-smile.mjs [identifiant…] ; CHECK=1 mesure et compare, sans rien écrire.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { FACES, bakeChannel, byteWriter, openFace } from './face-motion/bake-face.mjs';
import { OPEN_SMILE } from './face-motion/channels.mjs';
import { blended, measureMouth, mouthOf } from './face-motion/smile-contact.mjs';

const CHECK = process.env.CHECK === '1',
  hash = bytes => createHash('sha256').update(bytes).digest('hex');
/** Bornes en mm et mm² : émail des incisives franchement vu, gencive et dents du bas discrètes, aucune dent dans la lèvre. */
const LIMITS = { incisors: [5.5, 8.5], width: 48, gumShare: 0.04, lowerShare: 0.04 };

/** Pas de quantification : 6 µm au plus sur la peau, 0,001 sur une normale. */
const STEP = 16;
/**
 * Canaux creux rangés par plans, deux fois plus légers une fois compressés : écarts d'indices (uint16), puis pour chaque
 * composante les octets forts et les octets faibles. `open-smile.ts` fait le chemin inverse.
 */
function pack(raw, outputs) {
  const { push, concat } = byteWriter();
  for (const { channels } of outputs)
    for (const entry of channels) {
      const ids = new Uint32Array(raw.buffer.slice(raw.byteOffset + entry.indices).slice(0, entry.count * 4)),
        values = new Int16Array(raw.buffer.slice(raw.byteOffset + entry.deltas).slice(0, entry.count * 12)),
        gaps = Uint16Array.from(ids, (id, i) => id - (i ? ids[i - 1] : 0)),
        planes = Buffer.alloc(entry.count * 12);
      values.forEach((value, at) => {
        const coded = Math.round(value / STEP) + 32768,
          row = Math.floor(at / 6),
          plane = (at % 6) * 2;
        planes[plane * entry.count + row] = coded >> 8;
        planes[(plane + 1) * entry.count + row] = coded & 255;
      });
      entry.indices = push(Buffer.from(gaps.buffer));
      entry.deltas = push(planes);
    }
  return concat();
}

function bake(id) {
  const smile = OPEN_SMILE[id],
    face = openFace(id),
    { directory, manifest, source, surfaces, meshes, pose } = face,
    { push, concat } = byteWriter(),
    outputs = [],
    targets = new Map();
  for (const surface of surfaces) {
    const entry = meshes.get(surface.dna),
      target = pose(entry, smile.controls),
      output = { id: surface.id, vertices: surface.positions.length / 3, channels: [] };
    targets.set(surface.id, target.positions);
    bakeChannel(surface, output, smile, { positions: entry.rest, normals: entry.restNormals }, target, push);
    if (output.channels.length) outputs.push(output);
  }
  const mouth = mouthOf(face),
    at = share =>
      measureMouth(mouth, {
        skin: blended(mouth.rest.skin, targets.get('skin'), share),
        teeth: blended(mouth.rest.teeth, targets.get('teeth'), share),
      }),
    shown = at(1),
    pierce = [0.25, 0.5, 0.75].map(at).concat(shown),
    wrong = [];
  if (pierce.some(view => view.pierce > 0)) wrong.push('dent dans la lèvre');
  if (!(shown.incisors >= LIMITS.incisors[0] && shown.incisors <= LIMITS.incisors[1])) wrong.push('incisives');
  if (shown.width < LIMITS.width) wrong.push('largeur');
  if (shown.gum > shown.upper * LIMITS.gumShare) wrong.push('gencive');
  if (shown.lower > shown.upper * LIMITS.lowerShare) wrong.push('dents du bas');
  // Témoin : dents avancées de 15 mm, le contrôle doit les voir sortir.
  const ahead = mouth.rest.teeth.map((v, i) => (i % 3 === 2 ? v + 1.5 : v));
  if (!(measureMouth(mouth, { skin: mouth.rest.skin, teeth: ahead }).pierce > 100)) wrong.push('témoin muet');
  if (wrong.length) process.exitCode = 1;
  const bytes = pack(concat(), outputs),
    file = join(directory, 'open-smile-v2.json'),
    meta = {
      model: 'open-smile-v2',
      geometrySha256: manifest.sha256,
      positionUnit: 'glb-centimetres',
      sha256: hash(bytes),
      bytes: bytes.byteLength,
      step: STEP,
      surfaces: outputs,
      source: { rig: 'local head.dna', sha256: hash(readFileSync(source)), jointsOnly: true },
      encoding: 'planes-gzip-base64',
      data: gzipSync(bytes, { level: 9 }).toString('base64'),
    },
    text = JSON.stringify(meta) + '\n',
    same = existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).sha256 === meta.sha256;
  if (CHECK && !same) process.exitCode = 1;
  if (!CHECK && !wrong.length) writeFileSync(file, text);
  return { id, wrong, same, raw: bytes.byteLength, file: text.length, shown, surfaces: outputs.map(o => o.id).join() };
}

for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FACES)) {
  if (!FACES[id]) throw new Error(`Visage inconnu : ${id}`);
  console.log(JSON.stringify(bake(id)));
}
