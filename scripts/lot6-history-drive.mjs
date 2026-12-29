// Lot 6 — historique visuel : frise par étape, vignettes rendues dans la scène séparée, retour groupé et rétablissable.
// WebGPU compute, CPU sur WebGPU et mobile émulé sur WebGPU, profils Chrome jetables, aucun accès IndexedDB. PROOF_OUT est ignoré par Git.
import { selectEngines } from './proof-engines.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = process.env.PROOF_OUT ?? 'output/lot6-history';
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5371/';
const profiles = [
  { name: 'gpu', query: '', context: { viewport: { width: 1440, height: 900 } } },
  { name: 'cpu', query: '&paint=cpu', context: { viewport: { width: 1440, height: 900 } } },
  {
    name: 'mobile',
    query: '',
    context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
  },
];
const selected = selectEngines(profiles, process.env.PROOF_PROFILE);
assert.ok(selected.length, 'profil de recette');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const root = `/@fs${process.cwd()}`;
const report = {};
try {
  for (const { name, query, context: options } of selected) {
    const started = Date.now();
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      if (message.type() === 'error') console.error(name, message.text());
    });
    await page.goto(`${url}?step=makeup${query}`);
    await page.waitForFunction(
      () => {
        const state = window.__makeupLab?.diagnostics();
        return state?.interactive || state?.error;
      },
      null,
      { timeout: 240_000 },
    );
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
    // Teint (3 gestes), Sculpter (2), Lèvres (2), puis un changement de teinte du rouge : quatre points sur la frise.
    await page.evaluate(async root => {
      const domain = await import(`${root}/packages/domain/src/index.ts`),
        skin = await import(`${root}/packages/domain/src/outer-skin.ts`);
      const studio = window.__makeupLab,
        shade = id => domain.skinApplicationProduct(domain.catalogEntry(id).product);
      const foundation = shade('fond-teint-clair'),
        blush = shade('blush-rose'),
        lipstick = shade('lipstick-carmin');
      let look = skin.wideBrowsLook(domain.deferredLayersLook(domain.createStudyLook([foundation, blush, lipstick])));
      look = domain.withProductLayers(
        domain.withProductLayers(domain.withProductLayers(look, foundation, ['faceSkin']), blush, ['rightCheek']),
        lipstick,
        ['lowerLip'],
      );
      const layer = (product, region) =>
        look.layers.find(entry => entry.productId === product.id && entry.region === region);
      const plan = [
        [layer(foundation, 'faceSkin'), 0.5, 0.6, 3],
        [layer(blush, 'rightCheek'), 0.27, 0.48, 2],
        [layer(lipstick, 'lowerLip'), 0.49, 0.28, 2],
      ];
      for (const [target, u, v, passes] of plan)
        for (let pass = 0; pass < passes; pass++)
          look.strokes.push({
            id: `${target.id}-${pass}`,
            layerId: target.id,
            mode: 'deposit',
            applicator: 'soft-brush',
            radiusUV: 0.045,
            load: 0.8,
            seed: 42,
            material: { model: 'surface-film-v1' },
            transfer: { model: 'finite-brush-v2', flow: 1 },
            surface: { model: 'continuous-skin-v1', layerIds: [target.id] },
            samples: Array.from({ length: 8 }, (_, index) => ({
              uv: { u: u + index * 0.003, v: v + pass * 0.004 },
              tMs: index * 36,
              simulationTick: 0,
              pressure: 0.9,
              angleRad: 0,
            })),
          });
      const { parseLook } = await import(root + '/packages/domain/src/parse-look.ts');
      await studio.load(parseLook(JSON.stringify(look)));
      await studio.swapShade(lipstick.id, domain.catalogEntry('rouge-framboise').product);
    }, root);
    const idle = () =>
      page.waitForFunction(() => window.__makeupLab.diagnostics().interactive, null, { timeout: 120_000 });
    await idle();
    const exported = () => page.evaluate(() => window.__makeupLab.exportLook());
    const fields = () =>
      page.evaluate(async () => {
        const { checkpoint } = await window.__makeupLab.captureProject();
        const hash = async data =>
          [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
            .map(value => value.toString(16).padStart(2, '0'))
            .join('');
        return {
          scalar: await hash(checkpoint.scalar),
          material: await hash(checkpoint.material),
          brush: checkpoint.brush ? await hash(checkpoint.brush.values) : null,
          tick: checkpoint.tick,
        };
      });
    const original = await exported(),
      before = await fields();
    assert.equal(original.schemaVersion, '0.23.0');
    assert.equal(original.strokes.length, 7);
    const chunks = await page.evaluate(() =>
      performance.getEntriesByType('resource').some(entry => entry.name.includes('HistoryTimeline')),
    );
    assert.equal(chunks, false, 'frise absente du chargement initial');

    const trigger = page.getByRole('button', { name: 'Historique visuel' });
    await trigger.click();
    const panel = page.locator('#history-timeline');
    await panel.waitFor();
    const buttons = panel.locator('.history-points button:not(.history-variant)');
    assert.equal(await buttons.count(), 4);
    const labels = await buttons.evaluateAll(list => list.map(button => button.getAttribute('aria-label')));
    assert.deepEqual(labels, [
      'Revenir au visage nu (0 geste)',
      'Revenir après Teint (3 gestes)',
      'Revenir après Sculpter (5 gestes)',
      'Lèvres, état actuel (7 gestes)',
    ]);
    // Vignettes rendues hors de l'atelier : l'étude, ses champs et son horloge n'avancent pas.
    await page.waitForFunction(
      () => document.querySelectorAll('#history-timeline .history-thumb img').length === 4,
      null,
      { timeout: 300_000 },
    );
    assert.deepEqual(await exported(), original);
    assert.deepEqual(await fields(), before);
    const thumbs = await panel
      .locator('.history-thumb img')
      .evaluateAll(images => images.map(image => image.src.length));
    assert.ok(
      thumbs.every(length => length > 1000),
      JSON.stringify(thumbs),
    );
    const sizes = await buttons.evaluateAll(list =>
      list.map(button => {
        const box = button.getBoundingClientRect();
        return [box.width, box.height];
      }),
    );
    assert.ok(sizes.every(([width, height]) => width >= 44 && height >= 44));
    const layout = await page.evaluate(() => {
      const box = document.querySelector('#history-timeline').getBoundingClientRect();
      return { left: box.left, right: box.right, width: innerWidth, scroll: document.documentElement.scrollWidth };
    });
    assert.ok(
      layout.left >= 0 && layout.right <= layout.width && layout.scroll <= layout.width,
      JSON.stringify(layout),
    );
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-current')), 'step');
    await panel.screenshot({ path: `${output}/${name}-frise.png` });

    // Retour après Teint au clavier (ou au toucher), puis un seul Rétablir rend tout, teinte comprise.
    const teint = buttons.nth(1);
    if (options.hasTouch) await teint.tap();
    else {
      await teint.focus();
      await page.keyboard.press('Enter');
    }
    await page.waitForFunction(
      () => window.__makeupLab.exportLook().strokes.length === 3 && window.__makeupLab.diagnostics().interactive,
      null,
      { timeout: 120_000 },
    );
    const rewound = await exported();
    assert.deepEqual(rewound.strokes, original.strokes.slice(0, 3));
    assert.deepEqual(rewound.shadeSwaps, []);
    assert.deepEqual(
      rewound.products.map(product => product.id),
      ['fond-teint-clair-free', 'blush-rose-free', 'lipstick-carmin-free'],
    );
    assert.match(await page.locator('.statusbar [role=status]').innerText(), /Rétablir les rend en une fois/);
    assert.equal(await buttons.count(), 2);
    const rewoundFields = await fields();
    assert.notDeepEqual(rewoundFields.material, before.material);
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    if (!options.hasTouch) assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
    await page.getByRole('button', { name: 'Rétablir la dernière action' }).click();
    await page
      .waitForFunction(
        () => window.__makeupLab.exportLook().strokes.length === 7 && window.__makeupLab.diagnostics().interactive,
        null,
        { timeout: 120_000 },
      )
      .catch(async error => {
        console.error(
          await page.locator('.statusbar [role=status]').innerText(),
          await page.evaluate(() => window.__makeupLab.exportLook().strokes.length),
          errors,
        );
        throw error;
      });
    assert.deepEqual(await exported(), original);
    assert.deepEqual(await fields(), before);
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().canRedo), false);
    // Rouvrir réutilise les vignettes déjà rendues pour les points inchangés.
    await trigger.click();
    await page.waitForFunction(
      () => document.querySelectorAll('#history-timeline .history-thumb img').length === 4,
      null,
      { timeout: 300_000 },
    );
    await page.getByRole('button', { name: 'Fermer l’historique' }).click();
    assert.equal(await page.evaluate(() => window.__makeupLab.diagnostics().error), null);
    assert.deepEqual(errors, []);
    report[name] = {
      backend: await page.evaluate(() => window.__makeupLab.diagnostics().backend),
      seconds: Math.round((Date.now() - started) / 100) / 10,
      points: labels,
      thumbnails: thumbs.length,
      studyUnchangedWhileRendering: true,
      rewindTo: 3,
      singleRedoExact: true,
      minTarget: Math.min(...sizes.flat()),
      layout,
    };
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(`${output}/rapport.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
