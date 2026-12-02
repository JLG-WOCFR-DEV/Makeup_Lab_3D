// Atlas Attribute linéaire pour la variante ?hairTextures=ktx2. Le picking lit toujours le rouge original.
// KTX=/chemin/ktx node scripts/prepare-ktx2-hair.mjs [bob ...]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair';
const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
const index = join(directory, 'hair-ktx2.v1.json');
const files =
  JSON.parse(
    await readFile(index, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '{}';
    }),
  ).files ?? {};
const hash = data => createHash('sha256').update(data).digest('hex');
for (const style of process.argv.length > 2 ? process.argv.slice(2) : ['bob']) {
  const entry = manifest.styles[style];
  if (!entry || !/^[\w.-]+\.png$/.test(entry.attribute)) throw new Error('Atlas de coupe inconnu : ' + style);
  const source = entry.files[entry.attribute];
  const path = join(directory, entry.attribute);
  const data = await readFile(path);
  if (data.length !== source.bytes || hash(data) !== source.sha256) throw new Error('Source altérée : ' + path);
  const tmp = join(directory, '.attribute-' + process.pid + '.ktx2');
  try {
    const run = spawnSync(
      process.env.KTX ?? 'ktx',
      [
        'create',
        '--format',
        'R8G8B8_UNORM',
        '--assign-tf',
        'linear',
        '--assign-texcoord-origin',
        'top-left',
        '--encode',
        'uastc',
        '--uastc-quality',
        '3',
        '--zstd',
        '6',
        '--generate-mipmap',
        '--mipmap-filter',
        'box',
        '--threads',
        '4',
        path,
        tmp,
      ],
      { stdio: 'inherit' },
    );
    if (run.error || run.status !== 0) throw run.error ?? new Error('Échec de compression de ' + style);
    const bytes = await readFile(tmp);
    const sha256 = hash(bytes);
    const file = 'attribute.' + sha256.slice(0, 12) + '.ktx2';
    await rename(tmp, join(directory, file));
    files[entry.attribute] = {
      file,
      bytes: bytes.length,
      sha256,
      source: { bytes: source.bytes, sha256: source.sha256 },
    };
    console.log(style, file, bytes.length);
  } finally {
    await rm(tmp, { force: true });
  }
}
const tmpIndex = index + '.' + process.pid + '.tmp';
await writeFile(tmpIndex, JSON.stringify({ model: 'hair-attribute-ktx2-v1', files }, null, 2) + '\n');
await rename(tmpIndex, index);
