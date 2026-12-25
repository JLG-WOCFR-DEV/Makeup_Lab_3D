// Relecture différée des champs : pendant un appui de teint, aucune relecture complète ; au calme, les totaux sont à jour ;
// un changement de mascara ou de gel relit immédiatement, même pendant un appui. Profil vierge, sans IndexedDB.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const b = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(process.argv[2]);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 240000 },
  );
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: /^Face$/ }).click();
  await page.waitForTimeout(1500);
  const state = () =>
    page.evaluate(() => {
      const l = window.__makeupLab,
        d = l.diagnostics();
      return {
        full: window.__full ?? 0,
        coating: window.__coat ?? 0,
        pending: d.gpuInspectionPending,
        same: d.paintRevision === d.inspectedPaintRevision,
        pigment: d.materialTotals.pigment,
        groomLook: !!l.look.strokes.some(s => s.grooming),
        playing: d.simulationPlaying,
      };
    });
  await page.evaluate(() => {
    const l = window.__makeupLab,
      g = l.gpu,
      f = g.readbackMaterial.bind(g);
    g.readbackMaterial = () => {
      window.__full = (window.__full ?? 0) + 1;
      return f();
    };
    const s = l.surface,
      c = s.setGroomCoating.bind(s);
    s.setGroomCoating = x => {
      window.__coat = (window.__coat ?? 0) + 1;
      return c(x);
    };
  });
  const box = await page.locator('.stage').boundingBox(),
    x = box.x + box.width / 2 - 60,
    y = box.y + box.height / 2 + 40,
    out = { before: await state() };
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 0; i < 90; i++) {
    await page.mouse.move(x - i / 3, y + Math.sin(i / 6) * 8);
    await page.waitForTimeout(12);
  }
  out.pressed = await state();
  await page.evaluate(() => {
    const l = window.__makeupLab,
      p = l.look.products.find(p => p.surfaceCosmetic?.kind === 'mascara' || p.browCosmetic?.kind === 'gel');
    window.__fibre = p?.id ?? null;
    if (p) l.markPaintChanged(p);
  });
  await page.waitForTimeout(900);
  out.fibrePressed = { product: await page.evaluate(() => window.__fibre), ...(await state()) };
  await page.mouse.up();
  await page.waitForTimeout(2500);
  out.released = await state();
  await page.mouse.move(x, y + 20);
  await page.mouse.down();
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(x - i / 3, y + 20);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
  await page.waitForTimeout(3500);
  out.calm = await state();
  // Même état relu en entier : les totaux par tranches doivent être identiques au bit près.
  out.exact = await page.evaluate(async () => {
    const g = window.__makeupLab.gpu,
      a = await g.readTotals(
        () => true,
        () => Promise.resolve(),
        1 << 22,
      ),
      b = await g.readTotals(
        () => true,
        () => Promise.resolve(),
        99991,
      );
    return JSON.stringify(a) === JSON.stringify(b);
  });
  out.reduced = await page.evaluate(async () => {
    const lab = window.__makeupLab,
      { material } = await lab.gpu.readReducedTotals();
    return Object.keys(material).every(
      key => Math.abs(material[key] - lab.snapshot.materialTotals[key]) <= 1e-10 + Math.abs(material[key]) * 5e-7,
    );
  });
  out.errors = errors;
  console.log(JSON.stringify(out, null, 1));
} finally {
  await b.close();
}
