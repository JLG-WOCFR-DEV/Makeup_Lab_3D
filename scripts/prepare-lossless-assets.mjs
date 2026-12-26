// lossless-assets-v1 : jumeaux sans perte des textures (WebP) et binaires (gzip) des avatars, pour alléger le premier
// téléchargement. Hors ligne, additif : aucun original n'est modifié ; chaque jumeau est redécodé et comparé octet à octet.
// Prépare aussi les versions réduites du premier visage (skin-preview-v1) : `previews` du même index.
// Reprend un jumeau existant si sa source n'a pas changé. Usage : node scripts/prepare-lossless-assets.mjs
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { gunzipSync, gzipSync, inflateSync } from 'node:zlib';
const run = promisify(execFile),
  root = 'apps/web-studio/public/assets/avatars',
  index = group => join(root, group, 'lossless.v1.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const walk = async dir =>
  (
    await Promise.all(
      (await readdir(dir, { withFileTypes: true })).map(e =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
      ),
    )
  ).flat();
/** PNG 8 bits RGBA ou RGB non entrelacé → RGBA. */
function decode(png) {
  let at = 8,
    head;
  const data = [];
  while (at < png.length) {
    const n = png.readUInt32BE(at),
      type = png.toString('latin1', at + 4, at + 8),
      body = png.subarray(at + 8, at + 8 + n);
    if (type === 'IHDR') head = body;
    if (type === 'IDAT') data.push(body);
    if (type === 'iCCP') return null;
    at += 12 + n;
  }
  const width = head.readUInt32BE(0),
    height = head.readUInt32BE(4),
    bpp = { 6: 4, 2: 3 }[head[9]];
  if (head[8] !== 8 || !bpp || head[12]) return null;
  const raw = inflateSync(Buffer.concat(data)),
    stride = width * bpp,
    prior = Buffer.alloc(stride);
  let line = prior;
  const out = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)],
      row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0,
        b = line[i],
        c = i >= bpp ? line[i - bpp] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c,
          x = Math.abs(q - a),
          z = Math.abs(q - b),
          w = Math.abs(q - c);
        p = x <= z && x <= w ? a : z <= w ? b : c;
      }
      row[i] = (row[i] + p) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < bpp; k++) out[(y * width + x) * 4 + k] = row[x * bpp + k];
    line = row;
  }
  return { width, height, rgba: out };
}
const groups = (await readdir(root, { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name);
const old = {
    files: Object.assign(
      {},
      ...(await Promise.all(
        groups.map(g =>
          readFile(index(g), 'utf8')
            .then(text =>
              Object.fromEntries(
                Object.entries(JSON.parse(text).files).map(([k, v]) => [`${g}/${k}`, { ...v, file: `${g}/${v.file}` }]),
              ),
            )
            .catch(() => ({})),
        ),
      )),
    ),
  },
  files = {},
  previews = {},
  skipped = [],
  tmp = await mkdtemp(join(tmpdir(), 'lossless-'));
const sources = (await walk(root))
  .map(f => relative(root, f))
  .filter(
    f =>
      /^[^/]+\/.*\.png$/.test(f) ||
      /^([^/]+)\/(\1\.[0-9a-f]{12}\.glb|face-motion\.[0-9a-f]{12}\.bin|hair\/[^/]+\.glb)$/.test(f),
  )
  .filter(
    f => !/thumb|-tangent\.png$/.test(f),
  ) /* tangentes : relues par un canevas 2D, qui arrondit l'alpha partiel autrement en WebP */
  .sort()
  .map(f => join(root, f)); // seuls les fichiers que le studio sait lire par leur jumeau
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
let done = 0,
  queue = [...sources];
const save = async () => {
  for (const g of groups) {
    const own = Object.entries(files)
      .filter(([k]) => k.startsWith(g + '/'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k.slice(g.length + 1), { ...v, file: v.file.slice(g.length + 1) }]);
    if (own.length) {
      await writeFile(
        index(g) + '.part',
        JSON.stringify({
          model: 'lossless-assets-v1',
          files: Object.fromEntries(own),
          ...(previews[g] && { previews: previews[g] }),
        }),
      );
      await rename(index(g) + '.part', index(g));
    }
  }
};
async function worker(id) {
  for (let file; (file = queue.shift());) {
    const key = relative(root, file),
      bytes = await readFile(file),
      source = { bytes: bytes.length, sha256: sha(bytes) },
      known = old.files[key];
    if (
      known?.source.sha256 === source.sha256 &&
      (await stat(join(root, known.file)).then(
        s => s.size === known.bytes,
        () => false,
      ))
    ) {
      files[key] = known;
      continue;
    }
    if (only && !only.test(key)) continue;
    const png = file.endsWith('.png'),
      name = key.replace(/\.(png|glb|bin)$/, png ? '.lossless.webp' : m => `${m}.gzbin`);
    let twin;
    if (png) {
      const pixels = decode(bytes);
      if (!pixels) {
        skipped.push(key);
        continue;
      }
      const webp = join(tmp, `${id}.webp`),
        pam = join(tmp, `${id}.pam`);
      await run('cwebp', ['-quiet', '-lossless', '-exact', '-m', '6', '-q', '100', file, '-o', webp]);
      await run('dwebp', ['-quiet', webp, '-pam', '-o', pam]);
      const back = await readFile(pam),
        start = back.indexOf('ENDHDR\n') + 7;
      if (!back.subarray(start).equals(pixels.rgba)) throw new Error(`WebP différent de sa source : ${key}`);
      twin = await readFile(webp);
    } else {
      twin = gzipSync(bytes, { level: 9 });
      if (!gunzipSync(twin).equals(bytes)) throw new Error(`gzip différent : ${key}`);
    }
    if (twin.length > bytes.length * 0.92) {
      skipped.push(key);
      continue;
    }
    await writeFile(join(root, name), twin);
    files[key] = { file: name, bytes: twin.length, sha256: sha(twin), source };
    if (++done % 10 === 0) {
      console.log(done, key);
      await save();
    }
  }
}
/**
 * skin-preview-v1 : moyenne exacte de carrés de texels, canal par canal (l'alpha de la brillance est un canal, pas une
 * transparence). La brillance reste sans perte : en YUV, son premier canal s'écartait de 6 à 10 niveaux sur 255.
 */
const PREVIEWS = {
  skinSurface: { by: 4, args: ['-lossless', '-q', '100'] },
  skinNormal: { by: 2, args: ['-q', '90', '-alpha_q', '100', '-sharp_yuv'] },
  teethColor: { by: 4, args: ['-q', '90', '-alpha_q', '100', '-sharp_yuv'] },
};
function reduced({ width, height, rgba }, by) {
  const w = width / by,
    h = height / by,
    out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let i = 0; i < w * 4; i++) {
      let sum = 0;
      for (let b = 0; b < by; b++)
        for (let a = 0; a < by; a++) sum += rgba[((y * by + b) * width + (i >> 2) * by + a) * 4 + (i & 3)];
      out[y * w * 4 + i] = Math.round(sum / by / by);
    }
  const head = `P7\nWIDTH ${w}\nHEIGHT ${h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
  return Buffer.concat([Buffer.from(head), out]);
}
async function preview(group) {
  const manifest = await readFile(join(root, group, 'manifest.json'), 'utf8').then(JSON.parse, () => null);
  if (!manifest?.skinTextures) return;
  previews[group] = {};
  for (const [role, { by, args }] of Object.entries(PREVIEWS)) {
    const entry = manifest.textures[role],
      name = entry.file.replace(/\.png$/, '.preview.webp'),
      path = join(root, group, name);
    let webp = await readFile(path).catch(() => null);
    if (!webp) {
      const png = await readFile(join(root, group, entry.file));
      if (sha(png) !== entry.sha256) throw new Error(`Source inattendue : ${group}/${entry.file}`);
      const pam = join(tmp, `${group}-${role}.pam`);
      await writeFile(pam, reduced(decode(png), by));
      await run('cwebp', ['-quiet', ...args, '-exact', '-m', '6', pam, '-o', path]);
      webp = await readFile(path);
      done++;
    }
    const source = { bytes: entry.bytes, sha256: entry.sha256 };
    previews[group][entry.file] = { file: name, bytes: webp.length, sha256: sha(webp), source };
  }
}
try {
  await Promise.all([Promise.all([0, 1, 2, 3].map(worker)), Promise.all(groups.map(preview))]);
  await save();
} finally {
  await rm(tmp, { recursive: true });
}
const all = Object.values(files);
console.log(
  JSON.stringify({
    jumeaux: all.length,
    nouveaux: done,
    sans: skipped.length,
    sourceMiB: +(all.reduce((s, f) => s + f.source.bytes, 0) / 2 ** 20).toFixed(1),
    jumeauxMiB: +(all.reduce((s, f) => s + f.bytes, 0) / 2 ** 20).toFixed(1),
  }),
);
