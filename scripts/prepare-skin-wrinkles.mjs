/**
 * skin-wrinkles-v1 : prépare les cartes de plis (WM1, WM3) et de couleur/rougeurs (CM1, CM3) d'Epic ainsi que les
 * huit masques actifs (groupés en deux grilles 256×256 RGBA brutes dans un seul binaire) pour un visage MetaHuman.
 * Hors ligne, additif : aucun original n'est modifié ; chaque fichier source est vérifié par son SHA-256 du rapport DCC.
 * Usage : node scripts/prepare-skin-wrinkles.mjs [MakeupNeutral]
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const run = promisify(execFile);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

const name = process.argv[2] ?? 'MakeupNeutral';
if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new Error('Nom de personnage invalide.');
const neutral = name === 'MakeupNeutral';
const root = resolve('.');
const reports = join(root, neutral ? 'pipeline/metahuman' : `pipeline/metahuman/faces/${name}`);
const faceId = neutral ? 'makeup-neutral' : name.toLowerCase();
const directory = join(root, 'apps/web-studio/public/assets/avatars', faceId);

const dcc = JSON.parse(await readFile(join(reports, 'dcc-export.json'), 'utf8'));
const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
if (!dcc.saved || dcc.bake_makeup) throw new Error('Export DCC peau nue requis.');

/** Lit un TGA non compressé (type 2) ou RLE (type 10) 24/32 bits → RGBA top-origin. */
function readTGA(buffer) {
  const idLen = buffer[0],
    type = buffer[2],
    width = buffer.readUInt16LE(12),
    height = buffer.readUInt16LE(14),
    bpp = buffer[16],
    desc = buffer[17],
    ch = bpp >> 3,
    topOrigin = !!(desc & 0x20);
  if ((type !== 2 && type !== 10) || (ch !== 3 && ch !== 4))
    throw new Error(`TGA non pris en charge (${type}, ${bpp})`);
  const raw = new Uint8Array(width * height * ch);
  let p = 18 + idLen,
    o = 0;
  if (type === 10) {
    while (o < raw.length) {
      const hdr = buffer[p++],
        count = (hdr & 0x7f) + 1;
      if (hdr & 0x80) {
        for (let i = 0; i < count; i++) for (let c = 0; c < ch; c++) raw[o++] = buffer[p + c];
        p += ch;
      } else {
        raw.set(buffer.subarray(p, p + count * ch), o);
        p += count * ch;
        o += count * ch;
      }
    }
  } else raw.set(buffer.subarray(p, p + raw.length));
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = topOrigin ? y : height - 1 - y;
    for (let x = 0; x < width; x++) {
      const s = (sy * width + x) * ch,
        d = (y * width + x) * 4;
      // TGA stocke BGR(A).
      rgba[d] = raw[s + 2];
      rgba[d + 1] = raw[s + 1];
      rgba[d + 2] = raw[s];
      rgba[d + 3] = ch === 4 ? raw[s + 3] : 255;
    }
  }
  return { width, height, rgba };
}

/** Vérifie le SHA-256 d'un fichier DCC et le convertit en WebP sans perte exact (ou reprend s'il existe déjà). */
async function encodeMap(sourceName, prefix, colorSpace) {
  const record = dcc.files.find(entry => entry.file.endsWith('/' + sourceName));
  if (!record) throw new Error(`Carte DCC introuvable : ${sourceName}`);
  const bytes = await readFile(record.file);
  const digest = sha(bytes);
  if (digest !== record.sha256) throw new Error(`Empreinte DCC modifiée : ${sourceName}`);
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (width !== 2048 || height !== 2048) throw new Error(`Format inattendu (${width}×${height}) : ${sourceName}`);
  const file = `${prefix}.${digest.slice(0, 12)}.lossless.webp`,
    target = join(directory, file),
    part = target + '.part';
  let outBytes;
  try {
    outBytes = await readFile(target);
  } catch {
    await run('cwebp', ['-lossless', '-m', '4', '-exact', '-quiet', record.file, '-o', part]);
    await rename(part, target);
    outBytes = await readFile(target);
  }
  return {
    file,
    sha256: sha(outBytes),
    bytes: outBytes.length,
    sourceSha256: digest,
    width,
    height,
    colorSpace,
  };
}

await mkdir(directory, { recursive: true });
const [cm1, cm3, wm1, wm3] = await Promise.all([
  encodeMap('Head_Basecolor_Animated_CM1.png', 'head_cm1', 'srgb'),
  encodeMap('Head_Basecolor_Animated_CM3.png', 'head_cm3', 'srgb'),
  encodeMap('Head_Normal_Animated_WM1.png', 'head_wm1', 'linear'),
  encodeMap('Head_Normal_Animated_WM3.png', 'head_wm3', 'linear'),
]);

const maskDir = join(dcc.output, name, 'Masks');
const loadMask = async filename => {
  const full = join(maskDir, filename);
  const record = dcc.files.find(entry => entry.file === full);
  const bytes = await readFile(full);
  if (record && sha(bytes) !== record.sha256) throw new Error(`Masque DCC modifié : ${filename}`);
  return readTGA(bytes);
};

