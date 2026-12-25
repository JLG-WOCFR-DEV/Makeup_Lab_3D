// Lot 5.3 : essayage photo de bout en bout. La « photo » est un rendu du studio lui-même (visage nu, de face),
// enregistrée dans output/ : aucun portrait réel, aucune photo envoyée. Bundle figé servi par Portly, profils jetables.
// Usage : node scripts/photo-tryon-drive.mjs http://127.0.0.1:5252/ [visage…]
// PHOTO_OPTIONS='{"lighting":"rembrandt"}' règle l'éclairage de la photo ; l'essayage est rendu en photo-tryon-v2 (case cochée)
// puis en v1 (case décochée), avec l'écart de luminance moyen par moitié de visage.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.argv[2] ?? 'http://127.0.0.1:5252/',
  faces = process.argv.slice(3).length ? process.argv.slice(3) : ['makeup-neutral', 'zuri'];
const out = process.env.OUT ?? 'output/lot5-photo';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const errors = [],
  report = {};
const page = async (query, face) => {
  const p = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: false })
  ).newPage();
  p.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300));
  });
  if (face) await p.addInitScript(face => localStorage.setItem('makeup-lab.face.v1', face), face);
  await p.goto(new URL(query, base).href);
  await p.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving && !window.__makeupLab.snapshot.busy,
    null,
    {
      timeout: 240000,
    },
  );
  return p;
};
try {
  for (const face of faces) {
    // 1. Photo synthétique : visage nu, sans cheveux, de face, cadrage portrait.
    const shot = await page('?step=face', face);
    await shot.evaluate(
      extra => {
        const lab = window.__makeupLab;
        lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, tool: 'orbit', ...extra });
        lab.view('front');
      },
      JSON.parse(process.env.PHOTO_OPTIONS ?? '{}'),
    );
    await shot.waitForTimeout(4000);
    const photo = `${out}/photo-${face}.png`;
    await shot.locator('.stage canvas').first().screenshot({ path: photo });
    await shot.context().close();
    // 2. Essayage du soft glam sur cette photo.
    const tryon = await page('?step=styles&example=soft-glam', face);
    await tryon.waitForFunction(() => window.__makeupLab.exportLook().strokes.length > 100, null, { timeout: 240000 });
    await tryon.waitForFunction(() => window.__makeupLab.canMutate(), null, { timeout: 240000 });
    await tryon.getByRole('button', { name: /^(Essayer|Photo)$/ }).click();
    const started = Date.now();
    await tryon.locator('.photo-tryon input[type=file]').setInputFiles(photo);
    await tryon.waitForFunction(
      () =>
        /posé|absent|visage|Plusieurs/.test(document.querySelector('.photo-tryon [role=status]')?.textContent ?? '') &&
        !/Analyse|Pose du/.test(document.querySelector('.photo-tryon [role=status]')?.textContent ?? ''),
      null,
      { timeout: 180000 },
    );
    const status = await tryon.locator('.photo-tryon [role=status]').textContent();
    const diff = await tryon.evaluate(() => {
      const canvas = document.querySelector('.photo-tryon-canvas');
      if (!canvas || canvas.hidden) return null;
      const after = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return { width: canvas.width, height: canvas.height, after };
    });
    let changed = null;
    // Écart de luminance moyen (après − avant) sur les pixels modifiés, moitié gauche / droite de l'image.
    const halves = async () =>
      tryon.evaluate(() => {
        const c = document.querySelector('.photo-tryon-canvas'),
          ctx = c.getContext('2d'),
          after = ctx.getImageData(0, 0, c.width, c.height).data;
        return { width: c.width, after: Array.from(after) };
      });
    const compare = (before, after, width) => {
      const side = [
        { sum: 0, n: 0 },
        { sum: 0, n: 0 },
      ];
      let pixels = 0,
        maxDelta = 0;
      for (let i = 0; i < before.length; i += 4) {
        const d = Math.max(
          Math.abs(before[i] - after[i]),
          Math.abs(before[i + 1] - after[i + 1]),
          Math.abs(before[i + 2] - after[i + 2]),
        );
        if (!d) continue;
        pixels++;
        maxDelta = Math.max(maxDelta, d);
        const s = side[(i / 4) % width < width / 2 ? 0 : 1],
          y = c => 0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2];
        s.sum += y(after) - y(before);
        s.n++;
      }
      return {
        pixels,
        maxDelta,
        gauche: +(side[0].sum / Math.max(1, side[0].n)).toFixed(2),
        droite: +(side[1].sum / Math.max(1, side[1].n)).toFixed(2),
      };
    };
    if (diff) {
      await tryon.locator('.photo-tryon-canvas').screenshot({ path: `${out}/essayage-${face}.png` });
      const v2 = await halves();
      await tryon.getByRole('button', { name: 'Avant', exact: true }).click();
      const before = await tryon.evaluate(() => {
        const c = document.querySelector('.photo-tryon-canvas');
        return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
      });
      changed = { v2: compare(before, v2.after, v2.width) };
      const adapt = tryon.getByLabel('Adapter à la lumière de la photo');
      if (await adapt.count()) {
        // Revenir à la vue maquillée avant de changer de modèle : « Avant » force déjà un rafraîchissement.
        await tryon.getByRole('button', { name: 'Voir le maquillage' }).click();
        await adapt.uncheck();
        await tryon.waitForTimeout(500);
        await tryon.locator('.photo-tryon-canvas').screenshot({ path: `${out}/essayage-${face}-v1.png` });
        const v1 = await halves();
        if (!compare(v2.after, v1.after, v1.width).pixels)
          throw new Error('Le canevas ne reflète pas le changement de modèle.');
        await adapt.check();
        await tryon.getByText(/^Lumière estimée simplement/).waitFor();
        const restored = await halves();
        if (compare(v2.after, restored.after, v2.width).pixels)
          throw new Error('La réactivation ne restaure pas le rendu initial.');
        changed.v1 = compare(before, v1.after, v1.width);
      }
    }
    report[face] = {
      status,
      durationMs: Date.now() - started,
      size: diff && `${diff.width}×${diff.height}`,
      changed,
      strokes: await tryon.evaluate(() => window.__makeupLab.exportLook().strokes.length),
      note: await tryon.locator('.photo-tryon p.microcopy').last().textContent(),
    };
    await tryon.context().close();
  }
} catch (e) {
  report.échec = String(e).slice(0, 400);
}
report.erreurs = errors;
console.log(JSON.stringify(report, null, 1));
await browser.close();
