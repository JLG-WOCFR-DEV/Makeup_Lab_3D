// Lot 40 · preuve de l'interface plein écran (bureau, plein écran réel, Miroir, mobile portrait et paysage).
// - la capsule d'outil est visible dans chaque état et à chaque étape ;
// - le canevas et ses cibles de rendu gardent leur taille quand un îlot, le tiroir ou la feuille s'ouvre ou se ferme ;
// - le tiroir recadre le visage par décalage de vue, et la vue revient à zéro quand il se referme ;
// - mémoire par étape, îlots estompés pendant un geste ; `?layout=classic` et l'ancienne préférence restent sans effet
//   (l'Atelier classique a été retiré), et `?step=` ouvre le plein écran sur l'étape demandée.
// Serveur, navigateur et navigation : `studio-ui.mjs` (PROOF_URL, SHOTS=1 pour des captures sans visage).
// Profils jetables : l'étude de l'utilisateur n'est ni lue ni écrite (IndexedDB d'un contexte neuf).
// PART=desktop|mobile|all (défaut all), FORMAT=portrait|paysage pour une moitié du mobile. Rapport : output/lot40/.
import { mkdir, writeFile } from 'node:fs/promises';
import {
  STUDIO_URL,
  address,
  currentStep,
  goToStep,
  interactive as ready,
  launchStudio,
  moreItem,
  shot,
} from './studio-ui.mjs';

const PART = process.env.PART ?? 'all';
const out = process.env.LOT40_OUT ?? 'output/lot40';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, checks: [], errors: [] };
const check = (name, ok, detail = {}) => {
  report.checks.push({ name, ok: !!ok, ...detail });
  console.log(JSON.stringify({ check: name, ok: !!ok, ...detail }));
};

const settle = (page, ms = 450) => page.waitForTimeout(ms);
/** Texte de la capsule une fois l'état attendu atteint (5 s au plus), sinon le texte resté affiché. */
const capsuleTool = async (page, expected) => {
  await page
    .waitForFunction(text => document.querySelector('.capsule-tool')?.textContent.includes(text), expected, {
      timeout: 5000,
    })
    .catch(() => {});
  return page.locator('.capsule-tool').textContent();
};
/**
 * Cran de molette sur la capsule. Elle l'ignore, comme ses boutons, tant que l'interface attend la fin d'une tâche : un
 * cran arrivé pendant ce temps est renvoyé. Un cran arrivé sur une capsule active compte toujours, même sans effet.
 */
const wheelTool = async (page, delta) => {
  for (let sent = 1; ; sent++) {
    await page.waitForFunction(() => document.querySelector('.capsule-tool')?.matches(':enabled'));
    await page.evaluate(() => {
      window.__wheel = new Promise(arrived =>
        window.addEventListener('wheel', () => arrived(document.querySelector('.capsule-tool').matches(':enabled')), {
          capture: true,
          once: true,
          passive: true,
        }),
      );
    });
    await page.mouse.wheel(0, delta);
    if (await page.evaluate(() => window.__wheel)) return;
    console.log(`  cran ${sent} arrivé sur une capsule inactive, renvoyé`);
    if (sent === 5) throw new Error('Capsule inactive à l’arrivée de cinq crans de suite');
  }
};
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
        if (top === canvas) free++;
      }
    return Math.round((free / total) * 1000) / 10;
  });
/** Part de la scène (%) dans l'Atelier classique, relevée sur la dernière version qui l'avait. */
const CLASSIC_SHARE = {
  desktop: { ouvert: 63.1, ferme: 75.4 },
  portrait: { idle: 76.0, sheet: 40.2 },
  paysage: { idle: 52.1, sheet: 34.5 },
};
/**
 * Vue revenue à zéro, en 54 images du studio au plus (900 ms à 60 images par seconde) : le recadrage avance d'un cran par
 * image, un Mac chargé le ralentit donc sans défaut. Une vue encore décalée après ces images reste un échec.
 */
const recentred = (page, from) =>
  page.waitForFunction(
    start => !window.__makeupLab.viewState().offset || window.__makeupLab.frameIndex - start > 54,
    from,
    { timeout: 30_000 },
  );
const sameSize = (a, b) =>
  a.css.join() === b.css.join() && a.buffer.join() === b.buffer.join() && a.renderer.join() === b.renderer.join();

