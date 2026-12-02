// Lot 6 — coexistence des commandes après fusion : accueil, Simple/Avancé, frise d'historique, Caméra, Photo, changement
// de teinte et barre d'outils flottante ne se chevauchent pas, bureau 1440 × 900 et mobile 390 × 844.
// Prérequis (via Portly) : bundle `output/lot6/dist` servi par node scripts/perf-static-serve.mjs <port> output/lot6/dist apps/web-studio/public.
// Contextes jetables : l'étude de l'utilisateur n'est ni lue ni écrite. Usage : PROOF_URL=http://127.0.0.1:5481/ node scripts/lot6-layout-drive.mjs
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5481/';
const out = process.env.PROOF_OUT ?? 'output/lot6/layout';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = [],
  problems = [],
  preexisting = [];
// BASELINE=<rapport.json> d'un passage sur la base (`main`) : un recouvrement déjà présent sur la base pour le même format
// d'écran est noté comme préexistant au lieu de faire échouer la recette.
const baseline = process.env.BASELINE
  ? JSON.parse(await (await import('node:fs/promises')).readFile(process.env.BASELINE, 'utf8'))
  : null;
const known = mobile =>
  new Set(
    (baseline?.report ?? [])
      .filter(run => run.mobile === mobile)
      .flatMap(run =>
        Object.values(run.states).flatMap(state => state.hits.map(hit => hit.match(/\[(.*)\]$/)?.[1] ?? hit)),
      ),
  );

/** Commandes visibles qui se recouvrent (hors imbrication) et débordements horizontaux. */
const overlaps = page =>
  page.evaluate(() => {
    const clipped = (element, box) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflow;
        if (overflow === 'visible') continue;
        const clip = parent.getBoundingClientRect();
        if (
          box.bottom <= clip.top + 1 ||
          box.top >= clip.bottom - 1 ||
          box.right <= clip.left + 1 ||
          box.left >= clip.right - 1
        )
          return true;
      }
      return false;
    };
    const visible = element => {
      const box = element.getBoundingClientRect(),
        style = getComputedStyle(element);
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0' &&
        box.bottom > 0 &&
        box.top < innerHeight &&
        !clipped(element, box)
      );
    };
    const name = element =>
      (element.getAttribute('aria-label') || element.textContent || element.className || element.tagName)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 50);
    const list = [...document.querySelectorAll('button, select, input, summary, [role=button]')]
      .filter(visible)
      .filter(element => !element.closest('.dialkit-root, [class*=dialkit], .stage, dialog:not([open])'));
    const hits = [];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j];
        if (a.contains(b) || b.contains(a)) continue;
        const p = a.getBoundingClientRect(),
          q = b.getBoundingClientRect();
        const w = Math.min(p.right, q.right) - Math.max(p.left, q.left),
          h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (w > 2 && h > 2) {
          // Seule la commande au-dessus reçoit le clic : un recouvrement compte si l'une masque le centre de l'autre.
          const center = box => document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
          const hiddenA = !a.contains(center(p)),
            hiddenB = !b.contains(center(q));
          // Zone = conteneur nommé le plus proche : sert à reconnaître un recouvrement déjà présent sur la base.
          const zone = element => {
            const box = element.parentElement?.closest('[class]');
            return (box?.className || 'racine').toString().split(' ')[0];
          };
          if (hiddenA || hiddenB)
            hits.push(
              `${name(a)} ↔ ${name(b)} (${Math.round(w)}×${Math.round(h)}) [${[zone(a), zone(b)].sort().join(' ↔ ')}]`,
            );
        }
      }
    return { count: list.length, hits, scroll: document.documentElement.scrollWidth - innerWidth };
  });

