// OP-24 · Reprendre en un geste (quick-resume-v1) : bascule X, « Mes pinceaux », recherche ⌘K, pastille de zone.
// Chrome sans fenêtre, nombres seulement, aucune image. PROOF_URL  PROFILE=desktop|mobile
import { address, currentStep, DESKTOP, goToStep, interactive, launchStudio, MOBILE, profiles } from './studio-ui.mjs';
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
const browser = await launchStudio();
for (const mobile of profiles()) {
  const label = mobile ? 'mobile' : 'bureau',
    page = await browser.newPage(mobile ? MOBILE : DESKTOP),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
  page.setDefaultTimeout(6000);
  await page.goto(address());
  await interactive(page);
  const swap = page.locator('.capsule-swap'),
    setup = () =>
      page.evaluate(() => {
        const o = window.__makeupLab.options;
        return JSON.stringify([o.productId, o.brush, o.radius, o.pressure, o.flow, o.brushLoad, o.brushAngle ?? 0]);
      }),
    reach = async wanted => {
      await page
        .waitForFunction(
          value => {
            const o = window.__makeupLab.options;
            return (
              JSON.stringify([o.productId, o.brush, o.radius, o.pressure, o.flow, o.brushLoad, o.brushAngle ?? 0]) ===
              value
            );
          },
          wanted,
          { timeout: 5000 },
        )
        .catch(() => {});
      return (await setup()) === wanted;
    },
    /** Étape prête à peindre avec un autre produit que `from`. */
    paintStep = async (name, from) => {
      await goToStep(page, name);
      await page
        .waitForFunction(
          id => window.__makeupLab.options.tool !== 'orbit' && window.__makeupLab.options.productId !== id,
          from,
        )
        .catch(async () => {
          throw Error(
            `${label} · étape ${name} sans produit : ${await setup()}, ${await page.evaluate(() => [window.__makeupLab.options.tool, window.__makeupLab.canMutate(), window.__makeupLab.getProducts().length].join())}`,
          );
        });
    },
    productId = () => page.evaluate(() => window.__makeupLab.options.productId),
    small = selector =>
      page.locator(selector).evaluateAll(list =>
        list
          .filter(node => node.checkVisibility())
          .map(node => node.getBoundingClientRect())
          .filter(r => r.width < 43.5 || r.height < 43.5)
          .map(r => `${r.width.toFixed(0)}×${r.height.toFixed(0)}`),
      );

  check(`${label} · rien à reprendre à l'ouverture`, (await swap.count()) === 0);
  await paintStep('Lèvres', '');
  const lips = await productId();
  await paintStep('Yeux', lips);
  // Deux crans de taille : la valeur exacte doit revenir.
  await page.keyboard.press(']');
  await page.keyboard.press(']');
  await page.waitForTimeout(300);
  const eyes = await setup(),
    eyesStep = await currentStep(page);
  await page.keyboard.press('x');
  await page.waitForFunction(id => window.__makeupLab.options.productId === id, lips);
  check(`${label} · X rend le produit et l'étape d'avant`, (await currentStep(page)) === 'lips');
  const back = await setup();
  await swap.click();
  check(`${label} · la capsule rend le réglage exact`, await reach(eyes), await setup());
  check(`${label} · et son étape`, (await currentStep(page)) === eyesStep);
  await swap.click();
  check(`${label} · aller-retour identique`, await reach(back));
  const capsule = await page.locator('.tool-capsule').boundingBox(),
    width = page.viewportSize().width;
  check(
    `${label} · capsule dans l'écran, cibles de 44 px`,
    capsule.x >= 0 && capsule.x + capsule.width <= width && !(await small('.tool-capsule button')).length,
    `${capsule.width.toFixed(0)} px, ${JSON.stringify(await small('.tool-capsule button'))}`,
  );

  // Recherche : tous les résultats portent bien les mots demandés.
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.locator('.command-palette input[type=search]'),
    results = page.locator('.command-palette .command-list button');
  await search.waitFor();
  for (const [query, meta] of [
    ['levres gloss', /Gloss/],
    ['poudre mat', /Mat.*Poudre/],
    ['froid', /Froid/],
  ]) {
    await search.fill(query);
    const found = await results.allTextContents();
    check(
      `${label} · chercher « ${query} »`,
      found.some(text => meta.test(text)),
      `${found.length} résultats`,
    );
  }
  check(`${label} · le catalogue répond`, (await results.filter({ hasText: /^Ajouter · / }).count()) > 0);
  const wide = await results.evaluateAll(list => list.filter(node => node.scrollWidth > node.clientWidth + 1).length);
  check(`${label} · aucun résultat coupé`, wide === 0, wide);
  await search.press('Escape');
  await search.waitFor({ state: 'detached' });

  // Une teinte du catalogue rejoint la trousse sur son étape ; X ramène au réglage d'avant.
  await page.keyboard.press('ControlOrMeta+k');
  check(`${label} · catalogue absent sans recherche`, (await results.filter({ hasText: /^Ajouter · / }).count()) === 0);
  await search.fill('ajouter blush');
  await results.first().click();
  await page.waitForFunction(() => window.__makeupLab.options.productId.startsWith('blush'));
  check(`${label} · teinte ajoutée, à son étape`, (await currentStep(page)) === 'sculpt', await productId());
  await page.keyboard.press('x');
  check(`${label} · X revient au réglage d'avant`, await reach(back), await setup());

  // Mes pinceaux : enregistrer, retrouver après rechargement, appliquer, supprimer.
  const palette = page.locator('dialog.brush-dialog'),
    launcher = page.locator('.brush-palette-launch'),
    openPalette = async () => {
      const tab = page.locator('.panel-tabs, .products-panel').getByRole('button', { name: 'Pinceau', exact: true });
      if (!(await launcher.isVisible())) {
        if (!(await tab.first().isVisible()))
          await page.locator('.tool-capsule').getByRole('button', { name: 'Produits et pinceau' }).click();
        await tab.first().click();
      }
      await launcher.click();
      await palette.waitFor();
    };
  await openPalette();
  await palette.getByLabel('Nom du pinceau à enregistrer').fill('Essai fin');
  await palette.getByRole('button', { name: 'Enregistrer' }).click();
  await palette.locator('.my-brush-row').waitFor();
  check(`${label} · pinceau enregistré`, (await palette.locator('.my-brush-row').count()) === 1);
  check(`${label} · cibles de 44 px, Mes pinceaux`, !(await small('.my-brushes button, .my-brushes input')).length);
  await palette.getByRole('button', { name: 'Fermer la palette de pinceaux' }).click();
  await page.reload();
  await interactive(page);
  await page.waitForFunction(() => window.__makeupLab.options.tool !== 'orbit').catch(() => {});
  const saved = JSON.parse(back);
  await page.keyboard.press(']');
  await page.waitForFunction(radius => window.__makeupLab.options.radius !== radius, saved[2]);
  await page.keyboard.press('ControlOrMeta+k');
  await search.fill('essai fin');
  await search.press('Enter');
  check(`${label} · repris par ⌘K après rechargement`, await reach(back), `${await setup()} / ${back}`);
  await openPalette();
  await palette.getByRole('button', { name: 'Supprimer le pinceau Essai fin' }).click();
  check(`${label} · supprimé`, (await palette.locator('.my-brush-row').count()) === 0);
  await palette.getByRole('button', { name: 'Fermer la palette de pinceaux' }).click();

  // Pastille de zone : un clic court en Rotation propose, ne change rien ; un glisser ne propose rien.
  await page.locator('.brush-dialog').waitFor({ state: 'detached' });
  await goToStep(page, 'Lèvres').catch(() => {});
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__makeupLab.options.tool === 'orbit');
  // Un point de la scène, hors de tout panneau, dont la zone mène à une autre étape.
  const find = () =>
    page.evaluate(() => {
      for (let y = 0.2; y < 0.7; y += 0.02)
        for (let x = 0.3; x < 0.7; x += 0.02) {
          const [px, py] = [innerWidth * x, innerHeight * y];
          if (!(document.elementFromPoint(px, py) instanceof HTMLCanvasElement)) continue;
          const hit = window.__makeupLab.regionAtScreen(px, py);
          if (hit && /Eyelid|Cheek/.test(hit.region)) return { x: px, y: py };
        }
      return null;
    });
  // La caméra rejoint l'étape : viser seulement quand la même zone reste au même endroit.
  let spot = await find();
  for (let i = 0, same = 0; i < 20 && same < 3; i++) {
    await page.waitForTimeout(200);
    const next = await find();
    same = JSON.stringify(next) === JSON.stringify(spot) ? same + 1 : 0;
    spot = next;
  }
  const pill = page.locator('.context-step-pill');
  check(`${label} · une zone est à portée`, !!spot);
  if (spot) {
    const step = await currentStep(page);
    if (!mobile) {
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down();
      await page.mouse.move(spot.x + 40, spot.y, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(300);
      check(`${label} · tourner ne propose rien`, (await pill.count()) === 0);
      await page.mouse.move(spot.x + 40, spot.y);
      await page.mouse.down();
      await page.mouse.move(spot.x, spot.y, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(600);
      await page.mouse.click(spot.x, spot.y);
    } else await page.touchscreen.tap(spot.x, spot.y);
    await pill.waitFor();
    check(`${label} · l'étape ne change pas toute seule`, (await currentStep(page)) === step, step);
    const box = await pill.boundingBox(),
      under = await page.locator('.tool-capsule').boundingBox();
    check(
      `${label} · pastille dans l'écran, au-dessus de la capsule, 44 px`,
      box.x >= 0 &&
        box.x + box.width <= width &&
        box.y + box.height <= under.y &&
        !(await small('.context-step-pill button')).length,
    );
    await pill.locator('.context-step-action').first().click();
    check(`${label} · la pastille mène à l'étape`, (await currentStep(page)) !== step, await currentStep(page));
  }
  check(`${label} · aucune erreur`, !errors.length, errors.join(' | '));
  await page.close();
}
await browser.close();
if (failed) {
  console.error(`${failed} contrôle(s) en échec`);
  process.exit(1);
}