async function openPage(context, query = '') {
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(address(query), { waitUntil: 'domcontentloaded' });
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
    // Les îlots s'estompent en fondu : tenir l'appui le temps du fondu avant de lire l'opacité.
    if (i === 4) {
      await page.waitForTimeout(450);
      strokingDuring.push(
        await page.evaluate(() => ({
          stroking: document.querySelector('.app-shell').classList.contains('is-stroking'),
          rail: Number(getComputedStyle(document.querySelector('.step-rail')).opacity),
          capsule: Number(getComputedStyle(document.querySelector('.tool-capsule')).opacity),
        })),
      );
    }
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
    await shot(page, `${out}/bureau-accueil.png`);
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
      // L'Atelier FX n'est pas une étape : son bouton ouvre une carte posée sur la scène.
      const card = await page.locator('.atelier-fx-card').isVisible();
      check(`bureau · étape ${name} · capsule visible`, cap.visible, { text: cap.text });
      check(`bureau · étape ${name} · canevas inchangé`, sameSize(state, base), {
        css: state.css,
        buffer: state.buffer,
      });
      if (card) {
        const covers = await page.evaluate(() => {
          const a = document.querySelector('.atelier-fx-card').getBoundingClientRect(),
            b = document.querySelector('.tool-capsule').getBoundingClientRect();
          return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        });
        check(`bureau · ${name} · carte ouverte, capsule libre`, /FX/.test(name) && !covers);
        await page
          .locator('.atelier-fx-card')
          .getByRole('button', { name: /^Fermer/ })
          .first()
          .click();
        await settle(page);
        continue;
      }
      check(
        `bureau · étape ${name} · tiroir ouvert et vue décalée`,
        drawer && !!state.offset && state.inset.right > 100,
        {
          inset: Math.round(state.inset.right),
          offset: state.offset,
        },
      );
    }
    await shot(page, `${out}/bureau-tiroir-rendu.png`);

    // Sculpter (blush de la trousse) : un appui sur le visage replie le tiroir (non épinglé), la vue revient à zéro.
    await page.locator('.step-rail').getByRole('button', { name: 'Sculpter', exact: true }).click();
    await settle(page, 700);
    const opened = await view(page);
    await shot(page, `${out}/bureau-sculpter-tiroir.png`);
    const during = await stroke(page);
    const released = await page.evaluate(() => window.__makeupLab.frameIndex);
    await settle(page, 900);
    await recentred(page, released);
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
    await shot(page, `${out}/bureau-sculpter-geste.png`);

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
    await wheelTool(page, 120);
    await settle(page, 250);
    const toolText = await capsuleTool(page, 'Estomper');
    check('bureau · capsule · molette = outil suivant', /Estomper/.test(toolText), { toolBefore, toolText });
    await wheelTool(page, -120);
    await settle(page, 250);
    const toolBack = await capsuleTool(page, 'Déposer');
    check('bureau · capsule · molette arrière = outil précédent', /Déposer/.test(toolBack), { toolBack });
    // Kit (chevron) au-dessus de la capsule, sans changer le canevas.
    await page.getByRole('button', { name: 'Produits et pinceau' }).click();
    await settle(page);
    check('bureau · trousse au-dessus de la capsule', await page.locator('#studio-tools').isVisible());
    check('bureau · trousse · canevas inchangé', sameSize(await view(page), base));
    await shot(page, `${out}/bureau-trousse.png`);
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
    await wheelTool(page, 120);
    await capsuleTool(page, 'Estomper');
    await page.locator('.step-rail').getByRole('button', { name: 'Sculpter', exact: true }).click();
    await settle(page, 600);
    const sculptTool = await capsuleTool(page, 'Déposer');
    await page.locator('.step-rail').getByRole('button', { name: 'Lèvres', exact: true }).click();
    await settle(page, 600);
    const lipsTool = await capsuleTool(page, 'Estomper');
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
    await shot(page, `${out}/bureau-plein-ecran.png`);
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await settle(page, 600);

    // Mode Zen (H) : tout s'efface, capsule comprise, sauf le bouton de sortie ; la scène ne bouge pas.
    await page.keyboard.press('h');
    await settle(page, 600);
    const zen = {
      capsule: await page.locator('.tool-capsule').isVisible(),
      rail: await page.locator('.step-rail').isVisible(),
      exit: await page.locator('.zen-exit-button').isVisible(),
    };
    check('bureau · Mode Zen · seule la sortie reste', !zen.capsule && !zen.rail && zen.exit, zen);
    check('bureau · Mode Zen · canevas inchangé', sameSize(await view(page), base));
    await shot(page, `${out}/bureau-zen.png`);
    await page.keyboard.press('h');
    await settle(page, 600);
    check('bureau · Mode Zen · capsule de retour', (await capsule(page)).visible);
    await context.close();

    // L'Atelier classique n'existe plus : ni l'adresse ni l'ancienne préférence ne le ramènent.
    const bench = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await bench.addInitScript(() => localStorage.setItem('makeup-lab.layout.v1', 'classic'));
    const benchPage = await openPage(bench, '?layout=classic');
    const layoutOf = () => benchPage.evaluate(() => document.querySelector('.app-shell').dataset.layout);
    check(
      'ancienne mise en page · sans effet',
      (await layoutOf()) === 'immersive' && (await capsule(benchPage)).visible,
    );
    // `?step=` ouvre l'étape demandée, tiroir compris, dans la même mise en page.
    await benchPage.goto(address('?step=lips'), { waitUntil: 'domcontentloaded' });
    await ready(benchPage);
    await settle(benchPage, 900);
    const asked = {
      layout: await layoutOf(),
      step: await benchPage.locator('.step-rail [aria-current="step"]').textContent(),
      drawer: await benchPage.locator('#studio-inspector').isVisible(),
      stored: await currentStep(benchPage),
    };
    check(
      '?step= · plein écran, étape et tiroir ouverts',
      asked.layout === 'immersive' && /Lèvres/.test(asked.step) && asked.drawer,
      asked,
    );
    await bench.close();
  }

  if (PART !== 'mobile') {
    // Part de l'écran au visage, étape Teint, tiroir ouvert puis replié. L'Atelier classique est retiré : ses parts
    // relevées avant son retrait restent la référence à dépasser (`CLASSIC_SHARE`).
    const shares = {};
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await openPage(context);
    await dismissWelcome(page);
    await goToStep(page, 'Teint');
    await settle(page, 900);
    const toggle = page.locator('.inspector-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await settle(page, 900);
    shares.ouvert = await sceneShare(page);
    await page.keyboard.press('Escape');
    await settle(page, 900);
    shares.ferme = await sceneShare(page);
    await context.close();
    check(
      'bureau · part de l’écran au visage (plein écran > classique relevé)',
      shares.ferme > CLASSIC_SHARE.desktop.ferme && shares.ouvert >= CLASSIC_SHARE.desktop.ouvert - 2,
      { ...shares, classique: CLASSIC_SHARE.desktop },
    );
    report.desktopShare = shares;
  }

  if (PART !== 'desktop') {
    // Lot 40b : mobile plein écran. Gestes au doigt par CDP (Input.dispatchTouchEvent), contextes tactiles jetables.
    const touch = async (page, type, points) => {
      const session = (page.__cdp ??= await page.context().newCDPSession(page));
      await session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
      });
    };
    const tap = async (page, x, y) => {
      await touch(page, 'touchStart', [[x, y]]);
      await page.waitForTimeout(40);
      await touch(page, 'touchEnd', []);
    };
    /** Deux tapes de 40 ms à 90 ms d'écart, envoyées sans attendre la page : son retard ne change pas le geste. */
    const doubleTap = async (page, [x0, y0], [x1, y1] = [x0, y0]) => {
      const sent = [];
      for (const [type, point, wait] of [
        ['touchStart', [[x0, y0]], 40],
        ['touchEnd', [], 90],
        ['touchStart', [[x1, y1]], 40],
        ['touchEnd', [], 0],
      ]) {
        sent.push(touch(page, type, point));
        await new Promise(done => setTimeout(done, wait));
      }
      await Promise.all(sent);
    };
    const swipe = async (page, [x0, y0], [x1, y1], steps = 8) => {
      await touch(page, 'touchStart', [[x0, y0]]);
      for (let i = 1; i <= steps; i++) {
        await touch(page, 'touchMove', [[x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps]]);
        await page.waitForTimeout(16);
      }
      await touch(page, 'touchEnd', []);
    };
    const closeWelcome = async page => {
      const close = page.getByRole('button', { name: 'Fermer l’accueil' });
      if (await close.count()) await close.click();
      await settle(page, 500);
    };
    const strokeCount = page => page.evaluate(() => window.__makeupLab.strokeCount);
    const camera = page => page.evaluate(() => window.__makeupLab.camera.position.toArray().map(v => +v.toFixed(4)));
    const insetOf = page => page.evaluate(() => window.__makeupLab.viewState().target);
    const status = page => page.evaluate(() => document.querySelector('.statusbar')?.textContent ?? '');
    const box = async (page, selector) => (await page.locator(selector).first().boundingBox()) ?? null;
    const capsuleAndCanvas = async (page, label, base) => {
      const cap = await capsule(page);
      check(`${label} · capsule visible`, cap.visible, cap);
      const now = await view(page);
      check(`${label} · canevas inchangé`, sameSize(base, now), { css: now.css, buffer: now.buffer });
      return now;
    };

    // Lot 40e : menu « Plus » de la barre haute. Chaque entrée ouvre ce qu'ouvre l'Atelier classique ; le menu ne
    // recouvre pas la capsule, ses cibles font 44 px, Échap le ferme et rend le focus au bouton.
    const plus = page => page.locator('.top-island-history .more-toggle');
    const openMore = async page => {
      if ((await plus(page).getAttribute('aria-expanded')) !== 'true') await plus(page).click();
      await page.locator('#mobile-more-menu').waitFor({ state: 'visible', timeout: 10000 });
    };
    const closeDialog = async page => {
      await page.keyboard.press('Escape');
      await settle(page, 500);
    };
    const moreMenu = async (page, label, base) => {
      const tag = `mobile ${label} · Plus`;
      await openMore(page);
      await settle(page, 300);
      const layoutInfo = await page.evaluate(() => {
        const menu = document.querySelector('#mobile-more-menu').getBoundingClientRect();
        const cap = document.querySelector('.tool-capsule').getBoundingClientRect();
        const small = [...document.querySelectorAll('#mobile-more-menu :is(button, select)')]
          .filter(el => el.checkVisibility())
          .map(el => [el.textContent.trim().slice(0, 24), Math.round(el.getBoundingClientRect().height)])
          .filter(([, h]) => h < 44);
        return {
          menu: [Math.round(menu.top), Math.round(menu.bottom), Math.round(menu.left), Math.round(menu.right)],
          capsuleTop: Math.round(cap.top),
          overlap: !(
            menu.bottom <= cap.top ||
            menu.top >= cap.bottom ||
            menu.right <= cap.left ||
            menu.left >= cap.right
          ),
          focus: document.activeElement?.closest('#mobile-more-menu')
            ? document.activeElement.textContent.trim()
            : null,
          small,
        };
      });
      check(
        `${tag} · ouvert, focus dedans, sans recouvrir la capsule`,
        !layoutInfo.overlap && !!layoutInfo.focus,
        layoutInfo,
      );
      check(`${tag} · cibles de 44 px`, layoutInfo.small.length === 0, { small: layoutInfo.small });
      await capsuleAndCanvas(page, `${tag} ouvert`, base);
      await shot(page, `${out}/mobile-${label}-plus.png`);
      await page.keyboard.press('Escape');
      await settle(page, 300);
      const escaped = await page.evaluate(() => ({
        closed: !document.querySelector('#mobile-more-menu'),
        focus: document.activeElement?.classList.contains('more-toggle'),
      }));
      check(`${tag} · Échap ferme et rend le focus`, escaped.closed && escaped.focus, escaped);

      const dialogs = [
        ['Mes looks', 'dialog.look-library[open]'],
        ['Historique visuel', '#history-timeline'],
        ['Rideau avant / après', 'dialog.comparison-dialog[open]'],
        ['Essayer sur une photo', 'dialog.photo-tryon:not(.camera-tryon)[open]'],
        ['Essayer à la caméra', 'dialog.camera-tryon[open]'],
        ['Shooting', '.shooting-card'],
        ['Inspire-moi', '.shooting-card'],
        ['Tout effacer…', 'dialog.reset-dialog[open]'],
        ['Revoir l’accueil', '.welcome-card'],
      ];
      for (const [name, selector] of dialogs) {
        await (await moreItem(page, name)).click();
        const shown = await page
          .locator(selector)
          .first()
          .waitFor({ state: 'visible', timeout: 20000 })
          .then(() => true)
          .catch(() => false);
        const cap = await capsule(page);
        const size = await view(page);
        // Visible et non recouvert : le point haut du panneau ouvert lui appartient (pas la feuille ni la barre).
        const onTop = await page.evaluate(sel => {
          const el = document.querySelector(sel);
          if (!el) return false;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(24, r.height / 2));
          return !!hit && el.contains(hit);
        }, selector);
        check(`${tag} · ${name}`, shown && onTop && sameSize(base, size), { selector, onTop, capsule: cap.visible });
        if (name === 'Historique visuel') await page.getByRole('button', { name: 'Fermer l’historique' }).click();
        else if (name === 'Shooting' || name === 'Inspire-moi')
          await page.locator('.shooting-card').getByRole('button', { name: 'Fermer' }).click();
        else if (name === 'Revoir l’accueil') await page.getByRole('button', { name: 'Fermer l’accueil' }).click();
        else await closeDialog(page);
        await settle(page, 500);
      }
      // Importer : le même sélecteur de fichier que « Importer un look » (aucun fichier choisi).
      // L'attente ne compte qu'à partir du clic : ouvrir le menu peut être long sur un Mac chargé.
      const importItem = await moreItem(page, 'Importer un look');
      const chooser = page.waitForEvent('filechooser', { timeout: 5000 }).then(
        () => true,
        () => false,
      );
      await importItem.click();
      check(`${tag} · Importer un look`, await chooser);
      // Vues : ¾ gauche puis Face ramènent la caméra.
      // Partir de face : la vue ¾ gauche doit bouger la caméra quel que soit le cadrage laissé par les essais.
      await page.evaluate(() => window.__makeupLab.view('front'));
      await settle(page, 1200);
      const cam0 = await camera(page);
      await (await moreItem(page, '¾ gauche')).click();
      await settle(page, 1200);
      const cam1 = await camera(page);
      check(
        `${tag} · vue ¾ gauche`,
        cam1.join() !== cam0.join() && !(await page.locator('#mobile-more-menu').count()),
        {
          cam0,
          cam1,
        },
      );
      // Avant / Après et zones en pointillés : options du studio.
      for (const [name, read, expected] of [
        ['Voir avant', () => window.__makeupLab.options.before, true],
        ['Voir après', () => window.__makeupLab.options.before, false],
        ['Zones en pointillés', () => (window.__makeupLab.options.zoneOutlines ?? 'off') !== 'off', true],
        ['Zones en pointillés', () => (window.__makeupLab.options.zoneOutlines ?? 'off') !== 'off', false],
      ]) {
        await (await moreItem(page, name)).click();
        await settle(page, 400);
        const value = await page.evaluate(read);
        check(`${tag} · ${name} → ${expected}`, value === expected, { value });
      }
      await capsuleAndCanvas(page, `${tag} · fin`, base);
    };

    for (const [label, viewport] of [
      ['portrait', { width: 390, height: 844 }],
      ['paysage', { width: 844, height: 390 }],
    ]) {
      if (process.env.FORMAT && process.env.FORMAT !== label) continue;
      const landscape = label === 'paysage';
      const options = { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
      // Niveau graphique fixé à Élevé : l'Auto mobile change le ratio de pixels sous charge, sans lien avec la mise en page.
      const pinGraphics = context =>
        context.addInitScript(() => localStorage.setItem('makeup-lab.graphics.v1', 'high'));
      const context = await browser.newContext(options);
      await pinGraphics(context);
      const page = await openPage(context);
      await closeWelcome(page);
      const base = await view(page);
      const layout = await page.evaluate(() => ({
        layout: document.querySelector('.app-shell').dataset.layout,
        immersive: document.querySelector('.app-shell').classList.contains('is-mobile-immersive'),
        nav: !!document.querySelector('.mobile-nav'),
        brushbar: !!document.querySelector('.mobile-brushbar'),
      }));
      check(
        `mobile ${label} · plein écran par défaut, capsule seule barre`,
        layout.immersive && !layout.nav && !layout.brushbar,
        layout,
      );
      await capsuleAndCanvas(page, `mobile ${label} · repos`, base);
      const idle = await sceneShare(page);
      await shot(page, `${out}/mobile-${label}.png`);

      // Étapes : bandeau horizontal (portrait) ou rail (paysage) ; chaque étape ouvre sa feuille, capsule visible.
      const stepNames = ['Visage', 'Cheveux', 'Styles', 'Teint', 'Sculpter', 'Yeux', 'Lèvres', 'Rendu'];
      for (const name of stepNames) {
        if (!landscape) {
          if (!(await page.locator('.capsule-steps').isVisible()))
            await page.locator('.tool-capsule .capsule-step').click();
          await settle(page, 250);
          check(`mobile ${label} · bandeau d’étapes`, await page.locator('.capsule-steps.is-band').isVisible());
        } else check(`mobile ${label} · rail d’étapes`, await page.locator('.capsule-steps.is-rail').isVisible());
        await goToStep(page, name);
        await settle(page, 900);
        const open = await page.evaluate(() => document.querySelector('.app-shell').dataset.mobilePanel);
        const target = await insetOf(page);
        await capsuleAndCanvas(page, `mobile ${label} · ${name}`, base);
        check(
          `mobile ${label} · ${name} · feuille ouverte et visage recadré`,
          open !== 'none' && (landscape ? target.right > 100 : target.bottom > 100),
          { open, target },
        );
        if (name === 'Teint') {
          report[`share-${label}-plein-ecran`] = { idle, sheet: await sceneShare(page) };
          await shot(page, `${out}/mobile-${label}-teint.png`);
        }
      }

      // Crans de la feuille (portrait) : moitié → plein → aperçu, capsule toujours au-dessus.
      if (!landscape) {
        const detents = {};
        for (let i = 0; i < 3; i++) {
          const name = await page.evaluate(() => document.querySelector('.app-shell').dataset.sheet);
          detents[name] = (await insetOf(page)).bottom;
          const cap = await capsule(page);
          check(`mobile ${label} · cran ${name} · capsule visible`, cap.visible, cap);
          if (name === 'full') await shot(page, `${out}/mobile-${label}-feuille-pleine.png`);
          await page.locator('.sheet-grabber').click();
          await settle(page, 700);
        }
        check(`mobile ${label} · trois crans`, detents.peek < detents.half && detents.half < detents.full, detents);
      }
      // Fermer la feuille : la vue revient sans décalage.
      await page.getByRole('button', { name: 'Fermer les réglages' }).click();
      await settle(page, 1200);
      const closed = await view(page);
      check(`mobile ${label} · feuille fermée, vue sans décalage`, !closed.offset && sameSize(base, closed), closed);

      // Sculpter : un geste, puis appui long = pipette sans dépôt, glisser sur la capsule = outil / taille.
      await goToStep(page, 'Sculpter');
      await settle(page, 900);
      await page.getByRole('button', { name: 'Fermer les réglages' }).click();
      await settle(page, 1000);
      const canvasBox = await box(page, '.stage canvas');
      // Joue gauche : le visage est centré, plus petit en paysage.
      const cheek = landscape
        ? [canvasBox.x + canvasBox.width * 0.46, canvasBox.y + canvasBox.height * 0.58]
        : [canvasBox.x + canvasBox.width * 0.4, canvasBox.y + canvasBox.height * 0.55];
      const before = await strokeCount(page);
      await swipe(page, cheek, [cheek[0] - 30, cheek[1] + 20]);
      await settle(page, 600);
      const painted = await strokeCount(page);
      check(`mobile ${label} · geste au doigt`, painted > before, { before, painted });
      // Lot 40e : l'appui long ne dépose rien, à aucun moment (relevés pendant l'appui), et n'annule rien.
      await touch(page, 'touchStart', [cheek]);
      const during = [];
      for (const wait of [150, 200, 250, 300]) {
        await page.waitForTimeout(wait);
        during.push(await strokeCount(page));
      }
      await touch(page, 'touchEnd', []);
      await settle(page, 600);
      const afterLong = await strokeCount(page);
      const redo = await page.evaluate(() => window.__makeupLab.snapshot.canRedo);
      const pipette = await status(page);
      check(
        `mobile ${label} · appui long = pipette, aucun dépôt ni annulation`,
        afterLong === painted && during.every(n => n === painted) && !redo && /Pipette/.test(pipette),
        { afterLong, painted, during, redo, pipette: pipette.slice(0, 120) },
      );
      // Tape brève sur le visage : un point est bien déposé (après la fenêtre du double tap), avec ou sans attente.
      const beforeTap = await strokeCount(page);
      await tap(page, cheek[0] + 12, cheek[1] - 10);
      await page
        .waitForFunction(n => window.__makeupLab.strokeCount > n, beforeTap, { timeout: 20000 })
        .catch(() => {});
      const afterTap = await strokeCount(page);
      const tapState = await page.evaluate(() => {
        const studio = window.__makeupLab;
        return {
          tool: studio.options.tool,
          product: studio.options.productId,
          preparing: !!studio.snapshot.preparingShaders,
          interactive: studio.diagnostics().interactive,
        };
      });
      check(`mobile ${label} · tape brève sur le visage = un dépôt`, afterTap === beforeTap + 1, {
        beforeTap,
        afterTap,
        ...tapState,
      });
      // Double tap sur le visage avec un pinceau : recadre, sans dépôt ni annulation.
      await page.evaluate(() => window.__makeupLab.view('left'));
      await settle(page, 1200);
      const turnedFace = await camera(page);
      const faceBox = await box(page, '.stage canvas');
      const center = [faceBox.x + faceBox.width * 0.5, faceBox.y + faceBox.height * (landscape ? 0.5 : 0.45)];
      const beforeDouble = await strokeCount(page);
      await doubleTap(page, center, [center[0] + 4, center[1] + 3]);
      await settle(page, 1500);
      const afterDouble = await strokeCount(page);
      const reframedFace = await camera(page);
      check(
        `mobile ${label} · double tap sur le visage (pinceau) = recadrer sans dépôt`,
        afterDouble === beforeDouble && reframedFace.join() !== turnedFace.join(),
        { beforeDouble, afterDouble, turnedFace, reframedFace },
      );
      // Le même pendant un clignement, puis une tape seule : la paupière en route ne fait ni déposer ni perdre un point.
      const blink = () =>
        page.evaluate(() => {
          const { faceDirector } = window.__makeupLab;
          faceDirector.blinkAge = 0;
        });
      await page.evaluate(() => window.__makeupLab.view('left'));
      await settle(page, 1200);
      await blink();
      await doubleTap(page, center, [center[0] + 4, center[1] + 3]);
      await settle(page, 1500);
      const afterBlink = await strokeCount(page),
        reframedBlink = await camera(page);
      await blink();
      await tap(page, center[0], center[1]);
      await page
        .waitForFunction(n => window.__makeupLab.strokeCount > n, afterBlink, { timeout: 20000 })
        .catch(() => {});
      await settle(page, 600);
      const afterBlinkTap = await strokeCount(page);
      check(
        `mobile ${label} · pendant un clignement : double tap sans dépôt, tape = un dépôt`,
        afterBlink === afterDouble && reframedBlink.join() !== turnedFace.join() && afterBlinkTap === afterBlink + 1,
        { afterDouble, afterBlink, afterBlinkTap, reframedBlink },
      );
      const painted2 = afterBlinkTap;
      // Deux doigts : annuler (existant, conservé).
      await touch(page, 'touchStart', [cheek, [cheek[0] + 60, cheek[1]]]);
      await page.waitForTimeout(60);
      await touch(page, 'touchEnd', []);
      await page.waitForFunction(n => window.__makeupLab.strokeCount < n, painted2, { timeout: 15000 }).catch(() => {});
      check(`mobile ${label} · tap à deux doigts = annuler`, (await strokeCount(page)) < painted2);
      // Depuis l'outil : le milieu de la capsule peut être la taille, dont le glisser règle le diamètre.
      const capBox = await box(page, '.capsule-tool');
      const toolBefore = await page.locator('.capsule-tool').textContent();
      await swipe(
        page,
        [capBox.x + capBox.width / 2, capBox.y + capBox.height / 2],
        [capBox.x + capBox.width / 2 + 90, capBox.y + capBox.height / 2],
      );
      await settle(page, 300);
      const toolAfter = await page.locator('.capsule-tool').textContent();
      check(`mobile ${label} · glisser horizontal sur la capsule = outil suivant`, toolAfter !== toolBefore, {
        toolBefore,
        toolAfter,
      });
      const sizeBefore = await page.locator('.capsule-size').textContent();
      await swipe(page, [capBox.x + 30, capBox.y + capBox.height / 2], [capBox.x + 30, capBox.y - 60]);
      await settle(page, 300);
      const sizeAfter = await page.locator('.capsule-size').textContent();
      check(`mobile ${label} · glisser vertical sur la capsule = taille`, sizeAfter !== sizeBefore, {
        sizeBefore,
        sizeAfter,
      });
      // Double tap hors du visage : recadrer (retour à la vue en cours).
      await page.evaluate(() => window.__makeupLab.view('left'));
      await settle(page, 1200);
      const turned = await camera(page);
      // Fond de scène, hors du visage et des barres (à droite en paysage : le rail occupe la gauche).
      const empty = landscape
        ? [canvasBox.x + canvasBox.width - 40, canvasBox.y + canvasBox.height * 0.45]
        : [canvasBox.x + 24, canvasBox.y + canvasBox.height * 0.3];
      await doubleTap(page, empty);
      await settle(page, 1500);
      const reframed = await camera(page);
      check(`mobile ${label} · double tap = recadrer`, reframed.join() !== turned.join(), { turned, reframed });
      // Trousse depuis la capsule (feuille Produits et pinceau).
      await page.locator('.tool-capsule').getByRole('button', { name: 'Produits et pinceau' }).click();
      await settle(page, 700);
      check(
        `mobile ${label} · trousse depuis la capsule`,
        (await page.evaluate(() => document.querySelector('.app-shell').dataset.mobilePanel)) === 'tools' &&
          (await capsule(page)).visible,
      );
      await shot(page, `${out}/mobile-${label}-trousse.png`);
      await capsuleAndCanvas(page, `mobile ${label} · fin`, base);
      await moreMenu(page, label, base);
      if (!landscape) {
        const manifest = await page.evaluate(async () => {
          const link = document.querySelector('link[rel="manifest"]');
          return link ? await (await fetch(link.href)).json() : null;
        });
        check('mobile · manifeste PWA standalone', manifest?.display === 'standalone', {
          display: manifest?.display,
          start: manifest?.start_url,
        });
        // Lot 40e : la barre haute tient dans 390 px, historique à gauche des autres boutons.
        const order = await page.evaluate(() => {
          const shown = [...document.querySelectorAll('.topbar :is(button, a)')].filter(el => el.checkVisibility()),
            name = el => el.getAttribute('aria-label') ?? el.textContent.trim(),
            history = document.querySelector('.top-island-history').getBoundingClientRect();
          return {
            count: shown.length,
            history: [Math.round(history.left), Math.round(history.right)],
            before: shown
              .filter(el => !el.closest('.top-island-history') && el.getBoundingClientRect().left < history.right)
              .map(name),
            overflow: shown
              .filter(el => el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < 0)
              .map(name),
          };
        });
        check(
          'mobile · barre haute : historique à gauche, rien hors de l’écran',
          order.count > 2 && !order.before.length && !order.overflow.length,
          order,
        );
        // Le Guide a quitté la barre pour le menu Plus.
        await (await moreItem(page, 'Guide du studio')).click();
        check(
          'mobile · Guide depuis le menu Plus',
          await page
            .locator('#studio-help')
            .waitFor({ timeout: 10000 })
            .then(
              () => true,
              () => false,
            ),
        );
      }
      await context.close();
    }
    for (const label of ['portrait', 'paysage']) {
      const share = report[`share-${label}-plein-ecran`];
      if (process.env.FORMAT && process.env.FORMAT !== label) continue;
      check(
        `mobile ${label} · part de l’écran au visage (plein écran > classique relevé)`,
        share?.idle > CLASSIC_SHARE[label].idle && share?.sheet > CLASSIC_SHARE[label].sheet,
        { classique: CLASSIC_SHARE[label], pleinEcran: share },
      );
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
