// Modèles de maquillage : applique chaque recette de scripts/look-templates.json dans le vrai studio, par gestes de pointeur,
// puis note ce qui s'est déposé, ce qui a été refusé et une capture. Profil Chrome vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const root = resolve('.'), out = resolve('output/look-templates'), url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
const recipes = JSON.parse(await readFile(resolve('scripts/look-templates.json'), 'utf8'));
const only = process.env.TEMPLATES?.split(','), face = process.env.FACE;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const report = { face: face ?? 'makeup-neutral', templates: [] };
try {
  for (const template of recipes.templates.filter(t => !only || only.includes(t.id))) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    if (face) await context.addInitScript(id => localStorage.setItem('makeup-lab.face.v1', id), face);
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url);
    const ready = () => page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive, null, { timeout: 180000 });
    await ready(); await page.waitForTimeout(2500);
    const box = await page.locator('.stage canvas').first().boundingBox();
    const clip = { x: box.x + box.width / 2 - 230, y: box.y + box.height / 2 - 250, width: 460, height: 500 };
    await page.mouse.move(box.x + 30, box.y + 300); await page.waitForTimeout(300);
    if (template === recipes.templates[0] || only) await page.screenshot({ path: `${out}/0-nu${face ? '-' + face : ''}.png`, clip });
    const entry = { id: template.id, label: template.label, steps: [] };
    for (const step of template.steps) {
      const log = { product: step.product, tool: step.tool, zones: step.zones.join(' + ') };
      // Le produit rejoint l'étude comme par les collections, avec son pinceau recommandé.
      const added = await page.evaluate(async ({ id, root, tool, radius }) => {
        const lab = window.__makeupLab, catalog = await import(`/@fs${root}/packages/domain/src/catalog.ts`), application = await import(`/@fs${root}/packages/domain/src/skin-application.ts`), presets = await import('/src/brush-presets.ts');
        const source = catalog.catalogEntry(id); if (!source) return { error: 'absent du catalogue' };
        const product = application.skinApplicationProduct(source.product);
        try { if (!lab.getProducts().some(item => item.id === product.id)) await lab.addProduct(product); } catch (error) { return { error: String(error.message ?? error) }; }
        const brush = presets.productBrushOptions(product);
        lab.setOptions({ ...lab.options, ...brush, productId: product.id, tool, radius, before: false, view: 'material', brushUnlimited: true });
        return { id: product.id, brush: brush.brush, regions: product.allowedRegions.length };
      }, { id: step.product, root, tool: step.tool, radius: step.radius });
      if (added.error) { log.refused = added.error; entry.steps.push(log); continue; }
      log.brush = added.brush;
      const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
      const messages = new Set();
      for (let coat = 0; coat < step.coats; coat++) for (const name of step.zones) {
        const zone = recipes.zones[name];
        for (const path of zone.mirror ? [...zone.paths, ...zone.paths.map(points => points.map(([u, v]) => [1 - u, v]))] : zone.paths) {
          const points = await page.evaluate(path => path.map(([u, v]) => window.__makeupLab.screenPoint({ u, v })), path);
          if (points.some(point => !point)) { messages.add('point hors écran'); continue; }
          await page.mouse.move(points[0].x, points[0].y); await page.mouse.down();
          for (let i = 1; i < points.length; i++) for (let k = 1; k <= 14; k++) { await page.mouse.move(points[i - 1].x + (points[i].x - points[i - 1].x) * k / 14, points[i - 1].y + (points[i].y - points[i - 1].y) * k / 14); await page.waitForTimeout(7); }
          const state = await page.evaluate(() => { const s = window.__makeupLab.diagnostics(); return s.hover && !s.hover.allowed ? `refus : ${s.region}` : null; });
          if (state) messages.add(state);
          await page.mouse.up(); await page.waitForTimeout(120);
        }
      }
      await ready();
      Object.assign(log, await page.evaluate(n => { const l = window.__makeupLab.exportLook(), strokes = l.strokes.slice(n); return { strokes: strokes.length, regions: [...new Set(strokes.map(s => l.layers.find(x => x.id === s.layerId).region))], grooming: strokes.some(s => s.grooming) || undefined }; }, before));
      if (messages.size) log.messages = [...messages];
      entry.steps.push(log);
    }
    await page.mouse.move(box.x + 30, box.y + 300); await page.waitForTimeout(1500);
    const suffix = face ? `-${face}` : '';
    await page.screenshot({ path: `${out}/${template.id}${suffix}.png`, clip });
    const look = await page.evaluate(() => window.__makeupLab.exportLook());
    await writeFile(`${out}/${template.id}${suffix}.look.json`, JSON.stringify(look));
    Object.assign(entry, { totalStrokes: look.strokes.length, layers: look.layers.length, products: look.products.length, schema: look.schemaVersion, errors });
    report.templates.push(entry);
    await context.close();
  }
} finally { await writeFile(`${out}/report${face ? '-' + face : ''}.json`, JSON.stringify(report, null, 2)); await browser.close(); }
for (const t of report.templates) { console.log(`\n== ${t.label} : ${t.totalStrokes} gestes, ${t.layers} calques, ${t.products} produits ${t.errors?.length ? 'ERREURS ' + t.errors.join(' | ') : ''}`); for (const s of t.steps) console.log(`  ${s.product} [${s.tool}${s.brush ? ', ' + s.brush : ''}] ${s.zones} → ${s.refused ? 'REFUSÉ : ' + s.refused : `${s.strokes} gestes sur ${s.regions.join(', ') || 'rien'}`}${s.messages ? ' · ' + s.messages.join(' ; ') : ''}`); }
