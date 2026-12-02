// Attribution des octets minifiés non compressés par les segments des source maps du build Vite.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decode } from '@jridgewell/sourcemap-codec';
const dir = 'output/lot23/base/assets';
const sizes = {};
for (const name of (await readdir(dir)).filter(file => file.endsWith('.js.map'))) {
  const map = JSON.parse(await readFile(join(dir, name), 'utf8'));
  const lines = (await readFile(join(dir, name.slice(0, -4)), 'utf8')).split('\n');
  decode(map.mappings).forEach((segments, line) => {
    segments.forEach(([column, source], index) => {
      const pkg = map.sources[source]?.match(
        /node_modules\/(dialkit|motion|framer-motion|motion-dom|motion-utils|ajv)\//,
      )?.[1];
      if (!pkg) return;
      const end = segments[index + 1]?.[0] ?? lines[line].length;
      sizes[pkg] = (sizes[pkg] ?? 0) + Buffer.byteLength(lines[line].slice(column, end));
    });
  });
}
await writeFile('output/lot23/bundle.json', JSON.stringify(sizes, null, 2));
console.log(sizes);
