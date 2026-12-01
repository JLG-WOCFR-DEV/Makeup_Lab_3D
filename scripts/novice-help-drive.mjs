import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = 'output/playwright/novice-help';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
});
const reports = [],
  errors = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://127.0.0.1:5365/');
    await page.getByRole('heading', { name: 'Clean girl', exact: true }).waitFor();
    await page.evaluate(() => {
      window.escapedKeys = 0;
      window.addEventListener('keydown', event => {
        if (event.key === 'Escape') window.escapedKeys++;
      });
    });
    const state = await page.locator('#proof-state').textContent();
    const help = mobile
      ? page.locator('.mobile-panel-heading .novice-help')
      : page.locator('.step-header .novice-help');
    if (!mobile) {
      for (const name of ['Teint', 'Rendu']) {
        const button = page.locator('.step-rail').getByRole('button', { name, exact: true });
        await button.hover();
        assert.equal(await page.locator(':popover-open').count(), 0);
        await page.locator(':popover-open').waitFor();
        const covered = await page.evaluate(() => {
          const t = document.querySelector(':popover-open').getBoundingClientRect();
          return [...document.querySelectorAll('.step-button')].filter(b => {
            const r = b.getBoundingClientRect();
            return t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top;
          }).length;
        });
        assert.equal(covered, 0);
        assert.equal(
          await page.evaluate(() => {
            const t = document.querySelector(':popover-open').getBoundingClientRect();
            return !!document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2)?.closest('.novice-tooltip');
          }),
          false,
        );
        await page.screenshot({ path: `${out}/rail-${name}.png` });
        await button.click();
        await page.waitForTimeout(700);
        assert.equal(await page.locator(':popover-open').count(), 0);
        await page.mouse.move(1400, 800);
      }
      await page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true }).click();
      await page.mouse.move(1400, 800);
      await page.locator('.step-rail').getByRole('button', { name: 'Teint', exact: true }).hover();
      await page.locator(':popover-open').waitFor();
      await page.mouse.move(1400, 800);
      await page.waitForFunction(() => !document.querySelector(':popover-open'));
    }
    // Le focus posé après un clic de souris n’ouvre rien ; seul le focus au clavier montre l’aide.
    if (!mobile) {
      await help.focus();
      await page.waitForTimeout(600);
      assert.equal(await page.locator(':popover-open').count(), 0);
      await help.blur();
    }
    await page.keyboard.press('Shift');
    await help.focus();
    await page.locator(':popover-open').waitFor();
    assert.ok(await help.getAttribute('aria-describedby'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector(':popover-open'));
    assert.equal(await help.evaluate(el => el === document.activeElement), true);
    if (mobile) await help.tap();
    else await help.click();
    await page.locator(':popover-open').waitFor();
    assert.equal(await page.locator('#proof-state').textContent(), state);
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'desktop'}-help.png` });
    await page.mouse.click(mobile ? 5 : 1400, 800);
    await page.waitForFunction(() => !document.querySelector(':popover-open'));
    const collection = page.getByLabel('Parcourir en 3D');
    await collection.selectOption('eyes');
    const productHelp = page.locator('.collection-choice .novice-help');
    await productHelp.click();
    assert.match(await page.locator(':popover-open').innerText(), /fard|khôl|liner|paupière/i);
    await page.keyboard.press('Escape');
    const images = page.locator('.style-card img');
    assert.equal(await images.count(), 6);
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(el => el.decode());
      assert.equal(await image.evaluate(el => el.naturalWidth), 864);
    }
    const zoom = page.getByRole('button', { name: 'Agrandir l’illustration de référence : Clean girl' });
    await zoom.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Fermer l’illustration' }).evaluate(el => el === document.activeElement),
      true,
    );
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)), true);
    await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'desktop'}-reference.png` });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await zoom.evaluate(el => el === document.activeElement), true);
    await zoom.click();
    await dialog.waitFor();
    await page.mouse.click(3, 3);
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await zoom.evaluate(el => el === document.activeElement), true);
    const sizes = await page.locator('.novice-help').evaluateAll(elements =>
      elements
        .filter(el => el.getBoundingClientRect().width > 0)
        .map(el => {
          const r = el.getBoundingClientRect();
          return [r.width, r.height];
        }),
    );
    assert.ok(sizes.every(([w, h]) => w >= 44 && h >= 44));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('#proof-state').textContent(), state);
    assert.equal(await page.evaluate(() => window.escapedKeys), 0);
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 740 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    reports.push({
      mobile,
      focusEscape: true,
      tapNoAction: true,
      outsideClick: true,
      modalFocusTrapAndRestore: true,
      images: 6,
      targets44: true,
      noOverflow: true,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(errors, []);
await writeFile(`${out}/report.json`, JSON.stringify({ reports, errors }, null, 2));
console.log(JSON.stringify({ reports, errors }));
