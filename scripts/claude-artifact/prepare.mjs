// Prépare la mise à jour du studio en ligne, sans rien envoyer. Tout s'écrit dans output/claude-artifact/.
// node scripts/claude-artifact/prepare.mjs models              modèles à envoyer (upload_asset) → models/, uploads.json
// node scripts/claude-artifact/prepare.mjs record <liste.json> réponse de list_assets → adresses dans hosted.v2.json
// node scripts/claude-artifact/prepare.mjs plan <fichiers.json> après le build, réponse de list_files → plan.json (publish_files)
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { CARDS, DRAWN } from './selection.mjs';
import { fromGltf, toGltf } from './strands-gltf.mjs';

const PUBLIC = 'apps/web-studio/public/assets/',
  HAIR = 'avatars/makeup-neutral/hair/',
  OUT = 'output/claude-artifact/',
  TABLE = 'scripts/claude-artifact/hosted.v2.json',
  sha = bytes => createHash('sha256').update(bytes).digest('hex'),
  json = path => JSON.parse(readFileSync(path, 'utf8')),
  save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 1) + '\n'),
  hosted = json(TABLE),
  walk = folder =>
    readdirSync(folder, { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? walk(join(folder, e.name)) : [join(folder, e.name)],
    );
const [, , step, input] = process.argv;

if (step === 'models') {
  const models = `${OUT}models/`,
    strands = json(`${PUBLIC}${HAIR}strands/atelier.json`).styles,
    wanted = {};
  mkdirSync(models, { recursive: true });
  const add = (key, kind, bytes) => {
    const hash = sha(bytes),
      path = resolve(
        `${models}${basename(key).replace(/\.(glb|[0-9a-f]{12}\.bin)$/, '')}-${kind}.${hash.slice(0, 12)}.glb`,
      );
    writeFileSync(path, bytes);
    wanted[key] = { kind, sha256: hash, bytes: bytes.length, path };
  };
  for (const style of DRAWN) {
    add(`${HAIR}${style}.glb`, 'glb', readFileSync(`${PUBLIC}${HAIR}${style}.glb`));
    const { file, sha256 } = strands[style],
      source = readFileSync(`${PUBLIC}${HAIR}strands/${file}`),
      model = toGltf(source, style);
    if (sha(source) !== sha256 || sha(new Uint8Array(fromGltf(model.buffer))) !== sha256)
      throw Error(`${style} : mèches altérées par la conversion.`);
    add(`${HAIR}strands/${file}`, 'strands', model);
  }
  save(
    `${OUT}models.json`,
    Object.entries(wanted).map(([key, { path }]) => ({ key, path })),
  );
  const uploads = Object.entries(wanted)
    .filter(([key, entry]) => hosted.files[key]?.sha256 !== entry.sha256)
    .map(([key, entry]) => ({ key, ...entry }));
  save(`${OUT}uploads.json`, uploads);
  console.log(
    `${Object.keys(wanted).length} modèles, ${uploads.length} à envoyer, ${(uploads.reduce((n, u) => n + u.bytes, 0) / 1e6).toFixed(1)} Mo`,
  );
} else if (step === 'record') {
  const online = new Map(json(input).assets.map(asset => [asset.sha256, asset.url])),
    uploads = json(`${OUT}uploads.json`);
  // Une coupe redessinée change de nom de fichier : son ancienne adresse ne sert plus.
  const styleOf = key => key.replace(/\.[0-9a-f]{12}\.bin$/, '');
  for (const { key, kind, sha256 } of uploads) {
    const url = online.get(sha256);
    if (!url) throw Error(`Pas encore en ligne : ${key}`);
    for (const old of Object.keys(hosted.files))
      if (old !== key && old.startsWith(HAIR) && styleOf(old) === styleOf(key)) delete hosted.files[old];
    hosted.files[key] = { url, kind, sha256 };
  }
  for (const [key, { sha256, url }] of Object.entries(hosted.files))
    if (online.get(sha256) !== url) throw Error(`Adresse périmée : ${key}`);
  save(TABLE, hosted);
  console.log(`${Object.keys(hosted.files).length} modèles hébergés`);
} else if (step === 'plan') {
  const site = `${OUT}site/`,
    extra = `${OUT}extra/`,
    write = (path, value) => {
      mkdirSync(join(extra, path, '..'), { recursive: true });
      writeFileSync(join(extra, path), JSON.stringify(value));
    };
  // Coiffures : manifestes réduits à ce qui est hébergé. Les cartes dessinées ici partagent le même atlas, envoyé une fois.
  const manifest = json(`${PUBLIC}${HAIR}manifest.json`),
    styles = Object.fromEntries([...CARDS, ...DRAWN].map(id => [id, structuredClone(manifest.styles[id])])),
    atlas = structuredClone(styles[DRAWN[0]]);
  for (const id of DRAWN) {
    const own = styles[id];
    for (const part of ['attribute', 'tangent']) {
      if (own.files[own[part]].sha256 !== atlas.files[atlas[part]].sha256) throw Error(`${id} : atlas différent.`);
      delete own.files[own[part]];
      own.files[atlas[part]] = atlas.files[atlas[part]];
      own[part] = atlas[part];
    }
  }
  write(`assets/${HAIR}manifest.json`, {
    ...manifest,
    styles,
    thumbnails: Object.fromEntries(['none', ...Object.keys(styles)].map(id => [id, manifest.thumbnails[id]])),
  });
  const drawn = json(`${PUBLIC}${HAIR}strands/atelier.json`);
  write(`assets/${HAIR}strands/atelier.json`, {
    ...drawn,
    styles: Object.fromEntries(DRAWN.map(id => [id, drawn.styles[id]])),
  });
  for (const file of [atlas.attribute, atlas.tangent, ...DRAWN.map(id => `thumb-${id}.webp`)])
    cpSync(`${PUBLIC}${HAIR}${file}`, `${extra}assets/${HAIR}${file}`);
  for (const file of ['favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.webmanifest'])
    cpSync(`apps/web-studio/public/${file}`, extra + file);

  const online = new Map(json(input).files.map(f => [f.path, f.sha256])),
    next = new Map([site, extra].flatMap(root => walk(root).map(path => [relative(root, path), resolve(path)]))),
    files = [...next]
      .filter(([as, path]) => online.get(as) !== sha(readFileSync(path)))
      .map(([as, path]) => ({ as, path })),
    // Morceaux de code des versions passées, et l'ancienne table des sourcils, reprise par le relais.
    remove = [...online.keys()].filter(
      path => (/^assets\/[^/]+$/.test(path) && !next.has(path)) || path === 'assets/avatars/brows/hosted.v1.json',
    ),
    after = new Set([...online.keys(), ...next.keys()].filter(path => !remove.includes(path)));
  // Chaque fichier déjà en ligne et gardé doit être celui du studio local, sauf les sourcils v1/v2, que l'app ne lit plus.
  const stale = [...after].filter(
    path =>
      !next.has(path) &&
      !/brows\.(v2\.)?json$|lossless\.v1\.json$/.test(path) &&
      existsSync(`apps/web-studio/public/${path}`) &&
      online.get(path) !== sha(readFileSync(`apps/web-studio/public/${path}`)),
  );
  if (stale.length) throw Error(`Fichiers en ligne périmés : ${stale.join(', ')}`);
  save(`${OUT}plan.json`, { files, remove, after: [...after].sort() });
  console.log(
    `${files.length} fichiers à envoyer, ${remove.length} à retirer, ${after.size} en ligne ensuite (512 au plus)`,
  );
} else throw Error('Étape attendue : models, record ou plan.');
