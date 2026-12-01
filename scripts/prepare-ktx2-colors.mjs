// Génère des jumeaux GPU pour les seules couleurs sRGB du visage. Les sources restent inchangées.
// KTX=/chemin/ktx node scripts/prepare-ktx2-colors.mjs [makeup-neutral ...]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = 'apps/web-studio/public/assets/avatars';
const executable = process.env.KTX ?? 'ktx';
const requested = process.argv.slice(2);
const roles = ['skinColor', 'eyeColor'];
const hash = value => createHash('sha256').update(value).digest('hex');
function run(...args) {
  const result = spawnSync(executable, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`KTX a échoué (${result.status ?? result.signal}).`);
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
    const temp = join(directory, `.${role}-${process.pid}.ktx2`);
    try {
      run(
        'create',
        '--format',
        'R8G8B8_SRGB',
        '--assign-tf',
        'srgb',
        '--assign-texcoord-origin',
        'top-left',
        '--encode',
        'uastc',
        '--uastc-quality',
        '2',
        '--uastc-rdo',
        '--uastc-rdo-l',
        '1.0',
        '--zstd',
        '10',
        '--generate-mipmap',
        '--mipmap-filter',
        'box',
        '--threads',
        '4',
        path,
        temp,
      );
      run('validate', '--gltf-basisu', temp);
      const encoded = await readFile(temp),
        sha256 = hash(encoded),
        file = `${role}.${sha256.slice(0, 12)}.ktx2`;
      await rename(temp, join(directory, file));
      files[source.file] = {
        file,
        bytes: encoded.length,
        sha256,
        source: { bytes: source.bytes, sha256: source.sha256 },
      };
      console.log(`${face}/${role} ${bytes.length} → ${encoded.length} octets`);
    } finally {
      await rm(temp, { force: true });
    }
  }
  const output = join(directory, 'color-ktx2.v1.json'),
    temp = `${output}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify({ model: 'avatar-color-ktx2-v1', files }, null, 2) + '\n');
  await rename(temp, output);
}
