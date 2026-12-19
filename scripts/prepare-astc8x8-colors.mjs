// Génère des jumeaux GPU ASTC 8×8 (KTX1) pour les couleurs sRGB du visage (?textures=astc8x8).
// Les sources restent inchangées. 4× moins de VRAM que ASTC 4×4, 16× moins que RGBA8.
// BASISU=/chemin/basisu node scripts/prepare-astc8x8-colors.mjs [ada ...]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = 'apps/web-studio/public/assets/avatars';
const executable = process.env.BASISU ?? 'basisu';
const requested = process.argv.slice(2);
const roles = ['skinColor', 'eyeColor'];
const hash = value => createHash('sha256').update(value).digest('hex');

function run(...args) {
  const result = spawnSync(executable, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`basisu a échoué (${result.status ?? result.signal}).`);
}

for (const face of requested.length ? requested : (await readdir(root)).sort()) {
  if (!/^[a-z0-9-]+$/.test(face)) throw new Error('Identifiant d’avatar incompatible.');
  const directory = join(root, face),
    manifestPath = join(directory, 'manifest.json');
  const manifest = JSON.parse(
    await readFile(manifestPath, 'utf8').catch(error => {
      if (!requested.length && error.code === 'ENOENT') return 'null';
      throw error;
    }),
  );
  if (!manifest?.skinTextures) continue;
  const files = {};
  for (const role of roles) {
    const source = manifest.textures[role];
    if (source.colorSpace !== 'srgb' || !/^[\w.-]+\.png$/.test(source.file))
      throw new Error(`Couleur incompatible : ${face}/${role}`);
    const path = join(directory, source.file),
      bytes = await readFile(path);
    if (bytes.length !== source.bytes || hash(bytes) !== source.sha256) throw new Error(`Source altérée : ${path}`);
    const tempKtx2 = join(directory, `.${role}-${process.pid}.ktx2`);
    const tempKtx = join(directory, `.${role}-${process.pid}.astc8x8.ktx`);
    try {
      run('-ldr_8x8i', '-mipmap', '-ktx2', '-output_file', tempKtx2, path);
      run('-export_ktx', 'ASTC_8x8', '-output_file', tempKtx, tempKtx2);
      const encoded = await readFile(tempKtx);
      const dv = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
      const w = dv.getUint32(36, true),
        h = dv.getUint32(40, true);
      if (w % 8 !== 0 || h % 8 !== 0)
        throw new Error(`Dimensions ${w}×${h} non multiples de 8 (requis par WebGPU) : ${face}/${role}`);
      const sha256 = hash(encoded),
        file = `${role}.${sha256.slice(0, 12)}.astc8x8.ktx`;
      await rename(tempKtx, join(directory, file));
      files[source.file] = {
        file,
        bytes: encoded.length,
        sha256,
        source: { bytes: source.bytes, sha256: source.sha256 },
      };
      console.log(`${face}/${role} ${bytes.length} → ${encoded.length} octets (ASTC 8×8, ${w}×${h})`);
    } finally {
      await rm(tempKtx2, { force: true });
      await rm(tempKtx, { force: true });
    }
  }
  const output = join(directory, 'color-astc8x8.v1.json'),
    temp = `${output}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify({ model: 'avatar-color-astc8x8-v1', files }, null, 2) + '\n');
  await rename(temp, output);
}
