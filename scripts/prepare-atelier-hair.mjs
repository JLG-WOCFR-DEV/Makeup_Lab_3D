// Coiffures dessinées dans le dépôt (scripts/hair-groom/) → fichiers de mèches MTS2, lisibles par hair-strands.ts.
// node scripts/prepare-atelier-hair.mjs <coupe>             mèches seules, pour la planche de contrôle (output/hair-groom/<coupe>.bin)
// node scripts/prepare-atelier-hair.mjs <coupe> --install   ajoute la coupe au studio local : mèches, cartes, manifestes, vignette
// Coupes : les fichiers de scripts/hair-groom/ cités dans CUTS.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { CENTRE, above, add, angles, scalp, unit } from './hair-groom/kit.mjs';
import { tangent } from './hair-groom/layers.mjs';
import { encode, simplify, spread } from './hair-strands/mts1.mjs';

/** Carrés : six réglages du même fichier. */
const BOBS = ['bob', 'bob-french', 'bob-angled', 'bob-italian', 'bob-micro', 'lob'],
  /** Coupes qui tombent d'une raie. */
  PARTED = [...BOBS, 'shag', 'wolf-cut', 'rachel', 'mullet', 'long-layers', 'butterfly', 'hime', 'hollywood'],
  CUTS = ['ponytail', 'low-bun', 'french-twist', 'curly-crop', 'pixie', 'bixie', 'textured-crop', 'afro', ...PARTED];

/** Une mèche isolée (`fine`) montre ses angles : elle garde plus de points que celles d'une masse ; une boucle serrée fixe sa propre `tolerance`, une torsade son nombre de points (`most`). */
export const PREPARE = { width: 0.00055, tolerance: 0.0007, fine: 0.00035, points: [4, 28] };
const cut = process.argv[2];
if (!CUTS.includes(cut)) throw Error(`Coupe attendue : ${CUTS.join(', ')}.`);
const script = BOBS.includes(cut) ? 'bob' : cut,
  module = await import(`./hair-groom/${script}.mjs`),
  { model, build } = module.cut?.(cut) ?? {
    ...Object.values(module).find(value => value.model),
    build: module.build,
  },
  STYLE = `atelier-${cut}`,
  HAIR = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/',
  WORK = 'output/hair-groom/',
  // Cartes de lecture (pinceau, bijoux, physique) : une par vraie mèche, comme les coupes strand-cards-v1.
  // `overlap` : au sommet, les cartes d'un carré commencent de l'autre côté de sa raie, sinon le pinceau y touche le crâne.
  CARDS = { count: 1100, segments: 18, texture: 512, overlap: PARTED.includes(cut) ? 0.014 : 0 };
const install = process.argv[3] === '--install',
  file = `${WORK}${cut}.bin`,
  sha = bytes => createHash('sha256').update(bytes).digest('hex');
/** Écrit à côté puis remplace : un manifeste n'est jamais à moitié écrit. */
const replaceFile = (path, bytes) => {
  writeFileSync(`${path}.tmp`, bytes);
  renameSync(`${path}.tmp`, path);
};

/** Carte prolongée derrière sa racine, à fleur du crâne : elle passe par-dessus la raie. */
function overPart(path) {
  const root = unit(add(path[0], CENTRE, -1));
  if (angles(root)[1] > 1.1) return path;
  const back = tangent(root, add(path[0], path[Math.min(3, path.length - 1)], -1)),
    at = k => above(unit(add(root, back, (k * CARDS.overlap) / scalp(root))), 0.004);
  return [at(1), at(0.5), at(0), ...path.slice(2)];
}

/** Longue mèche : sous la mâchoire, un point tous les `span` pas au moins, pour épouser une autre épaule. */
const refine = (keep, { path, span }) =>
  span
    ? keep.flatMap((i, k) => {
        const next = keep[k + 1] ?? i,
          parts = path[next][1] < 1.57 ? Math.max(1, Math.ceil((next - i) / span)) : 1;
        return Array.from({ length: parts }, (_, q) => Math.round(i + ((next - i) * q) / parts));
      })
    : keep;

const strands = build(),
  starts = new Uint32Array(strands.length + 1);
strands.forEach(({ path }, s) => (starts[s + 1] = starts[s] + path.length));
const points = Float64Array.from(strands.flatMap(({ path }) => path.flat()));
if (points.some(v => !Number.isFinite(v))) throw Error('Point invalide.');
const counts = [],
  out = [],
  widths = [];
