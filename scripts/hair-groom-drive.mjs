// Planche de contrôle d'une coiffure dessinée, sur tête grise sans maquillage ni texture de peau (accord du 23 décembre).
// GROOM=output/hair-groom/ponytail.bin (vide : mèches Epic de STYLE), VIEWS=left,…, OUT=…jpg, TINT=brown, LIGHT=ringlight,
// MODE=cards : la coupe en cartes au lieu de ses mèches.
// TWEAK : code d'essai exécuté dans la page avant la planche (`lab`)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const E = process.env,
  out = E.OUT ?? 'output/hair-groom/planche.jpg',
  names = (E.VIEWS ?? 'left,quarter,behind,front,hairline,nape').split(','),
  size = (E.SIZE ?? '640x640').split('x').map(Number);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    E.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 1400 }, deviceScaleFactor: 1 }),
  errors = [];
page.on('pageerror', error => errors.push(String(error.message).slice(0, 300)));
page.on(
  'console',
  m => m.type() === 'error' && !m.text().startsWith('Failed to load') && errors.push(m.text().slice(0, 400)),
);
try {
  await page.goto(`${E.PROOF_URL ?? 'http://127.0.0.1:5194'}/@fs${process.cwd()}/scripts/hair-strands-proof.html`);
  await page.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
  const image = await page.evaluate(
    async ([style, groom, tint, light, views, columns, dimensions, tweak, type, mode]) => {
      const lab = window.__strands;
      await lab.ready;
      lab.override({ hairTint: tint, lighting: light });
      await lab.show({ mode, style });
      if (groom) await lab.groom(groom);
      lab.grey();
      if (tweak) await new Function('lab', `return (async () => { ${tweak} })()`)(lab);
      return lab.sheet(views, columns, dimensions, type);
    },
    [
      E.STYLE ?? 'ponytail',
      E.GROOM === '' ? '' : `/@fs${process.cwd()}/${E.GROOM ?? 'output/hair-groom/ponytail.bin'}`,
      E.TINT ?? 'brown',
      E.LIGHT ?? 'softbox',
      names,
      Number(E.COLUMNS ?? 3),
      size,
      E.TWEAK ?? '',
      out.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
      E.MODE ?? 'strands',
    ],
  );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(image.split(',')[1], 'base64'));
} catch (error) {
  errors.push(String(error.message).slice(0, 500));
}
console.log(out, JSON.stringify([...new Set(errors)].slice(0, 6)));
await browser.close();
process.exit(errors.length ? 1 : 0);
