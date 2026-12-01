// Contrôles réels sur une origine de preuve isolée, sans étude IndexedDB.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const intensity = process.argv.includes('--intensity'),
  output = intensity ? 'output/eyelash-intensity' : 'output/eyelash-color';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1320, height: 900 } });
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
const read = async () => JSON.parse(await page.locator('#report').textContent());
const ready = () => page.getByText('Interface prête', { exact: true }).waitFor({ timeout: 120_000 });
try {
  await page.goto(
    `http://127.0.0.1:5212/?${intensity ? 'intensity' : 'colors'}&ui&tag=${intensity ? 'intensity' : 'color'}-ui`,
  );
  await ready();
  await writeFile(`${output}/ui-initial.txt`, await page.locator('#panel').ariaSnapshot());
  await page.getByRole('button', { name: 'Couleur Couleur native', exact: true }).first().click();
  await page.getByRole('option', { name: 'Bleu', exact: true }).click();
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#report').textContent).settings.upper.color === '#274fa4';
    } catch {
      return false;
    }
  });
  assert.equal((await read()).settings.lower.color, 'native');
  await page.getByRole('button', { name: 'Couleur Couleur native', exact: true }).click();
  await page.getByRole('option', { name: 'Roux', exact: true }).click();
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#report').textContent).settings.lower.color === '#a2633c';
    } catch {
      return false;
    }
  });
  assert.equal((await read()).settings.upper.color, '#274fa4');
  const amounts = page.getByRole('slider', { name: 'Intensité de la couleur · %', exact: true });
  if (intensity) {
    await amounts.first().press('Home');
    for (let i = 0; i < 5; i++) await amounts.first().press('ArrowRight');
    await amounts.nth(1).press('End');
    for (let i = 0; i < 5; i++) await amounts.nth(1).press('ArrowLeft');
    await page.waitForFunction(() => {
      try {
        const s = JSON.parse(document.querySelector('#report').textContent).settings;
        return s.upper.colorIntensity === 0.25 && s.lower.colorIntensity === 0.75;
      } catch {
        return false;
      }
    });
    await page.getByRole('button', { name: 'Style Naturels · Classiques', exact: true }).first().click();
    await page.getByRole('option', { name: 'Faux cils · Légers', exact: true }).click();
    assert.equal((await read()).settings.upper.colorIntensity, 0.25);
    assert.equal((await read()).settings.lower.colorIntensity, 0.75);
  }
  const shades = page.getByRole('textbox', { name: 'Nuance color value', exact: true });
  await shades.first().fill('#3579b2');
  await shades.first().press('Enter');
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#report').textContent).settings.upper.color === '#3579b2';
    } catch {
      return false;
    }
  });
  await page.getByRole('button', { name: 'Pick nuance color', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: 'Nuance color picker', exact: true });
  await picker.waitFor();
  await writeFile(`${output}/ui-picker.txt`, await picker.ariaSnapshot());
  assert.equal(await picker.locator('.dialkit-color-opacity').isVisible(), false);
  await picker.getByRole('radio', { name: 'OKLCH', exact: true }).click();
  await picker
    .getByRole('group', { name: 'Color field; use arrow keys to adjust saturation and lightness', exact: true })
    .press('ArrowRight');
  await page.waitForFunction(() => {
    try {
      const x = JSON.parse(document.querySelector('#report').textContent).settings.upper.color;
      return /^#[a-f0-9]{6}$/.test(x) && x !== '#3579b2';
    } catch {
      return false;
    }
  });
  await page.keyboard.press('Escape');
  const chosen = (await read()).settings;
  assert.equal(chosen.lower.color, '#a2633c');
  await page.getByRole('button', { name: 'Proportions du haut', exact: true }).click();
  assert.equal((await read()).settings.upper.color, chosen.upper.color);
  if (intensity) {
    assert.equal((await read()).settings.upper.colorIntensity, 0.25);
    assert.equal((await read()).settings.lower.colorIntensity, 0.75);
  }
  const sizes = await page.locator('.dialkit-color-swatch, .dialkit-color-value').evaluateAll(nodes =>
    nodes.map(node => ({
      type: node.className,
      width: node.getBoundingClientRect().width,
      height: node.getBoundingClientRect().height,
    })),
  );
  assert.ok(sizes.every(size => size.height >= 44));
  if (intensity)
    assert.ok(
      (await amounts.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))).every(
        height => height >= 44,
      ),
    );
  await page.screenshot({ path: `${output}/ui-colors.png` });
  await page.reload();
  await ready();
  assert.equal(await shades.first().inputValue(), chosen.upper.color);
  assert.equal(await shades.nth(1).inputValue(), '#a2633c');
  if (intensity) {
    assert.equal(await amounts.first().getAttribute('aria-valuenow'), '25');
    assert.equal(await amounts.nth(1).getAttribute('aria-valuenow'), '75');
  }
  await page.getByRole('button', { name: 'Couleur Autre couleur', exact: true }).click();
  await page.getByRole('option', { name: 'Couleur native', exact: true }).click();
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#report').textContent).settings.upper.color === 'native';
    } catch {
      return false;
    }
  });
  const restored = await read();
  assert.equal(restored.settings.lower.color, '#a2633c');
  assert.equal(restored.strokes, 0);
  assert.deepEqual(errors, []);
  const report = {
    passed: true,
    intensity,
    paletteIndependent: true,
    hexEditable: true,
    oklchConverted: true,
    proportionsKeepColor: true,
    reloadKeepsBoth: true,
    nativeReturnIndependent: true,
    chosen,
    sizes,
    errors,
  };
  await writeFile(`${output}/ui-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} catch (error) {
  console.log('Échec UI', String(error));
  console.log((await page.locator('body').ariaSnapshot()).slice(0, 7000));
  await page.screenshot({ path: `${output}/ui-failure.png` });
  throw error;
} finally {
  await browser.close();
}
