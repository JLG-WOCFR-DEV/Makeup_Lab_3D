// Pilote du banc isolé des tutoriels : bureau 1440 × 900 puis mobile 390 × 844 et 320 × 640.
// Prérequis (via Portly) : node scripts/build-tutorials-proof.mjs, puis
// node scripts/perf-static-serve.mjs 5367 output/tutorials-proof. Contextes vierges : aucune étude lue ni écrite.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = 'output/tutorials';
await mkdir(out, { recursive: true });
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5367/';
const STEPS = [
  'Visage',
  'Cheveux',
  'Cils',
  'Sourcils',
  'Bijoux',
  'Styles',
  'Teint',
  'Sculpter',
  'Crayon & gel',
  'Yeux',
  'Mascara',
  'Lèvres',
  'Rendu',
];
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
});
const reports = [],
  errors = [];
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(URL);
    await page.locator('#proof-state').waitFor();
    // Les raccourcis du studio écoutent la fenêtre et ignorent les événements déjà traités : compter ceux qui leur parviendraient.
    await page.evaluate(() => {
      window.leaked = [];
      window.addEventListener('keydown', event => {
        if (!event.defaultPrevented) window.leaked.push(event.key);
      });
    });
    const opener = () =>
      mobile ? page.locator('.mobile-panel-heading .tutorial-button') : page.locator('.step-header .tutorial-button');
    const dialog = page.locator('dialog.tutorial-dialog');
    const report = { mobile, steps: [] };
    const steps = mobile
      ? STEPS.filter(label => ['Teint', 'Sculpter', 'Crayon & gel', 'Yeux', 'Mascara', 'Lèvres'].includes(label))
      : STEPS;
    for (const [n, label] of steps.entries()) {
      if (mobile) await page.getByLabel('Étape du maquillage').selectOption({ label });
      else {
        await page.locator('.step-rail').getByRole('button', { name: label, exact: true }).click();
        await page.mouse.move(1400, 880);
      }
      const button = opener();
      await button.waitFor();
      assert.equal(await button.getAttribute('data-new'), 'true', `${label} : pastille avant première ouverture`);
      assert.equal(await dialog.count(), 0, `${label} : aucune ouverture automatique`);
      const box = await button.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, `${label} : cible 44 px`);
      if (!mobile) {
        const rail = await page
          .locator('.step-button')
          .evaluateAll(list => list.map(el => el.getBoundingClientRect().toJSON()));
        assert.ok(
          rail.every(
            r => !overlaps({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height }, r),
          ),
          `${label} : bouton hors du rail`,
        );
      }
      const first = n === 0;
      if (first && !mobile) {
        await button.focus();
        await page.keyboard.press('Enter');
      } else if (mobile) await button.tap();
      else await button.click();
      await dialog.waitFor();
      assert.equal(await page.evaluate(() => document.querySelector('dialog.tutorial-dialog').matches(':modal')), true);
      assert.equal(
        await page.evaluate(() => document.activeElement?.textContent),
        'Suivant',
        `${label} : focus initial`,
      );
      const total = Number((await page.locator('.tutorial-progress').textContent()).match(/sur (\d+)/)[1]);
      assert.ok(total >= 3, `${label} : au moins trois pas`);
      const rect = await dialog.evaluate(el => el.getBoundingClientRect().toJSON()),
        view = page.viewportSize();
      assert.ok(
        rect.left >= 0 && rect.top >= 0 && rect.right <= view.width && rect.bottom <= view.height,
        `${label} : dialogue dans l'écran`,
      );
      if (!mobile) {
        const rail = await page
          .locator('.step-button')
          .evaluateAll(list => list.map(el => el.getBoundingClientRect().toJSON()));
        assert.ok(
          rail.every(r => !overlaps(rect, r)),
          `${label} : le dialogue ne recouvre pas le rail`,
        );
      }
      if (first || label === 'Teint')
        await page.screenshot({
          path: `${out}/${mobile ? 'mobile' : 'bureau'}-${label === 'Teint' ? 'teint' : 'ouverture'}-pas1.png`,
        });
      // Navigation au clavier : flèches, puis boutons, sans sortir du dialogue.
      await page.keyboard.press('ArrowRight');
      assert.match(await page.locator('.tutorial-progress').textContent(), /^Pas 2 /);
      await page.keyboard.press('ArrowLeft');
      assert.match(await page.locator('.tutorial-progress').textContent(), /^Pas 1 /);
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        assert.equal(
          await page.evaluate(() => {
            const el = document.activeElement;
            return !el || el === document.body || !!el.closest('dialog.tutorial-dialog');
          }),
          true,
          `${label} : la page reste inerte`,
        );
      }
      // Chrome laisse le focus passer par l'interface du navigateur après le dernier bouton (dialogue natif) : jamais par la page.
      await dialog.getByRole('button', { name: 'Suivant', exact: true }).focus();
      // Tous les pas, avec la préparation proposée.
      const before = JSON.parse(await page.locator('#proof-state').getAttribute('data-actions')).length;
      let prepared = 0;
      for (let at = 1; at <= total; at++) {
        assert.match(await page.locator('.tutorial-progress').textContent(), new RegExp(`^Pas ${at} sur ${total}`));
        assert.ok((await page.locator('.tutorial-text').innerText()).length > 40, `${label} pas ${at} : texte`);
        const prepare = page.locator('.tutorial-prepare button');
        if (await prepare.count()) {
          await prepare.click();
          prepared++;
          await page.locator('.tutorial-prepare [role=status]', { hasText: 'C’est prêt' }).waitFor();
        }
        if (at === 4 && label === 'Teint')
          await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-teint-pas4.png` });
        if (at < total) await dialog.getByRole('button', { name: 'Suivant', exact: true }).click();
      }
      const actions = JSON.parse(await page.locator('#proof-state').getAttribute('data-actions')).slice(before);
      assert.equal(actions.length, prepared);
      assert.ok(
        actions.every(a => a.kind === 'view' || (a.kind === 'tool' && a.tool === 'orbit')),
        `${label} : préparations sans dépôt`,
      );
      const sizes = await dialog
        .locator('button')
        .evaluateAll(list =>
          list
            .filter(el => el.getBoundingClientRect().width)
            .map(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]),
        );
      assert.ok(
        sizes.every(([w, h]) => w >= 44 && h >= 44),
        `${label} : boutons de 44 px`,
      );
      const go = page.locator('.tutorial-actions button', { hasText: /^Aller à / });
      if (first) await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-dernier-pas.png` });
      const hasNext = (await go.count()) > 0;
      // Fermetures : Échap au premier, croix, fond, Terminer ; le focus revient au bouton d'ouverture.
      const way = ['escape', 'cross', 'backdrop', 'finish'][n % 4];
      if (way === 'escape') await page.keyboard.press('Escape');
      else if (way === 'cross') await dialog.getByRole('button', { name: 'Fermer le tutoriel' }).click();
      else if (way === 'backdrop') await page.mouse.click(3, view.height - 3);
      else await dialog.getByRole('button', { name: 'Terminer' }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.equal(
        await opener().evaluate(el => el === document.activeElement),
        true,
        `${label} : focus restitué (${way})`,
      );
      assert.equal(await opener().getAttribute('data-new'), null, `${label} : pastille retirée`);
      assert.equal((await page.locator('#proof-state').getAttribute('data-step')) !== null, true);
      report.steps.push({ label, pages: total, prepared, closedBy: way, hasNext });
      assert.equal(hasNext, label !== 'Rendu', `${label} : étape suivante conseillée`);
    }
    // « Aller à » ouvre l'étape suivante conseillée, sans rien d'autre.
    if (!mobile) {
      await page.locator('.step-rail').getByRole('button', { name: 'Yeux', exact: true }).click();
      await opener().click();
      await dialog.waitFor();
      for (let i = 0; i < 8 && (await dialog.getByRole('button', { name: 'Suivant', exact: true }).count()); i++)
        await dialog.getByRole('button', { name: 'Suivant', exact: true }).click();
      await dialog.getByRole('button', { name: 'Aller à Mascara' }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await page.locator('#proof-state').getAttribute('data-step'), 'mascara');
      // L'aide au survol du rail reste placée à côté et ne recouvre aucun bouton (correctif du 26 novembre).
      const teint = page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true });
      await teint.hover();
      await page.locator(':popover-open').waitFor();
      const covered = await page.evaluate(() => {
        const t = document.querySelector(':popover-open').getBoundingClientRect();
        return [...document.querySelectorAll('.step-button')].filter(b => {
          const r = b.getBoundingClientRect();
          return t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top;
        }).length;
      });
      assert.equal(covered, 0);
      await page.mouse.move(1400, 880);
      await page.waitForFunction(() => !document.querySelector(':popover-open'));
      report.nextStep = 'mascara';
      report.hoverHelpCoversRail = covered;
    }
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.tutorials.v1') ?? '[]'));
    assert.equal(stored.length, steps.length);
    report.storedSeen = stored.length;
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter(key => key !== 'makeup-lab.tutorials.v1' && key !== 'makeup-lab.step.v1')
            .length,
      ),
      0,
      'aucune autre clé écrite',
    );
    assert.equal(
      await page.evaluate(() => indexedDB.databases().then(list => list.length)),
      0,
      'aucune base IndexedDB',
    );
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    report.leakedKeys = await page.evaluate(() => window.leaked.filter(key => key !== 'Tab' && key !== 'Enter'));
    assert.deepEqual(report.leakedKeys, [], 'aucune touche du tutoriel ne parvient aux raccourcis du studio');
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 640 });
      await opener().tap();
      await dialog.waitFor();
      const rect = await dialog.evaluate(el => el.getBoundingClientRect().toJSON());
      assert.ok(rect.left >= 0 && rect.right <= 320 && rect.bottom <= 640);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({ path: `${out}/mobile-320.png` });
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      report.narrow320 = true;
    }
    reports.push(report);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(errors, []);
await writeFile(`${out}/report.json`, JSON.stringify({ reports, errors }, null, 2));
console.log(JSON.stringify({ reports, errors }));
