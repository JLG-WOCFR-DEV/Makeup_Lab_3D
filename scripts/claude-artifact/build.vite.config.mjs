// Studio en ligne (Claude Artifacts) : adresses relatives, galeries limitées aux visages et coupes hébergés, relais des modèles.
// npx vite build --config scripts/claude-artifact/build.vite.config.mjs → output/claude-artifact/site
// PROBE=1 : même studio, `window.__makeupLab` exposé pour probe.mjs → output/claude-artifact/probe (jamais envoyé)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import app from '../../apps/web-studio/vite.config.ts';

const PROBE = process.env.PROBE === '1',
  here = import.meta.dirname,
  root = resolve(here, '../../apps/web-studio'),
  read = name => readFileSync(resolve(here, name), 'utf8'),
  { BUNDLED_SHEETS, FACES, HAIR, RELAYED_SHEETS } = await import('./selection.mjs'),
  ROOT =
    "(typeof document !== 'undefined' ? new URL('./', document.baseURI).href : new URL('../', self.location.href).href)",
  SEARCH = {
    '/index.html':
      "Studio expérimental de maquillage sur un visage 3D rendu en WebGPU. On choisit des produits, des teintes et une coiffure, puis on peint au pinceau sur la peau, avec annulation, styles guidés et éclairages. Interface en verre dépoli autour d'un portrait plein écran.",
    '/timelapse.html':
      "Rendu d'appoint du studio Makeup Lab qui rejoue un look de maquillage étape par étape pour produire un timelapse ou des vignettes. Page technique sans interface propre.",
  };
const must = (code, from, to, file) => {
  if (code.split(from).length !== 2) throw Error(`${file} : motif à revoir « ${from.slice(0, 60)} »`);
  return code.replace(from, () => to);
};
const sources = () => ({
  name: 'claude-artifact-sources',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0];
    if (!file.startsWith(resolve(root, 'src')) || !/\.tsx?$/.test(file)) return null;
    let out = code;
    // Les listes restent entières (portraits, préférences) : seules les galeries se limitent à ce qui est hébergé.
    if (file.endsWith('/FaceGallery.tsx'))
      out = must(
        out,
        '{METAHUMAN_FACES.map(',
        `{METAHUMAN_FACES.filter(entry => ${JSON.stringify(FACES)}.includes(entry.id)).map(`,
        file,
      );
    if (file.endsWith('/HairGallery.tsx'))
      out = must(
        out,
        'HAIR_STYLES.filter(entry => ',
        `HAIR_STYLES.filter(entry => ${JSON.stringify(['none', ...HAIR])}.includes(entry.id) && `,
        file,
      );
    // Les coupes SAFE-Hair ne sont pas en ligne : leur case n'aurait aucun effet.
    if (file.endsWith('/HairGallery.tsx'))
      out = must(
        out,
        '<label className="hair-option">',
        '<label className="hair-option" style={{ display: "none" }}>',
        file,
      );
    if (PROBE && file.endsWith('/App.tsx'))
      out = must(out, 'if (import.meta.env.DEV) window.__makeupLab', 'window.__makeupLab', file);
    if (!/['"`]\/assets\//.test(out)) return out === code ? null : out;
    out = out
      .replace(/(['"])\/assets\/([^'"\n]*)\1/g, '(__ML_ROOT + $1assets/$2$1)')
      .replace(/`\/assets\//g, '`${__ML_ROOT}assets/');
    return `const __ML_ROOT = ${ROOT};\n${out}`;
  },
});
const relay = () => ({
  name: 'claude-artifact-relay',
  generateBundle() {
    const table = Object.entries(JSON.parse(read('hosted.v2.json')).files).map(([key, { url, kind }]) => [
        key,
        { url, kind },
      ]),
      sheets = FACES.flatMap(face => RELAYED_SHEETS.map(name => `avatars/${face}/${name}.json`))
        .filter(key => existsSync(resolve(root, 'public/assets', key)))
        .map(key => [key, { json: JSON.parse(readFileSync(resolve(root, 'public/assets', key), 'utf8')) }]),
      code = [read('strands-gltf.mjs').replace(/^export /gm, ''), read('hosted-assets.js').replace(/^import .*$/m, '')];
    this.emitFile({
      type: 'asset',
      name: 'hosted-assets.js',
      source: `(() => {\nconst HOSTED = ${JSON.stringify(Object.fromEntries([...table, ...sheets]))},\n  BUNDLED = ${JSON.stringify({ faces: FACES, sheets: BUNDLED_SHEETS })};\n${code.join('\n')}\n})();\n`,
    });
  },
  transformIndexHtml: {
    order: 'post',
    handler(html, { path, bundle }) {
      const file = Object.values(bundle ?? {}).find(part => part.names?.includes('hosted-assets.js'))?.fileName;
      if (!file || !SEARCH[path]) throw Error(`${path} : relais ou description absents.`);
      return {
        // Avant tout module, qui sont différés : le relais est en place quand le studio demande son premier fichier.
        html: must(
          html,
          '</title>',
          `</title>\n    <meta name="claude:search" content="${SEARCH[path]}" />\n    <script src="./${file}"></script>`,
          path,
        ),
        tags: [],
      };
    },
  },
});
export default defineConfig({
  root,
  base: './',
  plugins: [sources(), ...app.plugins.flat(Infinity), relay()],
  worker: { plugins: () => [sources()] },
  build: {
    target: 'es2022',
    outDir: resolve(here, `../../output/claude-artifact/${PROBE ? 'probe' : 'site'}`),
    emptyOutDir: true,
    copyPublicDir: false,
    rolldownOptions: { input: { index: resolve(root, 'index.html'), timelapse: resolve(root, 'timelapse.html') } },
  },
});
