// Mode Défi (lot 29) : parcours réel dans le studio (bundle figé, profil Chrome jetable, sans écran).
// ⌘K → « Lancer un défi » → cible → « Évaluer mon look », puis carte thermique affichée, masquée (0/255 exigé contre
// l'image d'avant toute carte) et éteinte par la reprise du pinceau. Jamais l'onglet ni l'IndexedDB de l'utilisateur.
// Usage (via Portly) : URL=http://127.0.0.1:5541/ node scripts/challenge-drive.mjs ; OUT=output/challenge-drive
//   ENGINE=gpu|cpu (défaut gpu), EXAMPLE=clean-girl, OTHER=smoky
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.env.URL ?? 'http://127.0.0.1:5541/',
  out = resolve(process.env.OUT ?? 'output/challenge-drive'),
  engine = process.env.ENGINE ?? 'gpu',
  example = process.env.EXAMPLE ?? 'clean-girl',
  other = process.env.OTHER ?? 'smoky';
const ENGINE_QUERY = { gpu: '', cpu: '&paint=cpu' };
const LABELS = {
  'clean-girl': 'Clean girl',
  smoky: 'Smoky classique',
  'old-hollywood': 'Old Hollywood',
  latte: 'Latte',
  'soft-glam': 'Soft glam',
  douyin: 'Douyin',
};
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { url: base, engine, example, other },
  errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`);
  });
  await page.goto(`${base}?example=${example}&step=makeup${ENGINE_QUERY[engine]}`);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 300000 },
  );
  await page.waitForTimeout(2500);
  report.backend = await page.evaluate(() => [
    window.__makeupLab.snapshot.backend,
    window.__makeupLab.snapshot.paintingBackend,
  ]);
  report.strokes = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);

  // Entrée par la palette de commandes.
  await page.keyboard.press('Control+K');
  await page.locator('.command-palette input[type="search"]').fill('défi');
  await page.keyboard.press('Enter');
  const card = page.locator('.challenge-card');
  await card.waitFor({ timeout: 30000 });
  const evaluate = async label => {
    await card.getByRole('button', { name: label, exact: true }).click();
    const started = Date.now();
    await card.getByRole('button', { name: 'Évaluer mon look' }).click();
    await card.locator('.challenge-total strong').waitFor({ timeout: 240000 });
    const total = Number((await card.locator('.challenge-total strong').textContent()).replace(',', '.'));
    const axes = await card.locator('.challenge-axes li').evaluateAll(items =>
      items.map(item => ({
        axis: item.querySelector('.challenge-axis span')?.textContent,
        points: item.querySelector('.challenge-axis span:last-child')?.textContent,
        advice: item.querySelector('p')?.textContent,
      })),
    );
    return { total, axes, ms: Date.now() - started };
  };
  report.identical = await evaluate(LABELS[example]);
  // Réévaluer la même cible réutilise la cible composée : seule l'étude est relue.
  report.identicalAgain = await evaluate(LABELS[example]);
  await page.screenshot({ path: `${out}/${engine}-panneau-identique.png` });
  report.otherTarget = await evaluate(LABELS[other]);
  await page.screenshot({ path: `${out}/${engine}-panneau-autre.png` });
  report.records = await page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.challenges.v1') ?? 'null'));
  // Cibles d'au moins 44 px dans le panneau.
  report.smallTargets = await card
    .locator('button, label.secondary-button, label.challenge-timer')
    .evaluateAll(nodes =>
      nodes
        .map(node => ({ text: node.textContent?.trim().slice(0, 40), height: node.getBoundingClientRect().height }))
        .filter(entry => entry.height < 44),
    );

  // Carte thermique : image figée avant toute carte, avec, puis après masquage. Mouvements des cheveux et des bijoux
  // arrêtés comme dans `zone-outlines-drive.mjs` ; React peut réappliquer ses options, d'où la boucle.
  await page.evaluate(async () => {
    const lab = window.__makeupLab,
      wait = ms => new Promise(r => setTimeout(r, ms));
    const patch = { hairMotion: false, jewelryMotion: false, hairStyle: 'none', graphics: 'high' };
    for (let i = 0; i < 30; i++) {
      lab.setOptions({ ...lab.options, ...patch });
      await wait(400);
      if (Object.entries(patch).every(([k, v]) => lab.options[k] === v) && lab.canMutate() && !lab.snapshot.hairLoading)
        break;
    }
    for (let i = 0; i < 100 && (lab.needsShaderPreparation || lab.shaderPreparation); i++) {
      lab.frame(performance.now());
      await wait(100);
    }
    lab.pinFaceMotion(lab.faceDirector.rest());
    lab.renderer.setAnimationLoop(null);
  });
  const settle = () =>
    page.evaluate(async () => {
      const lab = window.__makeupLab,
        wait = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 12; i++) {
        lab.frame(performance.now());
        const q = lab.renderer.backend.device?.queue;
        if (q) await q.onSubmittedWorkDone();
        await wait(35);
      }
      return lab.screenshot();
    });
  const overlay = () =>
    page.evaluate(() => ({
      flag: !!window.__makeupLab.snapshot.challengeHeatmap,
      mesh: !!window.__makeupLab.mesh.getObjectByName('challenge-heatmap-v1'),
    }));
  await settle();
  const control = await settle(),
    before = await settle();
  report.overlayBefore = await overlay();
  await card.getByRole('button', { name: 'Afficher la carte thermique' }).click();
  await page.waitForTimeout(800);
  const shown = await settle();
  report.overlayShown = await overlay();
  await card.getByRole('button', { name: 'Masquer la carte thermique' }).click();
  await page.waitForTimeout(500);
  const hidden = await settle();
  report.overlayHidden = await overlay();
  const diff = (a, b) =>
    page.evaluate(
      async ([a, b]) => {
        const load = async src => {
          const i = new Image();
          i.src = src;
          await i.decode();
          const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
          c.drawImage(i, 0, 0);
          return c.getImageData(0, 0, i.width, i.height).data;
        };
        const x = await load(a),
          y = await load(b);
        let changed = 0,
          max = 0;
        for (let i = 0; i < x.length; i += 4) {
          const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
          if (d > 0) changed++;
          max = Math.max(max, d);
        }
        return { changedPixels: changed, max };
      },
      [a, b],
    );
  report.controlVsBefore = await diff(control, before);
  report.shownVsBefore = await diff(before, shown);
  report.hiddenVsBefore = await diff(before, hidden);
  await writeFile(`${out}/${engine}-sans-carte.png`, Buffer.from(before.split(',')[1], 'base64'));
  await writeFile(`${out}/${engine}-carte-thermique.png`, Buffer.from(shown.split(',')[1], 'base64'));

  // Reprendre le pinceau éteint la carte et retire la surimpression de la scène.
  await card.getByRole('button', { name: 'Afficher la carte thermique' }).click();
  await page.waitForTimeout(800);
  await settle();
  report.overlayBeforeBrush = await overlay();
  const point = await page.evaluate(() => {
    const lab = window.__makeupLab,
      look = lab.exportLook();
    lab.setOptions({ ...lab.options, tool: 'deposit', productId: look.products[0].id });
    const rect = lab.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height * 0.45 };
  });
  await page.waitForTimeout(500);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForTimeout(100);
  report.overlayAfterBrush = await overlay();
  await page.mouse.up();
  report.buttonAfterBrush = await card.locator('button[aria-pressed]').last().getAttribute('aria-pressed');
  await context.close();
} finally {
  report.errors = errors;
  report.passed =
    !errors.length &&
    report.identical?.total >= 98 &&
    report.identicalAgain?.total >= 98 &&
    report.otherTarget?.total < report.identical?.total &&
    !report.smallTargets?.length &&
    report.overlayBefore?.mesh === false &&
    report.overlayShown?.mesh === true &&
    report.controlVsBefore?.max === 0 &&
    report.shownVsBefore?.changedPixels > 0 &&
    report.hiddenVsBefore?.max === 0 &&
    report.overlayHidden?.mesh === false &&
    report.overlayBeforeBrush?.flag === true &&
    report.overlayAfterBrush?.flag === false &&
    report.overlayAfterBrush?.mesh === false;
  await writeFile(`${out}/${engine}-report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
if (!report.passed) process.exitCode = 1;
