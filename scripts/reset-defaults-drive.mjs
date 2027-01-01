// Réinitialiser par défaut (reset-defaults-v1) : réglages d'origine, études rangées dans Mes looks, créations gardées.
// Chrome sans fenêtre, nombres et états seulement, aucune image. PROOF_URL  PROFILE=desktop|mobile
import { address, DESKTOP, interactive, launchStudio, MOBILE, moreItem, profiles } from './studio-ui.mjs';
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
/** Réglages lisibles qui s'éloignent tous de l'origine, et créations qui doivent rester. */
const CHANGED = {
  'makeup-lab-hair-v1': 'atelier-pixie',
  'makeup-lab.hair-tint.v1': 'brown',
  'makeup-lab.eye-color.v1': 'green',
  'makeup-lab.hair-depth.v1': 'off',
  'makeup-lab.skin-vellus.v1': '40',
  'makeup-lab.lip-microfold.v1': 'lip-microfold-v1',
  'makeup-lab.tshirt.v1': 'off',
  'makeup-lab.step.v1': 'lips',
  'makeup-lab.welcome.v1': 'closed',
  'makeup-lab.brush-symmetry.v1': 'on',
};
const KEPT = {
  'makeup-lab.shades.v1': '{"favorites":["rose-mat-001"],"recent":[]}',
  'makeup-lab.challenges.v1': '{"essai":{"label":"Essai","best":80,"last":80,"attempts":1,"at":"2027-01-01"}}',
};
const browser = await launchStudio();
for (const mobile of profiles()) {
  const label = mobile ? 'mobile' : 'bureau',
    context = await browser.newContext(mobile ? MOBILE : DESKTOP),
    page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.setDefaultTimeout(8000);
  const options = () =>
      page.evaluate(() => {
        // Valeurs de session ou propres à l'étude, sans réglage retenu.
        const { lensShift, ...kept } = window.__makeupLab.options;
        return Object.fromEntries(Object.entries(kept).map(([key, value]) => [key, JSON.stringify(value)]));
      }),
    apart = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => a[key] !== b[key]),
    study = () =>
      page.evaluate(() => {
        const { snapshot } = window.__makeupLab;
        return { strokes: snapshot.strokes, face: snapshot.metahumanFace };
      }),
    library = () =>
      page.evaluate(
        () =>
          new Promise((done, fail) => {
            const request = indexedDB.open('makeup-lab-look-library', 1);
            request.onupgradeneeded = () => {
              request.result.createObjectStore('entries', { keyPath: 'id' });
              request.result.createObjectStore('archives');
            };
            request.onerror = () => fail(request.error);
            request.onsuccess = () => {
              const all = request.result.transaction('entries').objectStore('entries').getAll();
              all.onsuccess = () => {
                request.result.close();
                done(all.result.filter(entry => entry.id !== 'recovery').map(entry => entry.title));
              };
            };
          }),
      ),
    stored = keys => page.evaluate(list => list.map(key => localStorage.getItem(key)), keys),
    /** Un vrai trait sur la lèvre du bas, une fois la vue arrivée. */
    paint = async count => {
      await page.waitForFunction(() => {
        const { inset, target } = window.__makeupLab.viewState();
        return Object.keys(target).every(side => Math.abs(inset[side] - target[side]) <= 0.5);
      });
      const at = await page.evaluate(() => {
        const found = [];
        for (let y = innerHeight * 0.1; y < innerHeight * 0.8; y += 8)
          for (let x = innerWidth * 0.25; x < innerWidth * 0.75; x += 8)
            if (
              document.elementFromPoint(x, y) instanceof HTMLCanvasElement &&
              window.__makeupLab.regionAtScreen(x, y)?.region === 'lowerLip'
            )
              found.push([x, y]);
        return found[Math.floor(found.length / 2)];
      });
      if (!at) throw new Error('Lèvre introuvable à l’écran');
      if (mobile) await page.touchscreen.tap(at[0], at[1]);
      else {
        await page.mouse.move(at[0] - 6, at[1]);
        await page.mouse.down();
        await page.mouse.move(at[0] + 6, at[1], { steps: 4 });
        await page.mouse.up();
      }
      await page.waitForFunction(
        n => window.__makeupLab.snapshot.strokes >= n && window.__makeupLab.canMutate(),
        count,
      );
    },
    dialog = page.getByRole('dialog', { name: 'Réinitialiser par défaut ?' });

  await page.goto(address());
  await interactive(page);
  const origin = await options();
  check(`${label} · accueil de la première ouverture`, await page.locator('.welcome-card').isVisible());

  await page.evaluate(
    entries => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    },
    { ...CHANGED, ...KEPT },
  );
  await page.reload();
  await interactive(page);
  const changed = await options();
  check(`${label} · réglages changés`, apart(origin, changed).length >= 6, apart(origin, changed).join(' '));

  // Une étude enregistrée (elle se rouvrirait seule), puis un trait de plus.
  await page.waitForFunction(() => window.__makeupLab.options.tool !== 'orbit');
  await paint(1);
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForFunction(
    () =>
      new Promise(done => {
        const request = indexedDB.open('makeup-lab-projects', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('studies');
        request.onsuccess = () => {
          const saved = request.result.transaction('studies').objectStore('studies').get('current');
          saved.onsuccess = () => {
            request.result.close();
            done(!!saved.result);
          };
        };
      }),
  );
  await page.waitForFunction(() => window.__makeupLab.canMutate());
  await paint(2);

  const before = { study: await study(), options: await options(), keys: await stored(Object.keys(CHANGED)) };
  await (await moreItem(page, 'Réinitialiser par défaut…')).click();
  await dialog.waitFor();
  const safe = await page.evaluate(() => document.activeElement?.textContent?.trim());
  check(`${label} · le choix sûr a le focus`, safe === 'Garder mes réglages', safe);
  const small = await dialog.getByRole('button').evaluateAll(list =>
    list
      .map(node => node.getBoundingClientRect())
      .filter(r => r.width < 43.5 || r.height < 43.5)
      .map(r => `${r.width.toFixed(0)}×${r.height.toFixed(0)}`),
  );
  check(`${label} · cibles de 44 px`, !small.length, small.join(' '));
  const box = await dialog.boundingBox(),
    view = page.viewportSize();
  check(
    `${label} · dialogue entier à l'écran`,
    box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height,
  );
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  const kept = { study: await study(), options: await options(), keys: await stored(Object.keys(CHANGED)) };
  check(
    `${label} · Échap ne change rien`,
    JSON.stringify(kept) === JSON.stringify(before) && (await library()).length === 0,
    apart(before.options, kept.options).join(' '),
  );

  await (await moreItem(page, 'Réinitialiser par défaut…')).click();
  await dialog.waitFor();
  await Promise.all([
    page.waitForEvent('framenavigated', { timeout: 60_000 }),
    dialog.getByRole('button', { name: 'Réinitialiser', exact: true }).click(),
  ]);
  await interactive(page);
  const after = await options();
  check(`${label} · réglages d'origine`, !apart(origin, after).length, apart(origin, after).join(' '));
  const fresh = await study();
  check(`${label} · visage nu`, fresh.strokes === 0 && fresh.face === 'makeup-neutral', JSON.stringify(fresh));
  check(`${label} · accueil revenu`, await page.locator('.welcome-card').isVisible());
  const looks = await library();
  check(
    `${label} · deux études rangées dans Mes looks`,
    new Set(looks).size === 2 && looks.every(title => title.startsWith('Avant réinitialisation')),
    looks.join(' | '),
  );
  const creations = await stored(Object.keys(KEPT));
  check(`${label} · favoris et records gardés`, JSON.stringify(creations) === JSON.stringify(Object.values(KEPT)));

  // Le maquillage rangé se rouvre vraiment, avec ses deux traits.
  await page
    .locator('.welcome-card')
    .getByRole('button', { name: /Reprendre/ })
    .click();
  const gallery = page.locator('dialog.look-library');
  await gallery.waitFor();
  const opened = [];
  for (let i = 0; i < 2; i++) {
    if (!(await gallery.isVisible())) await (await moreLooks(page, mobile)).click();
    await gallery
      .getByRole('button', { name: /^Ouvrir Avant/ })
      .nth(i)
      .click();
    await gallery.getByRole('button', { name: 'Ouvrir le look', exact: true }).click();
    await gallery.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => window.__makeupLab.canMutate());
    opened.push((await study()).strokes);
  }
  check(`${label} · les études se rouvrent`, opened.sort().join() === '1,2', opened.join());
  check(`${label} · aucune erreur de page`, !errors.length, errors.slice(0, 2).join(' | '));
  await context.close();
}
await browser.close();
console.log(failed ? `${failed} échec(s)` : 'Tout est vert');
process.exit(failed ? 1 : 0);

async function moreLooks(page, mobile) {
  return mobile ? moreItem(page, 'Mes looks') : page.getByRole('button', { name: 'Mes looks', exact: true });
}
