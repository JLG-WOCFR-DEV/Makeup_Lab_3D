// Essai sans écran du studio en ligne avant l'envoi : seuls les fichiers prévus au plan existent, les modèles passent par /_blob/.
// PROBE=1 npx vite build --config scripts/claude-artifact/build.vite.config.mjs && node scripts/claude-artifact/probe.mjs
// PART=start,sheets,hair,faces,brows,example,liner,crease,blush,lips,profile,recent,trial,depth,reset,wrinkles  FACE=aoi,lani (faces seulement, avec tous leurs sourcils)  SITE=site|probe (start seulement)  NOTABLE=1 : contrôle négatif, sans le relais. Aucune image n'est écrite.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { extname } from 'node:path';
import { BUNDLED_SHEETS, CARDS, DRAWN, FACES, HAIR } from './selection.mjs';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const OUT = 'output/claude-artifact/',
  parts = (
    process.env.PART ??
    'start,sheets,hair,faces,brows,example,liner,crease,blush,lips,profile,recent,trial,depth,reset,wrinkles'
  ).split(','),
  site = process.env.SITE ?? 'probe',
  plan = JSON.parse(readFileSync(`${OUT}plan.json`)),
  { files: hosted } = JSON.parse(readFileSync('scripts/claude-artifact/hosted.v2.json')),
  local = new Map(JSON.parse(readFileSync(`${OUT}models.json`)).map(model => [model.key, model.path])),
  planned = new Set(plan.after),
  BROWS = Object.keys(hosted).flatMap(key => /^avatars\/brows\/(.+)\.glb$/.exec(key)?.[1] ?? []),
  // Le studio ne doit rien supposer de son adresse : il est servi sous un chemin quelconque.
  ORIGIN = 'https://studio.test',
  BASE = `${ORIGIN}/a/b/`,
  TYPES = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.wasm': 'application/wasm',
    '.webmanifest': 'application/manifest+json',
    '.jpg': 'image/jpeg',
  };