for (const s of spread({ strands: strands.length, starts, points }, strands.length)) {
  const path = strands[s].path.flat(),
    { fine, tolerance = fine ? PREPARE.fine : PREPARE.tolerance, most = fine ? 40 : PREPARE.points[1] } = strands[s],
    keep = refine(simplify(path, path.length / 3, { tolerance, points: [PREPARE.points[0], most] }), strands[s]);
  counts.push(keep.length);
  widths.push(Math.max(1, Math.round((strands[s].width ?? 1) * 255)));
  for (const i of keep) out.push(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]);
}
if (out.some(v => !Number.isFinite(v))) throw Error('Point retenu invalide.');
if (widths.some(v => !(v <= 255))) throw Error('Largeur relative au-dessus de 1.');
const bytes = encode(counts, out, PREPARE.width, widths),
  report = {
    model,
    strands: counts.length,
    points: out.length / 3,
    bytes: bytes.length,
    gzipBytes: gzipSync(bytes).length,
  };
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, bytes);
console.log(JSON.stringify({ file, ...report }));
if (install) {
  // Mèches : manifeste à part, car prepare-epic-strands.mjs réécrit celui des mèches Epic.
  const folder = `${HAIR}strands/`,
    name = `${STYLE}.${sha(bytes).slice(0, 12)}.bin`;
  mkdirSync(folder, { recursive: true });
  replaceFile(folder + name, bytes);
  const listed = existsSync(`${folder}atelier.json`)
    ? JSON.parse(readFileSync(`${folder}atelier.json`, 'utf8')).styles
    : {};
  listed[STYLE] = { file: name, sha256: sha(bytes), ...report };
  replaceFile(
    `${folder}atelier.json`,
    JSON.stringify({ model: 'atelier-strands-v1', settings: PREPARE, styles: listed }, null, 2),
  );
  // Les anciennes versions de cette même coupe, écrites par ce script, ne servent plus.
  for (const old of readdirSync(folder)) if (old.startsWith(`${STYLE}.`) && old !== name) rmSync(folder + old);

  // Cartes : convertisseur de pipeline/safehair, sans recalage puisque la coupe est déjà sur ce crâne.
  const guides = strands.filter(({ card }) => card).map(({ path }) => (CARDS.overlap ? overPart(path) : path)),
    total = guides.reduce((sum, path) => sum + path.length, 0),
    head = Buffer.alloc(128),
    segments = Buffer.from(Uint16Array.from(guides, path => path.length - 1).buffer),
    place = Buffer.from(Float32Array.from(guides.flat(2), v => v * 100).buffer);
  head.write('HAIR', 0, 'latin1');
  head.writeUInt32LE(guides.length, 4);
  head.writeUInt32LE(total, 8);
  head.writeUInt32LE(0b11, 12); // segments et points
  head.writeFloatLE(0.05, 20);
  for (const o of [28, 32, 36]) head.writeFloatLE(0.2, o);
  const source = `${WORK}${STYLE}-guides.hair`;
  writeFileSync(source, Buffer.concat([head, segments, place]));
  execFileSync(
    'python3',
    [
      ['pipeline/safehair/convert_safehair.py', '--input', source, '--out-dir', `${WORK}cards`, '--name', STYLE],
      ['--target', 'makeup-neutral', '--source-units', 'cm', '--no-fit-scale', '--card-layout', 'strands'],
      ['--max-cards', CARDS.count, '--segments', CARDS.segments, '--tex-size', CARDS.texture],
    ]
      .flat()
      .map(String),
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const files = {};
  for (const part of ['.glb', '-attribute.png', '-tangent.png']) {
    const data = readFileSync(`${WORK}cards/${STYLE}${part}`);
    copyFileSync(`${WORK}cards/${STYLE}${part}`, HAIR + STYLE + part);
    files[STYLE + part] = { bytes: data.length, sha256: sha(data) };
  }
  const manifest = JSON.parse(readFileSync(`${HAIR}manifest.json`, 'utf8'));
  manifest.styles[STYLE] = {
    sourceName: model,
    source: `scripts/hair-groom/${script}.mjs`,
    geometry: `${STYLE}.glb`,
    attribute: `${STYLE}-attribute.png`,
    tangent: `${STYLE}-tangent.png`,
    triangles: CARDS.count * CARDS.segments * 2,
    files,
    cardLayout: 'strand-cards-v1',
  };
  const thumbnail = `${WORK}thumb-${STYLE}.webp`;
  if (existsSync(thumbnail)) {
    const data = readFileSync(thumbnail);
    copyFileSync(thumbnail, `${HAIR}thumb-${STYLE}.webp`);
    manifest.thumbnails[STYLE] = {
      file: `thumb-${STYLE}.webp`,
      bytes: data.length,
      sha256: sha(data),
      size: 192,
      renderer: 'hair-groom-drive.mjs',
    };
  } else console.log(`Vignette absente : OUT=${thumbnail} node scripts/hair-groom-drive.mjs`);
  replaceFile(`${HAIR}manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ installed: STYLE, guides: guides.length, files }));
}
