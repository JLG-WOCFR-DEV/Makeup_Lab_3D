// Banc d'OP-14 sans écran : cartes contre mèches une par une, en nombres seulement (aucune image écrite).
// Prérequis : serveur Vite du studio via Portly (PROOF_URL) et mèches locales de scripts/prepare-epic-strands.mjs.
// PART=coverage|timing|flicker|crown…, STYLE=long-straight, STYLES=bob,pixie pour PART=crown.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.env.PROOF_URL ?? 'http://127.0.0.1:5194',
  style = process.env.STYLE ?? 'long-straight',
  parts = (process.env.PART ?? 'coverage,timing,flicker').split(',');
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const errors = [];
page.on(
  'response',
  r => r.status() >= 400 && !r.url().endsWith('favicon.ico') && errors.push(`${r.status()} ${r.url()}`),
);
page.on('pageerror', error => errors.push(String(error.message).slice(0, 300)));
page.on(
  'console',
  message =>
    message.type() === 'error' &&
    !message.text().startsWith('Failed to load') &&
    errors.push(message.text().slice(0, 400)),
);
const line = (name, value) =>
  console.log(
    name,
    JSON.stringify(value, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)),
  );
try {
  await page.goto(`${base}/@fs${process.cwd()}/scripts/hair-strands-proof.html`);
  await page.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
  await page.evaluate(async id => {
    await window.__strands.ready;
    await window.__strands.show({ mode: 'strands', style: id });
  }, style);
  line(
    'mèches',
    await page.evaluate(() => {
      return window.__strands.build;
    }),
  );
  if (parts.includes('coverage'))
    for (const row of await page.evaluate(() =>
      window.__strands.coverage(['face', 'three', 'profile', 'back', 'top50', 'top75', 'close']),
    ))
      line('couverture', row);
  // Dessus de la tête, coupe par coupe : part de cuir chevelu visible, cartes contre mèches.
  if (parts.includes('crown'))
    for (const id of (process.env.STYLES ?? style).split(','))
      for (const thickness of (process.env.THICKNESS ?? '1').split(',').map(Number)) {
        const rows = await page.evaluate(
          async ([s, t]) => {
            await window.__strands.show({ mode: 'strands', style: s, thickness: t });
            return window.__strands.coverage(['top75', 'top50', 'back'], true);
          },
          [id, thickness],
        );
        line(
          `dessus ${id} × ${thickness}`,
          Object.fromEntries(rows.map(r => [r.view, [r.scalpVisible.cards, r.scalpVisible.strands, r.overlap]])),
        );
      }
  if (parts.includes('timing')) {
    const variants = [
      { mode: 'cards' },
      { mode: 'strands', count: 5000 },
      { mode: 'strands', count: 10000 },
      { mode: 'strands', count: 20000 },
    ];
    for (const name of ['three', 'close']) {
      const rows = await page.evaluate(
        async ([v, n]) => {
          window.__strands.view(n);
          return window.__strands.timing(v);
        },
        [variants, name],
      );
      for (const row of rows) line(`coût ${name}`, row);
    }
    const rows = await page.evaluate(v => window.__strands.timing(v, { shadow: true, blocks: 2 }), variants);
    for (const row of rows) line('coût ombre refaite', row);
  }
  // Coupes entre elles, en mèches, dans la même session : COMPARE=ponytail,atelier-ponytail
  if (parts.includes('styles')) {
    const variants = (process.env.COMPARE ?? 'ponytail,atelier-ponytail')
      .split(',')
      .map(id => ({ mode: 'strands', style: id }));
    for (const name of ['three', 'close', 'full'])
      for (const row of await page.evaluate(
        ([v, n]) => (window.__strands.view(n), window.__strands.timing(v)),
        [variants, name],
      ))
        line(`coupes ${name}`, row);
  }
  // Ombres des vraies mèches : STYLE, lecture v14 contre strand-shadow-v1, dans la même session.
  if (parts.includes('shadow'))
    for (const name of ['three', 'close'])
      for (const row of await page.evaluate(
        async ([n, s]) => {
          const lab = window.__strands;
          await lab.show({ mode: 'strands', style: s });
          lab.view(n);
          return lab.timing([false, true], {}, lab.shadows);
        },
        [name, process.env.STYLE ?? 'atelier-ponytail'],
      ))
        line(`ombres ${name}`, row);
  if (parts.includes('floor'))
    for (const name of ['three', 'close'])
      line(
        `plancher ${name}`,
        await page.evaluate(n => window.__strands.flicker(n, ['cards', 'strands'], 0.15, 12, [900, 900], 3), name),
      );
  if (parts.includes('flicker'))
    for (const name of ['three', 'close'])
      line(`scintillement ${name}`, await page.evaluate(n => window.__strands.flicker(n), name));
  // D'où vient le scintillement : sans ombre profonde, sans variation par mèche, reflets larges.
  if (parts.includes('causes'))
    for (const cause of ['rien', 'ombre', 'meches', 'reflets', 'teinte'])
      line(
        `sans ${cause}`,
        await page.evaluate(async c => {
          const lab = window.__strands,
            { internal } = lab;
          internal.hairShadow.bypass = c === 'ombre';
          lab.override({
            hairRoughness: c === 'reflets' ? 0.55 : 0.36,
            hairShading: c === 'meches' ? 'hair-shading-v10' : 'hair-shading-v17',
            hairTint: c === 'teinte' ? 'black' : 'brown',
          });
          const out = await lab.flicker('three', ['cards', 'strands'], 0.15, 12);
          internal.hairShadow.bypass = false;
          return out;
        }, cause),
      );
  // Balayage largeur réelle (mm) et largeur minimale à l'écran (pixels) : couverture et scintillement.
  if (parts.includes('sweep'))
    for (const width of (process.env.THICKNESS ?? '1,1.5').split(',').map(Number))
      for (const least of (process.env.PIXELS ?? '0.75,1,1.5').split(',').map(Number))
        line(
          `épaisseur × ${width}, ${least} px`,
          await page.evaluate(
            async ([w, p]) => {
              const lab = window.__strands;
              lab.strandMinPixels.value = p;
              await lab.show({ mode: 'strands', thickness: w });
              const rows = await lab.coverage(['face', 'top75']);
              return {
                cuirVisible: rows.map(r => r.scalpVisible.strands),
                recouvrement: rows.map(r => r.overlap),
                scintillement: (await lab.flicker('three', ['strands'])).strands,
              };
            },
            [width, least],
          ),
        );
  // Carré court : sous-couche du dessus retirée puis affichée (FACE=makeup-neutral|aera).
  if (parts.includes('bob')) {
    const { rest, motion, cost, ...info } = await page.evaluate(
      f => window.__strands.bob(f),
      process.env.FACE ?? 'makeup-neutral',
    );
    line('carré', info);
    for (const row of rest) line('repos', row);
    for (const row of motion) line('flexion', row);
    for (const row of cost) line('coût', row);
  }
  // Page à manipuler : boutons, tailles des cibles, image redemandée après chaque choix.
  if (parts.includes('page')) {
    await page.setViewportSize({ width: 1280, height: 800 });
    const seen = [];
    for (const mode of ['cards', 'strands']) {
      await page.click(`[data-mode=${mode}]`);
      await page.waitForFunction(m => document.querySelector(`[data-mode=${m}]`).ariaPressed === 'true', mode);
      await page.waitForTimeout(600);
      seen.push(await page.evaluate(() => document.querySelector('#status').textContent));
    }
    await page.selectOption('[name=style]', 'pixie');
    await page.selectOption('[name=light]', 'backlight');
    await page.selectOption('[name=count]', '10000');
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('10'), null, {
      timeout: 20_000,
    });
    seen.push(await page.evaluate(() => document.querySelector('#status').textContent));
    line('page', {
      seen,
      ...(await page.evaluate(() => {
        const box = document.querySelector('form').getBoundingClientRect(),
          targets = [...document.querySelectorAll('button, select, label')].map(e => e.getBoundingClientRect().height);
        return {
          form: [box.left, box.top, box.right, box.bottom].map(Math.round),
          smallest: Math.min(...targets),
          strands: window.__strands.internal.scene.getObjectsByProperty('name', 'hair-strands-v1').length,
        };
      })),
    });
  }
} catch (error) {
  errors.push(String(error.message).slice(0, 500));
}
line('erreurs', [...new Set(errors)].slice(0, 6));
await browser.close();
process.exit(errors.length ? 1 : 0);