/** Positions de sourcils : même enveloppe glTF que la ressource en ligne (un seul bloc de données). */
const wrap = bytes => {
  const out = new Uint8Array(32 + bytes.length),
    view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, 4, 0x4e4f534a, 0x20207d7b, bytes.length, 0x004e4942].forEach((v, i) =>
    view.setUint32(i * 4, v, true),
  );
  out.set(bytes, 32);
  return out;
};
const blobs = new Map(
  Object.entries(hosted).map(([key, { url, kind }]) => {
    const path = local.get(key) ?? `apps/web-studio/public/assets/${key}`;
    return [url, () => (kind === 'bin' ? Buffer.from(wrap(readFileSync(path))) : readFileSync(path))];
  }),
);
const missing = new Set(),
  served = new Set(),
  errors = [];
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const context = await browser.newContext({ viewport: { width: 1350, height: 900 }, serviceWorkers: 'block' });
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.origin !== ORIGIN) {
    missing.add(`hors site : ${url.origin}`);
    return route.abort();
  }
  const blob = blobs.get(url.pathname);
  if (blob) {
    served.add(url.pathname);
    return route.fulfill({ body: blob(), contentType: 'model/gltf-binary' });
  }
  const path = url.pathname.startsWith('/a/b/') ? url.pathname.slice(5) || 'index.html' : null;
  if (path && process.env.NOTABLE && /hosted-assets-/.test(path))
    return route.fulfill({ body: '', contentType: 'text/javascript' });
  for (const root of path ? [`${OUT}${site}/`, `${OUT}extra/`, 'apps/web-studio/public/'] : []) {
    // Le build d'essai a ses propres noms de code ; tout le reste doit être au plan.
    if (root !== `${OUT}${site}/` && !planned.has(path)) break;
    try {
      const body = readFileSync(root + path);
      return await route.fulfill({ body, contentType: TYPES[extname(path)] ?? 'application/octet-stream' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  missing.add(url.pathname);
  return route.fulfill({ status: 404, body: '' });
});
await context.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'canvas { visibility: hidden !important }';
    document.head.append(style);
  });
  localStorage.setItem('makeup-lab.welcome.v1', 'closed');
});
const page = await context.newPage();
page.on('pageerror', error => errors.push(String(error.message).slice(0, 300)));
page.on(
  'console',
  m => m.type() === 'error' && !m.text().startsWith('Failed to load') && errors.push(m.text().slice(0, 300)),
);
let failed = 0;
const check = (name, ok, value = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}`, typeof value === 'string' ? value : JSON.stringify(value));
};
const wear = (style, face) =>
  page.evaluate(
    async ([id, wanted]) => {
      const lab = window.__makeupLab,
        wait = async test => {
          for (let i = 0; i < 600 && !test(); i++) await new Promise(r => setTimeout(r, 50));
        };
      await wait(() => lab.canMutate());
      if (wanted && lab.surface.metahumanFace !== wanted) await lab.switchAvatar('metahuman', wanted);
      await wait(() => lab.canMutate());
      lab.setOptions({ ...lab.options, hairStyle: id });
      await wait(() => lab.canMutate() && !lab.snapshot.hairLoading && lab.snapshot.hairShown === id);
      const { hairShown, hairRender, browStyle, paintMapping, error } = lab.snapshot;
      return {
        face: lab.surface.metahumanFace,
        hairShown,
        hairRender,
        browStyle,
        paintMapping,
        motion: !!lab.surface.faceRig,
        smile: lab.snapshot.openSmileAvailable,
        error,
      };
    },
    [style, face],
  );
try {
  await page.goto(BASE);
  if (site === 'probe') {
    await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 60_000 });
    check('démarrage', true, await page.evaluate(() => window.__makeupLab.snapshot.backend ?? ''));
  } else {
    await page.waitForFunction(() => !document.querySelector('.startup-progress, .stage-progress'), null, {
      timeout: 60_000,
    });
    await page.waitForTimeout(3000);
  }
  if (parts.includes('start')) {
    const open = async step => {
      await page.goto(`${BASE}?step=${step}`);
      const group = step === 'hair' ? 'hair-style' : 'metahuman-face';
      await page
        .waitForSelector(`input[type=radio][name="${group}"]`, { state: 'attached', timeout: 60_000 })
        .catch(() => {});
      return page.evaluate(
        name => [...document.querySelectorAll('input[type=radio]')].filter(i => i.name === name).map(i => i.value),
        group,
      );
    };
    const cuts = await open('hair');
    check(
      'galerie des coiffures',
      cuts.length === HAIR.length + 1 && HAIR.every(id => cuts.includes(id)),
      `${cuts.length} choix`,
    );
  }
  if (parts.includes('sheets')) {
    // Chaque fiche rendue par le relais, contre celle qui partirait seule ; une fiche absente répond 404, comme un fichier.
    const wanted = FACES.flatMap(face =>
        BUNDLED_SHEETS.map(name => {
          const key = `assets/avatars/${face}/${name}.json`,
            path = [`${OUT}extra/`, 'apps/web-studio/public/'].map(root => root + key).find(path => existsSync(path));
          return [key, path ? JSON.parse(readFileSync(path, 'utf8')) : null];
        }),
      ),
      got = await page.evaluate(
        keys =>
          Promise.all(
            keys.map(async key => {
              const response = await fetch(new URL(key, document.baseURI));
              return response.ok && response.headers.get('content-type')?.includes('json')
                ? response.json()
                : response.status;
            }),
          ),
        wanted.map(([key]) => key),
      ),
      wrong = wanted
        .filter(([, value], i) => JSON.stringify(got[i]) !== JSON.stringify(value ?? 404))
        .map(([key]) => key);
    check(
      'fiches des visages identiques par le relais',
      !wrong.length,
      `${wanted.length - wrong.length}/${wanted.length}`,
    );
  }
  if (parts.includes('hair'))
    for (const style of HAIR) {
      const r = await wear(style);
      const render = DRAWN.includes(style) ? 'strands' : 'cards';
      check(style, r.hairShown === style && r.hairRender === render && !r.error, r.hairRender);
    }
  const brows = style =>
    page.evaluate(async id => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, brows: id });
      for (let i = 0; i < 400 && !(lab.surface.browStyle === id && !lab.snapshot.browLoading); i++)
        await new Promise(r => setTimeout(r, 50));
      return lab.surface.browStyle;
    }, style);
  if (parts.includes('faces'))
    for (const [i, face] of (process.env.FACE?.split(',') ?? FACES).entries()) {
      const r = await wear(i % 2 ? CARDS[0] : DRAWN[0], face);
      check(`visage ${face}`, r.face === face && r.paintMapping === 'applied' && r.motion && r.smile && !r.error, r);
      if (!process.env.FACE) continue;
      const styles = Object.keys(
          JSON.parse(readFileSync(`apps/web-studio/public/assets/avatars/${face}/brows/brows.v3.json`)).styles,
        ),
        wrong = [];
      for (const id of styles) if ((await brows(id)) !== id) wrong.push(id);
      check(`${styles.length} sourcils sur ${face}`, !wrong.length, wrong);
    }
  if (parts.includes('brows'))
    for (const id of BROWS) {
      const shown = await brows(id);
      check(`sourcils ${id}`, shown === id, shown);
    }
  if (parts.includes('example')) {
    await page.goto(`${BASE}?example=larmes-de-verre`);
    await page
      .waitForFunction(() => window.__makeupLab?.snapshot.strokes > 0, null, { timeout: 60_000 })
      .catch(() => {});
    const strokes = await page.evaluate(() => window.__makeupLab?.snapshot.strokes ?? 0);
    check('exemple rejoué', strokes > 0, `${strokes} gestes`);
  }
  // Guides sur la peau : morceau et style chargés à la demande, trait posé en entier.
  for (const [part, step, label] of [
    ['liner', 'eyes', 'Guide de liner'],
    ['crease', 'eyes', 'Guide du creux'],
    ['blush', 'sculpt', 'Guide du blush'],
    ['lips', 'lips', 'Guide des lèvres'],
  ]) {
    if (!parts.includes(part)) continue;
    await page.goto(`${BASE}?step=${step}&layout=immersive`);
    await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 60_000 });
    await page.evaluate(
      name => [...document.querySelectorAll('.hair-salon-open')].find(b => b.textContent.includes(name))?.click(),
      label,
    );
    const trace = page.locator('.liner-guide-card').getByRole('button', { name: /^Tracer/ });
    await trace.click({ timeout: 20_000 });
    await page
      .waitForFunction(() => window.__makeupLab.snapshot.strokes > 0 && window.__makeupLab.canMutate(), null, {
        timeout: 30_000,
      })
      .catch(() => {});
    const { strokes, said } = await page.evaluate(() => ({
      strokes: window.__makeupLab.snapshot.strokes,
      said: [...document.querySelectorAll('[aria-live], [role=status]')].map(e => e.textContent.trim()).filter(Boolean),
    }));
    check(`${label} : tracé`, strokes > 0, `${strokes} gestes${strokes ? '' : ` · ${said.join(' | ')}`}`);
  }
  // Mon profil beauté : morceaux et styles chargés à la demande, emplacement dessiné.
  if (parts.includes('profile')) {
    await page.goto(`${BASE}?step=lips`);
    await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 60_000 });
    const card = page.locator('.beauty-profile');
    await card.locator('summary').click({ timeout: 20_000 });
    await card.getByRole('radio', { name: /^Fines/ }).check();
    await card.getByRole('button', { name: 'Voir mes conseils' }).click();
    await card.getByRole('button', { name: 'Montrer où' }).click();
    const drawn = await page
      .waitForFunction(
        () => [...document.querySelectorAll('.placement-line')].filter(path => path.getAttribute('d')).length,
        null,
        { timeout: 20_000 },
      )
      .then(count => count.jsonValue());
    check('profil beauté, emplacement dessiné', drawn === 4, `${drawn} tracés`);
  }
  // Réglages chargés à la demande : chacun s'allume sans fichier absent, et la tête suit la caméra en outil Rotation.
  if (parts.includes('trial')) {
    await page.goto(BASE);
    await page.waitForFunction(() => window.__makeupLab?.canMutate() && !window.__makeupLab.arriving, null, {
      timeout: 60_000,
    });
    await page.getByRole('button', { name: 'Diagnostics', exact: true }).click();
    await page.getByRole('button', { name: 'Essai de dix minutes' }).click();
    await page.getByRole('button', { name: 'Arrêter' }).waitFor({ timeout: 20_000 });
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Arrêter' }).click();
    const summary = await page.getByRole('textbox', { name: 'Texte du bilan' }).inputValue();
    check('essai de dix minutes lancé, arrêté, bilan écrit', summary.length > 40, `${summary.length} caractères`);
  }
  if (parts.includes('recent')) {
    await page.goto(`${BASE}?step=face`);
    await page.waitForFunction(() => window.__makeupLab?.canMutate() && !window.__makeupLab.arriving, null, {
      timeout: 60_000,
    });
    const labels = await page.evaluate(async () => {
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Avancé')?.click();
      for (let i = 0; i < 100 && !document.body.textContent.includes('Duvet du visage'); i++)
        await new Promise(r => setTimeout(r, 50));
      return ['Duvet du visage', 'Plis et rougeurs'].map(name => document.body.textContent.includes(name));
    });
    check('duvet et plis d’expression proposés', labels[0] && labels[1], labels);
    const shown = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        wait = async test => {
          for (let i = 0; i < 400 && !test(); i++) await new Promise(r => setTimeout(r, 50));
          return !!test();
        };
      lab.setOptions({
        ...lab.options,
        tool: 'orbit',
        pearlLuster: 'pearl-luster-v1',
        jewelry: { model: 'face-jewelry-v2', metal: 'gold', size: 1, slots: { rightLobe1: 'atelier-pearl-chain' } },
      });
      const { target } = lab.controls,
        d = lab.camera.position.distanceTo(target);
      lab.camera.position.set(target.x + d * Math.sin(0.42), target.y, target.z + d * Math.cos(0.42));
      lab.renderRequested = true;
      return {
        nacre: await wait(() => lab.pearl),
        regard: lab.options.faceMotion.eyeContact,
        tete: await wait(() => lab.headPoise.rotation.y > 0.12),
        erreur: lab.snapshot.error,
      };
    });
    check('nacre, regard et tête', shown.nacre && shown.regard && shown.tete && !shown.erreur, shown);
  }
  // Creux entre les mèches : mesurés par un worker du build, allumés d'origine ; ondulations arrondies au chargement.
  if (parts.includes('depth')) {
    await page.goto(BASE);
    await page.waitForFunction(() => window.__makeupLab?.canMutate() && !window.__makeupLab.arriving, null, {
      timeout: 60_000,
    });
    for (const [style, points] of [
      ['atelier-hollywood', 689_128],
      ['atelier-long-layers', 0],
    ]) {
      const worn = await wear(style),
        r = await page.evaluate(async () => {
          const { surface, options } = window.__makeupLab,
            strands = surface.visibleHair.strandHair,
            bytes = () => strands.mesh.geometry.getAttribute('hairDepth').array;
          let dark = 0;
          for (let i = 0; i < 300 && !dark; i++) {
            await new Promise(r => setTimeout(r, 50));
            const array = bytes();
            for (let k = 0; k < array.length; k += 4) if (array[k] < 128) dark++;
            dark /= array.length / 4;
          }
          return { option: options.hairDepth, dark, points: strands.set.points.length / 3 };
        });
      check(
        `creux entre les mèches, ${style}`,
        r.option === 'hair-depth-v1' && r.dark > 0.05 && (!points || r.points === points) && !worn.error,
        r,
      );
    }
  }
  // Réinitialiser par défaut : dialogue chargé du build, rechargement sous ce chemin, étude rangée, réglages d'origine.
  if (parts.includes('reset')) {
    const ready = () =>
      page.waitForFunction(() => window.__makeupLab?.canMutate() && !window.__makeupLab.arriving, null, {
        timeout: 60_000,
      });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('makeup-lab-hair-v1', 'atelier-bob'));
    await page.reload();
    await ready();
    const before = await page.evaluate(() => {
      const lab = window.__makeupLab;
      lab.setFaceProfile({
        ...lab.snapshot.faceProfile,
        parameters: { ...lab.snapshot.faceProfile.parameters, jawWidth: 0.4 },
      });
      lab.commitFaceEdit();
      return { hair: lab.options.hairStyle, jaw: lab.snapshot.faceProfile.parameters.jawWidth };
    });
    await ready();
    await page.locator('.desk-more-toggle').click();
    await page.getByRole('menuitem', { name: 'Réinitialiser par défaut…' }).click();
    await Promise.all([
      page.waitForEvent('framenavigated', { timeout: 30_000 }),
      page.getByRole('button', { name: 'Réinitialiser', exact: true }).click(),
    ]);
    await ready();
    const after = await page.evaluate(() => {
      const lab = window.__makeupLab;
      return { hair: lab.options.hairStyle, jaw: lab.snapshot.faceProfile.parameters.jawWidth };
    });
    await page.getByRole('button', { name: 'Mes looks', exact: true }).click();
    const shelved = page.getByRole('button', { name: /^Ouvrir Avant réinitialisation/ });
    await shelved.first().waitFor({ timeout: 10_000 });
    const looks = await shelved.count();
    check(
      'réinitialiser par défaut',
      before.hair === 'atelier-bob' && before.jaw === 0.4 && after.hair === 'bob' && !after.jaw && looks === 1,
      { before, after, looks },
    );
  }
  // Plis et rougeurs d'expression : cartes et masques de chaque visage lus par le relais, empreintes contrôlées par le studio.
  if (parts.includes('wrinkles')) {
    await page.goto(BASE);
    await page.waitForFunction(() => window.__makeupLab?.canMutate() && !window.__makeupLab.arriving, null, {
      timeout: 60_000,
    });
    for (const face of FACES) {
      const r = await page.evaluate(async wanted => {
        const lab = window.__makeupLab,
          wait = async test => {
            for (let i = 0; i < 600 && !test(); i++) await new Promise(r => setTimeout(r, 50));
            return !!test();
          };
        await wait(() => lab.canMutate());
        if (lab.surface.metahumanFace !== wanted) await lab.switchAvatar('metahuman', wanted);
        await wait(() => lab.canMutate() && !lab.arriving);
        lab.setOptions({ ...lab.options, skinWrinkles: 'skin-wrinkles-v1' });
        const shown = await wait(() => lab.skinWrinkles?.fits(lab.mesh));
        return { face: lab.surface.metahumanFace, shown, error: lab.snapshot.error };
      }, face);
      check(`plis d’expression, ${face}`, r.face === face && r.shown && !r.error, r);
    }
  }
} catch (error) {
  failed++;
  console.log('ÉCHEC', String(error.message).split('\n')[0]);
}
check('aucun fichier absent', !missing.size, [...missing].slice(0, 12));
check('aucune erreur', !errors.length, [...new Set(errors)].slice(0, 6));
console.log(`${served.size} modèles lus par le relais, ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
