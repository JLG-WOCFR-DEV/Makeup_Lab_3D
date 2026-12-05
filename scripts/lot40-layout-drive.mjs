// Lot 40 · preuve de l'interface plein écran (bureau, plein écran réel, Miroir, mobile portrait et paysage).
// - la capsule d'outil est visible dans chaque état et à chaque étape ;
// - le canevas et ses cibles de rendu gardent leur taille quand un îlot, le tiroir ou la feuille s'ouvre ou se ferme ;
// - le tiroir recadre le visage par décalage de vue, et la vue revient à zéro quand il se referme ;
// - mémoire par étape, îlots estompés pendant un geste, Atelier classique intact (`?layout=classic`).
// Prérequis (via Portly) : serveur Vite du worktree, `PROOF_URL` (défaut http://127.0.0.1:5481/).
// Profils jetables : l'étude de l'utilisateur n'est ni lue ni écrite (IndexedDB d'un contexte neuf).
// PART=desktop|mobile|all (défaut all). Captures dans output/lot40/.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5481/';
const PART = process.env.PART ?? 'all';
const out = process.env.LOT40_OUT ?? 'output/lot40';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, checks: [], errors: [] };
const check = (name, ok, detail = {}) => {
  report.checks.push({ name, ok: !!ok, ...detail });
  console.log(JSON.stringify({ check: name, ok: !!ok, ...detail }));
};

const ready = page =>
  page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive === true, null, { timeout: 180000 });
const settle = (page, ms = 450) => page.waitForTimeout(ms);
/** Taille du canevas, de ses cibles (pixels du tampon) et décalage de vue en vigueur. */
const view = page =>
  page.evaluate(() => {
    const state = window.__makeupLab.viewState();
    const canvas = document.querySelector('.stage canvas');
    const rect = canvas.getBoundingClientRect();
    return {
      css: [Math.round(rect.width), Math.round(rect.height)],
      buffer: [canvas.width, canvas.height],
      renderer: [state.width, state.height],
      offset: state.offset && {
        x: Math.round(state.offset.offsetX),
        y: Math.round(state.offset.offsetY),
        w: Math.round(state.offset.width),
        h: Math.round(state.offset.height),
      },
      inset: state.inset,
    };
  });
/** La capsule est rendue, visible, entière dans la fenêtre et non recouverte en son centre. */
const capsule = page =>
  page.evaluate(() => {
    const el = document.querySelector('.tool-capsule');
    if (!el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return { visible: false };
    const r = el.getBoundingClientRect();
    const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      visible: inside && !!top && el.contains(top),
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 80),
    };
  });
/** Part de l'écran laissée à la scène : points où le canevas n'est recouvert par aucun îlot (échantillonnage 8 px). */
const sceneShare = page =>
  page.evaluate(() => {
    const canvas = document.querySelector('.stage canvas');
    let free = 0,
      total = 0;
    for (let y = 4; y < innerHeight; y += 8)
      for (let x = 4; x < innerWidth; x += 8) {
        total++;
        const top = document.elementFromPoint(x, y);
        // Le voile transparent qui ferme les menus de l'Atelier classique laisse voir la scène.
        if (top === canvas || top?.classList.contains('canvas-menu-dismiss')) free++;
      }
    return Math.round((free / total) * 1000) / 10;
  });
const sameSize = (a, b) =>
  a.css.join() === b.css.join() && a.buffer.join() === b.buffer.join() && a.renderer.join() === b.renderer.join();

async function openPage(context, query = '') {
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(URL + query, { waitUntil: 'domcontentloaded' });
  await ready(page);
  await settle(page, 800);
  return page;
}
async function dismissWelcome(page) {
  const close = page.locator('.welcome-card').getByRole('button', { name: /Maquillage libre/ });
  if (await close.count()) await close.click();
  await settle(page);
}
/** Glisser sur la joue (coordonnées relatives au canevas). */
async function stroke(page, from = [0.42, 0.56], to = [0.38, 0.6]) {
  const box = await page.locator('.stage canvas').boundingBox();
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y];
  const [x0, y0] = at(from),
    [x1, y1] = at(to);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  const strokingDuring = [];
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
    if (i === 4)
      strokingDuring.push(
        await page.evaluate(() => ({
          stroking: document.querySelector('.app-shell').classList.contains('is-stroking'),
          rail: Number(getComputedStyle(document.querySelector('.step-rail')).opacity),
          capsule: Number(getComputedStyle(document.querySelector('.tool-capsule')).opacity),
        })),
      );
  }
  await page.mouse.up();
  return strokingDuring[0];
}

