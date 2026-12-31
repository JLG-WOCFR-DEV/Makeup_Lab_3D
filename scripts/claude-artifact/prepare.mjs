// Prépare la mise à jour du studio en ligne, sans rien envoyer. Tout s'écrit dans output/claude-artifact/.
// node scripts/claude-artifact/prepare.mjs models              modèles à envoyer (upload_asset) → models/, uploads.json
// node scripts/claude-artifact/prepare.mjs record <liste.json> réponse de list_assets → adresses dans hosted.v2.json
// node scripts/claude-artifact/prepare.mjs plan <fichiers.json> après le build, réponse de list_files → plan.json (publish_files)
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { dataToGltf, faceData } from './data-gltf.mjs';
import {
  BUNDLED_SHEETS,
  CARDS,
  DRAWN,
  FACES,
  RELAYED_CARDS,
  RELAYED_FACES,
  RELAYED_IMAGES,
  RELAYED_SHEETS,
} from './selection.mjs';
import { fromGltf, openGltf, toGltf } from './strands-gltf.mjs';

const PUBLIC = 'apps/web-studio/public/assets/',
  HAIR = 'avatars/makeup-neutral/hair/',
  OUT = 'output/claude-artifact/',
  TABLE = 'scripts/claude-artifact/hosted.v2.json',
  sha = bytes => createHash('sha256').update(bytes).digest('hex'),
  json = path => JSON.parse(readFileSync(path, 'utf8')),
  save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 1) + '\n'),
  hosted = json(TABLE),
  /** Modèles d'un visage relayé : tête, contour des yeux, cils. */
  faceModels = face => {
    const manifest = json(`${PUBLIC}avatars/${face}/manifest.json`);
    return [
      { file: manifest.geometry, sha256: manifest.sha256 },
      manifest.eyeDetails,
      json(`${PUBLIC}avatars/${face}/eyelashes.json`).geometry,
    ];
  },
  dataOf = face =>
    faceData(
      file => json(`${PUBLIC}avatars/${face}/${file}`),
      file => existsSync(`${PUBLIC}avatars/${face}/${file}`),
    ),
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
        `${models}${basename(key).replace(/(\.[0-9a-f]{12})?\.(glb|bin|lossless\.webp)$/, '')}-${kind}.${hash.slice(0, 12)}.${kind === 'image' ? 'webp' : 'glb'}`,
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
  for (const style of RELAYED_CARDS) add(`${HAIR}${style}.glb`, 'glb', readFileSync(`${PUBLIC}${HAIR}${style}.glb`));
  for (const face of RELAYED_FACES) {
    const folder = `avatars/${face}/`,
      exact = (file, sha256) => {
        const bytes = readFileSync(`${PUBLIC}${folder}${file}`);
        if (sha(bytes) !== sha256) throw Error(`${folder}${file} : empreinte inattendue.`);
        return bytes;
      };
    for (const { file, sha256 } of faceModels(face)) add(folder + file, 'glb', exact(file, sha256));
    for (const [file, { sha256, arrays, points }] of Object.entries(dataOf(face))) {
      const model = dataToGltf(exact(file, sha256), basename(file), arrays, points),
        { head, body } = openGltf(model.buffer);
      if (sha(new Uint8Array(body, 0, head.buffers[0].byteLength)) !== sha256)
        throw Error(`${folder}${file} : altéré.`);
      add(folder + file, 'data', model);
    }
  }
  // Le studio contrôle l'empreinte de ces jumeaux : une image recompressée par l'hébergement serait refusée.
  for (const face of FACES)
    for (const [source, { file, sha256 }] of Object.entries(json(`${PUBLIC}avatars/${face}/lossless.v1.json`).files)) {
      const key = `avatars/${face}/${file}`,
        card = /^hair\/([\w-]+)-attribute\.png$/.exec(source)?.[1];
      if (!RELAYED_IMAGES.test(key) || (card && !CARDS.includes(card))) continue;
      const bytes = readFileSync(PUBLIC + key);
      if (sha(bytes) !== sha256) throw Error(`${key} : empreinte inattendue.`);
      add(key, 'image', bytes);
    }
  // skin-wrinkles-v1 : quatre images et deux grilles de masques par visage. build.vite.config.mjs intègre leur manifeste au relais.
  for (const face of FACES) {
    const folder = `avatars/${face}/`,
      { masks, textures } = json(`${PUBLIC}${folder}skin-wrinkles.json`);
    for (const { file, sha256 } of [masks, ...Object.values(textures)]) {
      const bytes = readFileSync(`${PUBLIC}${folder}${file}`),
        grid = masks.size ** 2 * 4;
      if (sha(bytes) !== sha256) throw Error(`${folder}${file} : empreinte inattendue.`);
      if (file !== masks.file) add(folder + file, 'image', bytes);
      else
        add(
          folder + file,
          'data',
          dataToGltf(
            bytes,
            basename(file),
            [0, grid].map(at => [at, grid, 5121, 'SCALAR']),
          ),
        );
    }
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
  // Un modèle refait change de nom de fichier : son ancienne adresse ne sert plus.
  const styleOf = key => key.replace(/\.[0-9a-f]{12}\.(bin|glb|lossless\.webp)$/, '.$1');
  for (const { key, kind, sha256 } of uploads) {
    const url = online.get(sha256);
    if (!url) throw Error(`Pas encore en ligne : ${key}`);
    for (const old of Object.keys(hosted.files))
      if (old !== key && styleOf(old) === styleOf(key)) delete hosted.files[old];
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
  // Refait en entier à chaque fois : un fichier abandonné resterait sinon en ligne.
  rmSync(extra, { recursive: true, force: true });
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

  for (const id of RELAYED_CARDS) {
    const { attribute, tangent } = styles[id],
      twin = attribute.replace(/\.png$/, '.lossless.webp');
    for (const file of [existsSync(`${PUBLIC}${HAIR}${twin}`) ? twin : attribute, tangent, `thumb-${id}.webp`])
      cpSync(`${PUBLIC}${HAIR}${file}`, `${extra}assets/${HAIR}${file}`);
  }
  // Jumeaux gzip : l'hébergement ne les sert pas comme ressources, le studio lit donc l'original par le relais.
  const lossless = (face, dropped) => {
    const index = json(`${PUBLIC}avatars/${face}/lossless.v1.json`);
    index.files = Object.fromEntries(Object.entries(index.files).filter(([file]) => !dropped(file)));
    write(`assets/avatars/${face}/lossless.v1.json`, index);
    return index.files;
  };
  lossless('makeup-neutral', file => RELAYED_CARDS.some(id => file === `hair/${id}.glb`));
  for (const face of RELAYED_FACES) {
    const folder = `avatars/${face}/`,
      index = lossless(face, file => /\.(glb|bin)$/.test(file)),
      images = [
        ...Object.values(json(`${PUBLIC}${folder}manifest.json`).textures),
        json(`${PUBLIC}${folder}eyelashes.json`).texture,
      ].map(({ file }) => index[file]?.file ?? file);
    for (const file of [
      ...images,
      'thumb.webp',
      'brows/brows.v3.json',
      ...['manifest', 'face-motion', 'hair-fit', 'lid-fold', 'paint-uv-repair']
        .map(name => `${name}.json`)
        .filter(name => existsSync(`${PUBLIC}${folder}${name}`)),
    ])
      cpSync(`${PUBLIC}${folder}${file}`, `${extra}assets/${folder}${file}`);
  }
  // skin-preview-v1 : versions réduites du premier visage, nommées par l'index de chaque visage.
  for (const face of FACES) {
    const folder = `avatars/${face}/`;
    if (face !== 'makeup-neutral' && !RELAYED_FACES.includes(face)) lossless(face, () => false);
    for (const { file } of Object.values(json(`${PUBLIC}${folder}lossless.v1.json`).previews))
      cpSync(`${PUBLIC}${folder}${file}`, `${extra}assets/${folder}${file}`);
    // Ajoutés après la première mise en ligne des visages : leur absence ne fait aucune erreur.
    for (const file of ['lid-fold.json', 'open-smile-v2.json'])
      if (existsSync(`${PUBLIC}${folder}${file}`))
        cpSync(`${PUBLIC}${folder}${file}`, `${extra}assets/${folder}${file}`);
  }
  // Dernière étape des visages : leurs fiches, telles qu'elles partiraient une à une, tiennent dans un seul fichier.
  for (const face of FACES) {
    const folder = `assets/avatars/${face}/`,
      sheets = {};
    for (const name of BUNDLED_SHEETS) {
      const path = [extra, 'apps/web-studio/public/']
        .map(root => `${root}${folder}${name}.json`)
        .find(path => existsSync(path));
      if (path) sheets[name] = json(path);
    }
    write(`${folder}sheets.json`, sheets);
  }
  // Le studio lit le placement v3 des sourcils ; les versions 1 et 2 ne servent qu'en son absence.
  const oldBrows = new Set(
    FACES.filter(face => !RELAYED_FACES.includes(face)).flatMap(face => {
      const folder = `${PUBLIC}avatars/${face}/brows/`,
        kept = new Set(Object.values(json(`${folder}brows.v3.json`).styles).map(style => style.file));
      return ['brows.json', 'brows.v2.json']
        .flatMap(name => [name, ...Object.values(json(folder + name).styles).map(style => style.file)])
        .filter(file => !kept.has(file))
        .map(file => `assets/avatars/${face}/brows/${file}`);
    }),
  );

  const online = new Map(json(input).files.map(f => [f.path, f.sha256])),
    sheets = new Set(
      FACES.flatMap(face => [...RELAYED_SHEETS, ...BUNDLED_SHEETS].map(name => `assets/avatars/${face}/${name}.json`)),
    ),
    relayed = path => sheets.has(path) || (path.startsWith('assets/') && path.slice(7) in hosted.files),
    next = new Map(
      [site, extra]
        .flatMap(root => walk(root).map(path => [relative(root, path), resolve(path)]))
        .filter(([as]) => !relayed(as)),
    ),
    files = [...next]
      .filter(([as, path]) => online.get(as) !== sha(readFileSync(path)))
      .map(([as, path]) => ({ as, path })),
    // Morceaux de code des versions passées, anciens placements de sourcils, premier sourire, fichiers désormais relayés.
    remove = [...online.keys()].filter(
      path =>
        (/^assets\/[^/]+$/.test(path) && !next.has(path)) ||
        oldBrows.has(path) ||
        path.endsWith('/open-smile.json') ||
        relayed(path),
    ),
    after = new Set([...online.keys(), ...next.keys()].filter(path => !remove.includes(path)));
  // Chaque fichier déjà en ligne et gardé doit être celui du studio local.
  const stale = [...after].filter(
    path =>
      !next.has(path) &&
      !path.endsWith('lossless.v1.json') &&
      existsSync(`apps/web-studio/public/${path}`) &&
      online.get(path) !== sha(readFileSync(`apps/web-studio/public/${path}`)),
  );
  if (stale.length) throw Error(`Fichiers en ligne périmés : ${stale.join(', ')}`);
  const sizes = new Map(json(input).files.map(f => [f.path, f.size])),
    weight = [...after].reduce((n, path) => n + (next.has(path) ? statSync(next.get(path)).size : sizes.get(path)), 0);
  if (after.size > 512 || weight > 256 * 2 ** 20)
    throw Error(`Trop pour une version : ${after.size} fichiers, ${(weight / 2 ** 20).toFixed(0)} Mio.`);
  save(`${OUT}plan.json`, { files, remove, after: [...after].sort() });
  console.log(
    `${files.length} fichiers à envoyer, ${remove.length} à retirer, ${after.size} en ligne ensuite (512 au plus), ${(weight / 2 ** 20).toFixed(0)} Mio (256 au plus)`,
  );
} else throw Error('Étape attendue : models, record ou plan.');