// Correspondance vérifiée sur MF_HeadMask_01A/03A et les coordonnées 3D du maillage :
// wm1_msk_01 : R blink_L, G blink_R, B browsRaiseInner_L, A browsRaiseInner_R
// wm1_msk_02 : R browsRaiseOuter_L, G browsRaiseOuter_R, B chinRaise_L, A chinRaise_R
// wm1_msk_03 : R jawOpen, G purse_DL, B purse_DR, A purse_UL
// wm1_msk_04 : R purse_UR, G squintInner_L, B squintInner_R
// wm13_msk_01: R lips_DL, G lips_DR, B lips_UL, A lips_UR
// wm3_msk_01 : R cheekRaiseInner_L, G cheekRaiseInner_R, B cheekRaiseOuter_L, A cheekRaiseOuter_R
// wm3_msk_02 : R cheekRaiseUpper_L, G cheekRaiseUpper_R, B smile_L, A smile_R
const [m1_1, m1_2, m1_3, m1_4, m13, m3_1, m3_2] = await Promise.all([
  loadMask('head_wm1_msk_01.tga'),
  loadMask('head_wm1_msk_02.tga'),
  loadMask('head_wm1_msk_03.tga'),
  loadMask('head_wm1_msk_04.tga'),
  loadMask('head_wm13_msk_01.tga'),
  loadMask('head_wm3_msk_01.tga'),
  loadMask('head_wm3_msk_02.tga'),
]);
const size = m1_1.width;
if ([m1_1, m1_2, m1_3, m1_4, m13, m3_1, m3_2].some(m => m.width !== size || m.height !== size))
  throw new Error('Tailles de masques incohérentes.');

const pixels = size * size;
const packed = new Uint8Array(pixels * 8);
const clamp255 = v => Math.max(0, Math.min(255, Math.round(v)));
const ch = (m, i, c) => m.rgba[i * 4 + c];

// maskA (0..pixels*4) : R blink_L, G blink_R, B squintInner_L, A squintInner_R
// maskB (pixels*4..)  : R browsRaise, G lipsPout, B smile + cheekRaise, A smileLips
let minX = size,
  minY = size,
  maxX = 0,
  maxY = 0;
for (let i = 0; i < pixels; i++) {
  const a0 = ch(m1_1, i, 0),
    a1 = ch(m1_1, i, 1),
    a2 = ch(m1_4, i, 1),
    a3 = ch(m1_4, i, 2);
  const brows = clamp255(ch(m1_1, i, 2) + ch(m1_1, i, 3) + ch(m1_2, i, 0) + ch(m1_2, i, 1));
  const lips = clamp255(ch(m13, i, 0) + ch(m13, i, 1) + ch(m13, i, 2) + ch(m13, i, 3));
  const purse = clamp255(ch(m1_3, i, 1) + ch(m1_3, i, 2) + ch(m1_3, i, 3) + ch(m1_4, i, 0));
  const pout = clamp255(lips + 0.55 * purse);
  const smileOnly = ch(m3_2, i, 2) + ch(m3_2, i, 3);
  const cheek = ch(m3_1, i, 0) + ch(m3_1, i, 1) + ch(m3_1, i, 2) + ch(m3_1, i, 3) + ch(m3_2, i, 0) + ch(m3_2, i, 1);
  const smile = clamp255(smileOnly + 0.5 * cheek);
  packed[i * 4] = a0;
  packed[i * 4 + 1] = a1;
  packed[i * 4 + 2] = a2;
  packed[i * 4 + 3] = a3;
  const b = pixels * 4 + i * 4;
  packed[b] = brows;
  packed[b + 1] = pout;
  packed[b + 2] = smile;
  packed[b + 3] = lips;
  if (a0 | a1 | a2 | a3 | brows | pout | smile | lips) {
    const x = i % size,
      y = (i - x) / size;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
}

const maskDigest = sha(packed);
const maskFile = `skin-wrinkles-masks.${maskDigest.slice(0, 12)}.bin`;
await writeFile(join(directory, maskFile), packed);

const index = {
  model: 'skin-wrinkles-v1',
  geometrySha256: manifest.sha256,
  colorSha256: manifest.textures.skinColor.sha256,
  normalSha256: manifest.textures.skinNormal.sha256,
  uvBox: [minX / size, minY / size, (maxX + 1) / size, (maxY + 1) / size],
  masks: { file: maskFile, sha256: maskDigest, bytes: packed.length, size },
  textures: { cm1, cm3, wm1, wm3 },
};
await writeFile(join(directory, 'skin-wrinkles.json'), JSON.stringify(index, null, 2) + '\n');
const totalBytes = packed.length + cm1.bytes + cm3.bytes + wm1.bytes + wm3.bytes;
console.log(
  JSON.stringify(
    {
      face: faceId,
      totalMB: +(totalBytes / 1e6).toFixed(2),
      masksKB: +(packed.length / 1024).toFixed(1),
      mapsMB: {
        cm1: +(cm1.bytes / 1e6).toFixed(2),
        cm3: +(cm3.bytes / 1e6).toFixed(2),
        wm1: +(wm1.bytes / 1e6).toFixed(2),
        wm3: +(wm3.bytes / 1e6).toFixed(2),
      },
      uvBox: index.uvBox.map(v => +v.toFixed(3)),
    },
    null,
    2,
  ),
);
