// Studio isolé, sans HMR ni étude enregistrée de l'origine principale.
import { build } from 'vite';
import { readFile, writeFile, readdir, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('output/jewelry-ui-harness'),
  source = resolve('apps/web-studio');
await build({
  root: source,
  configFile: resolve(source, 'vite.config.ts'),
  publicDir: false,
  build: { outDir: output, emptyOutDir: true },
});
for (const entry of await readdir(resolve(source, 'public/assets')))
  await symlink(resolve(source, 'public/assets', entry), resolve(output, 'assets', entry));
const fixture = {
  model: 'face-jewelry-v1',
  slots: { leftLobe1: 'hoop', rightLobe1: 'stud', septum: 'horseshoe' },
  metal: 'gold',
  size: 0.9,
};
const setup = `<script>window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16);window.cancelAnimationFrame=id=>clearTimeout(id);if(!localStorage.getItem('makeup-lab.jewelry.v1')&&!localStorage.getItem('makeup-lab.jewelry.v2'))localStorage.setItem('makeup-lab.jewelry.v1',${JSON.stringify(JSON.stringify(fixture))});</script>`;
const html = await readFile(resolve(output, 'index.html'), 'utf8');
await writeFile(resolve(output, 'index.html'), html.replace('<head>', '<head>' + setup));
console.log('Studio de preuve isolé :', output);