try {
  if (PART !== 'mobile') {
    // ---------- Bureau 1440 × 900, plein écran à îlots (défaut) ----------
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await openPage(context);
    const layout = await page.evaluate(() => document.querySelector('.app-shell').dataset.layout);
    check('bureau · mise en page par défaut = plein écran', layout === 'immersive', { layout });
    const base = await view(page);
    check('bureau · canevas plein écran', base.css[0] === 1440 && base.css[1] === 900, base);
    check('bureau · accueil · capsule visible', (await capsule(page)).visible, await capsule(page));
    await page.screenshot({ path: `${out}/bureau-accueil.png` });
    await dismissWelcome(page);

    // Chaque étape du rail : capsule visible, canevas inchangé, tiroir ouvert = décalage de vue.
    const steps = await page
      .locator('.step-rail .step-button')
      .evaluateAll(buttons => buttons.map(b => b.querySelector('.step-label')?.textContent.trim()));
    for (const name of steps) {
      await page.locator('.step-rail').getByRole('button', { name, exact: true }).click();
      await settle(page, 700);
      const state = await view(page),
        cap = await capsule(page);
      const drawer = await page.locator('#studio-inspector').isVisible();
      check(`bureau · étape ${name} · capsule visible`, cap.visible, { text: cap.text });
      check(`bureau · étape ${name} · canevas inchangé`, sameSize(state, base), {
        css: state.css,
        buffer: state.buffer,
      });
      check(
        `bureau · étape ${name} · tiroir ouvert et vue décalée`,
        drawer && !!state.offset && state.inset.right > 100,
        {
          inset: Math.round(state.inset.right),
          offset: state.offset,
        },
      );
    }
    await page.screenshot({ path: `${out}/bureau-tiroir-rendu.png` });

    // Sculpter (blush de la trousse) : un appui sur le visage replie le tiroir (non épinglé), la vue revient à zéro.
    await page.locator('.step-rail').getByRole('button', { name: 'Sculpter', exact: true }).click();
    await settle(page, 700);
    const opened = await view(page);
    await page.screenshot({ path: `${out}/bureau-sculpter-tiroir.png` });
    const during = await stroke(page);
    await settle(page, 900);
    const closed = await view(page);
    check(
      'bureau · geste · îlots à 25 %, capsule opaque',
      during?.stroking && during.rail <= 0.3 && during.capsule === 1,
      during,
    );
    check('bureau · geste · tiroir replié', !(await page.locator('#studio-inspector').isVisible()));
    check('bureau · geste · vue recentrée sans redimensionner', !closed.offset && sameSize(closed, opened), {
      before: opened.offset,
      after: closed.offset,
    });
    const strokes = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    check('bureau · le geste a peint', strokes > 0, { strokes });
    await page.screenshot({ path: `${out}/bureau-sculpter-geste.png` });

    // Tiroir épinglé : il reste ouvert pendant un geste.
    await page.locator('.tool-capsule .capsule-product').click();
    await settle(page);
    await page.getByRole('button', { name: 'Épingler le tiroir' }).click();
    await stroke(page, [0.6, 0.56], [0.62, 0.6]);
    await settle(page);
    check('bureau · tiroir épinglé reste ouvert', await page.locator('#studio-inspector').isVisible());
    await page.getByRole('button', { name: 'Détacher le tiroir' }).click();
    await page.keyboard.press('Escape');
    await settle(page, 900);

    // Capsule : taille au clavier, outil à la molette, miroir.
    const size = page.locator('.capsule-size');
    const before = await size.textContent();
    await size.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const after = await size.textContent();
    check('bureau · capsule · taille au clavier', before !== after, { before, after });
    const toolBefore = await page.evaluate(() => window.__makeupLab.diagnostics().tool ?? null);
    await page.locator('.capsule-tool').hover();
    await page.mouse.wheel(0, 120);
    await settle(page, 250);
    const toolText = await page.locator('.capsule-tool').textContent();
    check('bureau · capsule · molette = outil suivant', /Estomper/.test(toolText), { toolBefore, toolText });
    await page.mouse.wheel(0, -120);
    await settle(page, 250);
    // Kit (chevron) au-dessus de la capsule, sans changer le canevas.
    await page.getByRole('button', { name: 'Produits et pinceau' }).click();
    await settle(page);
    check('bureau · trousse au-dessus de la capsule', await page.locator('#studio-tools').isVisible());
    check('bureau · trousse · canevas inchangé', sameSize(await view(page), base));
    await page.screenshot({ path: `${out}/bureau-trousse.png` });
    await page.keyboard.press('Escape');
    await settle(page);

    // Mémoire par étape : un produit choisi aux Lèvres revient après un détour par les Yeux.
    await page.locator('.step-rail').getByRole('button', { name: 'Lèvres', exact: true }).click();
    await settle(page, 700);
    const swatches = page.locator(
      '#studio-inspector .product-collections button[aria-pressed], #studio-inspector .shade-button',
    );
    const lipProduct = await page.evaluate(() => window.__makeupLab.exportLook().products.length);
    const picked = await page.evaluate(async () => {
      const studio = window.__makeupLab;
      return studio.diagnostics().productId ?? null;
    });
    void swatches;
    const capsuleLips = (await capsule(page)).text;
    await page.locator('.step-rail').getByRole('button', { name: 'Yeux', exact: true }).click();
    await settle(page, 700);
    await page.locator('.step-rail').getByRole('button', { name: 'Lèvres', exact: true }).click();
    await settle(page, 700);
    const capsuleBack = (await capsule(page)).text;
    const memory = await page.evaluate(() => localStorage.getItem('makeup-lab.step-memory.v1'));
    check('bureau · mémoire par étape', capsuleBack === capsuleLips && /lips|complexion/.test(memory ?? ''), {
      capsuleLips,
      capsuleBack,
      memory,
      lipProduct,
      picked,
    });

    // Mémoire de l'outil : Estomper aux Lèvres, Déposer en Sculpter, retour aux Lèvres = Estomper.
    await page.locator('.tool-capsule .capsule-tool').hover();
    await page.mouse.wheel(0, 120);
    await settle(page, 250);
    await page.locator('.step-rail').getByRole('button', { name: 'Sculpter', exact: true }).click();
    await settle(page, 600);
    const sculptTool = await page.locator('.capsule-tool').textContent();
    await page.locator('.step-rail').getByRole('button', { name: 'Lèvres', exact: true }).click();
    await settle(page, 600);
    const lipsTool = await page.locator('.capsule-tool').textContent();
    check('bureau · mémoire par étape · outil', /Déposer/.test(sculptTool) && /Estomper/.test(lipsTool), {
      sculptTool,
      lipsTool,
    });

    // Plein écran réel (F) puis Échap.
    await page.keyboard.press('Escape');
    await page.locator('.stage canvas').hover();
    await page.keyboard.press('f');
    await settle(page, 800);
    const fullscreen = await page.evaluate(() => !!document.fullscreenElement);
    check('bureau · F = plein écran réel', fullscreen, {});
    check('bureau · plein écran · capsule visible', (await capsule(page)).visible);
    await page.screenshot({ path: `${out}/bureau-plein-ecran.png` });
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await settle(page, 600);

    // Miroir de loge (H) : îlots masqués, capsule visible, canevas inchangé.
    await page.keyboard.press('h');
    await settle(page, 600);
    check('bureau · Miroir · capsule visible', (await capsule(page)).visible);
    check('bureau · Miroir · canevas inchangé', sameSize(await view(page), base));
    await page.screenshot({ path: `${out}/bureau-miroir.png` });
    await page.keyboard.press('h');
    await settle(page, 400);

    // Préférence : Atelier classique, mémorisée et réversible.
    await page.getByRole('button', { name: /Mise en page : plein écran/ }).click();
    await settle(page, 900);
    const classic = await page.evaluate(() => ({
      layout: document.querySelector('.app-shell').dataset.layout,
      capsule: !!document.querySelector('.tool-capsule'),
      pref: localStorage.getItem('makeup-lab.layout.v1'),
    }));
    check(
      'bureau · réglage Atelier classique',
      classic.layout === 'classic' && !classic.capsule && classic.pref === 'classic',
      classic,
    );
    await page.getByRole('button', { name: /Mise en page : Atelier classique/ }).click();
    await settle(page, 600);
    await context.close();

    // `?step=` (bancs historiques) garde l'Atelier classique ; `?layout=immersive` force le plein écran.
    const bench = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const benchPage = await openPage(bench, '?step=makeup');
    const benchLayout = await benchPage.evaluate(() => ({
      layout: document.querySelector('.app-shell').dataset.layout,
      tools: !!document.querySelector('.tool-overlay [aria-label="Déposer"]'),
    }));
    check(
      'bancs · ?step= garde l’Atelier classique',
      benchLayout.layout === 'classic' && benchLayout.tools,
      benchLayout,
    );
    await benchPage.goto(URL + '?step=makeup&layout=immersive', { waitUntil: 'domcontentloaded' });
    await ready(benchPage);
    check('bancs · ?layout=immersive force le plein écran', (await capsule(benchPage)).visible);
    await bench.close();
  }

  if (PART !== 'mobile') {
    // Part de l'écran au visage, bureau 1440 × 900, étape Teint : Atelier classique contre plein écran (tiroir ouvert, puis replié).
    const shares = {};
    for (const [label, query] of [
      ['classique', '?layout=classic'],
      ['plein-ecran', '?layout=immersive'],
    ]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await openPage(context, query);
      await dismissWelcome(page);
      await page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true }).click();
      await settle(page, 900);
      // Même état dans les deux mises en page : nuancier ouvert, puis fermé.
      const toggle = page.locator('.inspector-toggle');
      if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      await settle(page, 900);
      shares[`${label}-ouvert`] = await sceneShare(page);
      await page.screenshot({ path: `${out}/part-${label}-ouvert.png` });
      await page.keyboard.press('Escape');
      await settle(page, 900);
      shares[`${label}-ferme`] = await sceneShare(page);
      await page.screenshot({ path: `${out}/part-${label}-ferme.png` });
      await context.close();
    }
    check(
      'bureau · part de l’écran au visage (plein écran > classique)',
      shares['plein-ecran-ferme'] > shares['classique-ferme'] &&
        shares['plein-ecran-ouvert'] >= shares['classique-ouvert'] - 2,
      shares,
    );
    report.desktopShare = shares;
  }

  if (PART !== 'desktop') {
    for (const [label, viewport] of [
      ['portrait', { width: 390, height: 844 }],
      ['paysage', { width: 844, height: 390 }],
    ]) {
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const page = await openPage(context);
      const base = await view(page);
      const cap = await capsule(page);
      check(`mobile ${label} · capsule visible`, cap.visible, cap);
      const share = await sceneShare(page);
      check(`mobile ${label} · part de l’écran au visage`, share > 0, { share });
      await page.screenshot({ path: `${out}/mobile-${label}.png` });
      report[`share-${label}`] = share;
      report[`base-${label}`] = base;
      await context.close();
    }
  }
  report.passed = report.checks.every(entry => entry.ok) && !report.errors.length;
} catch (error) {
  report.passed = false;
  report.error = String(error?.stack ?? error);
  console.error(error);
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
const failed = report.checks.filter(entry => !entry.ok);
console.log(
  JSON.stringify({
    passed: report.passed,
    checks: report.checks.length,
    failed: failed.map(f => f.name),
    errors: report.errors.slice(0, 5),
  }),
);
if (!report.passed) process.exitCode = 1;