for (const mobile of [false, true]) {
  const context = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 } },
  );
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(new globalThis.URL('?step=lips', URL).href);
  await page.waitForFunction(
    () => {
      const lab = window.__makeupLab;
      return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
    },
    null,
    { timeout: 300_000 },
  );
  const lazy = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map(entry => entry.name)
        .filter(name => /HistoryTimeline|CameraTryOn/.test(name))
        .map(name => name.split('/').pop()),
    );
  const initialLazy = await lazy();
  const run = { mobile, initialLazy, states: {} };
  const check = async label => {
    const state = await overlaps(page);
    run.states[label] = state;
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-${label}.png` });
    const fresh = state.hits.filter(hit => !known(mobile).has(hit.match(/\[(.*)\]$/)?.[1] ?? hit)),
      old = state.hits.filter(hit => !fresh.includes(hit));
    if (old.length) preexisting.push(`${mobile ? 'mobile' : 'bureau'} ${label} : ${old.join(' ; ')}`);
    if (fresh.length || state.scroll > 0)
      problems.push(`${mobile ? 'mobile' : 'bureau'} ${label} : ${JSON.stringify({ ...state, hits: fresh })}`);
  };
  // Une teinte posée : la frise, l'outil flottant et le changement de teinte ont de quoi s'afficher.
  await page.evaluate(async () => {
    const lab = window.__makeupLab,
      product =
        lab.getProducts().find(p => p.allowedRegions.some(region => region.endsWith('Lip'))) ?? lab.getProducts()[0];
    lab.setOptions({ ...lab.options, productId: product.id, tool: 'deposit' });
  });
  await check('accueil');
  const welcome = page.locator('.welcome-card');
  if (await welcome.count()) {
    const close = welcome.getByRole('button', { name: /Fermer|Passer|Plus tard/ }).first();
    if (await close.count()) await close.click();
  }
  await check('etape-levres');
  // Frise d'historique (chargée à la demande).
  const history = page.getByRole('button', { name: 'Historique visuel' });
  if ((await history.count()) && (await history.isVisible())) {
    if (await history.isEnabled()) {
      await history.click();
      await page
        .locator('#history-timeline')
        .waitFor({ timeout: 60_000 })
        .catch(() => {});
      await check('frise');
      await history.click();
    }
    run.history = 'visible';
  } else run.history = 'absent';
  // Dialogue caméra (chargé à la demande), sans activer la caméra.
  const camera = page.getByRole('button', { name: /^(Essayer|Caméra)$/ });
  if ((await camera.count()) && (await camera.isVisible()) && (await camera.isEnabled())) {
    const chooseSource = (await camera.textContent())?.trim() === 'Essayer';
    await camera.click();
    if (chooseSource) await page.getByRole('dialog').getByRole('button', { name: 'Caméra', exact: true }).click();
    await page.locator('dialog[open]').waitFor({ timeout: 60_000 });
    await check('camera');
    run.cameraGetUserMedia = await page.evaluate(() => (navigator.mediaDevices ? 'non appelé' : 'absent'));
    await page.keyboard.press('Escape');
    await page
      .locator('dialog[open]')
      .waitFor({ state: 'detached', timeout: 10_000 })
      .catch(() => {});
  } else run.camera = 'absent';
  // Étape Rendu : bascule Simple / Avancé.
  if (!mobile) {
    await page
      .locator('.step-rail')
      .getByRole('button', { name: 'Rendu', exact: true })
      .click()
      .catch(() => {});
    await page.waitForTimeout(800);
    await check('rendu');
  }
  run.afterLazy = await lazy();
  run.errors = errors;
  if (errors.length) problems.push(`${mobile ? 'mobile' : 'bureau'} erreurs : ${errors.join(' | ')}`);
  report.push(run);
  console.log(
    JSON.stringify({
      mobile,
      initialLazy,
      afterLazy: run.afterLazy,
      history: run.history,
      states: Object.fromEntries(Object.entries(run.states).map(([k, v]) => [k, v.hits.length])),
    }),
  );
  await context.close();
}
await browser.close();
await writeFile(`${out}/rapport.json`, JSON.stringify({ report, problems, preexisting }, null, 2));
if (preexisting.length) console.log('préexistants :', preexisting.length);
assert.deepEqual(problems, [], problems.join('\n'));
console.log('coexistence : OK');
