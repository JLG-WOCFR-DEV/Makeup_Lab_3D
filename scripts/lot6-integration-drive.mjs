// Lot 6 — parcours combiné après fusion des quatre branches, sur une étude NEUVE créée par le studio (v0.24, peau dépliée) :
// peindre au pointeur → remplacer la teinte du produit posé → annuler / rétablir → frise d'historique → archive .makeup →
// rechargement de la page puis réouverture de l'archive. Trois moteurs (PROOF_PROFILE=gpu|cpu|webgl pour un seul).
// Prérequis : serveur Vite de ce worktree via Portly (PROOF_URL ; les modules du domaine sont importés par /@fs).
// Profils Chrome jetables, aucun accès à l'étude IndexedDB de l'utilisateur ; PROOF_OUT est ignoré par Git.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = process.env.PROOF_OUT ?? 'output/lot6-integration';
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5486/';
const profiles = [
  { name: 'gpu', query: '' },
  { name: 'cpu', query: '&paint=cpu' },
  { name: 'webgl', query: '&backend=webgl' },
];
const selected = profiles.filter(
  profile => !process.env.PROOF_PROFILE || process.env.PROOF_PROFILE.split(',').includes(profile.name),
);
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
let failed = false;

async function open(context, query) {
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text().slice(0, 300));
  });
  await page.goto(`${url}?step=makeup${query}`);
  await page.waitForFunction(
    () => {
      const lab = window.__makeupLab;
      return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
    },
    null,
    { timeout: 300_000 },
  );
  assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);
  await page.evaluate(() => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    window.__lot6 = {
      wait,
      calm: async () => {
        const lab = window.__makeupLab;
        for (
          let i = 0;
          i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders || lab.diagnostics().gpuInspectionPending);
          i++
        )
          await wait(20);
      },
      fields: async () => {
        const { checkpoint } = await window.__makeupLab.captureProject();
        const hash = async data =>
          [
            ...new Uint8Array(
              await crypto.subtle.digest('SHA-256', new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
            ),
          ]
            .slice(0, 12)
            .map(n => n.toString(16).padStart(2, '0'))
            .join('');
        return {
          scalar: await hash(checkpoint.scalar),
          material: await hash(checkpoint.material),
          brush: checkpoint.brush ? await hash(checkpoint.brush.values) : null,
          tick: checkpoint.tick,
        };
      },
    };
  });
  return { page, errors };
}
const calm = page => page.evaluate(() => window.__lot6.calm());
const fields = page => page.evaluate(() => window.__lot6.fields());
const exported = page => page.evaluate(() => window.__makeupLab.exportLook());

try {
  for (const { name, query } of selected) {
    const started = Date.now(),
      result = (report[name] = {});
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      const { page, errors } = await open(context, query);
      // 1. Étude neuve créée par le studio : v0.24, journal de teintes vide, UV de peinture corrigé.
      const fresh = await exported(page);
      result.fresh = {
        schemaVersion: fresh.schemaVersion,
        shadeSwaps: fresh.shadeSwaps?.length,
        paintMapping: await page.evaluate(() => window.__makeupLab.snapshot.paintMapping),
      };
      assert.equal(fresh.schemaVersion, '0.24.0');
      assert.deepEqual(fresh.shadeSwaps, []);
      assert.deepEqual(fresh.paintMapping, { model: 'skin-uv1-repair-v1' });
      assert.equal(fresh.strokes.length, 0);

      // 2. Peindre au pointeur réel (souris CDP) : blush sur la joue, deux glissers.
      const blush = await page.evaluate(async root => {
        const domain = await import(`${root}/packages/domain/src/index.ts`),
          lab = window.__makeupLab;
        const product = domain.skinApplicationProduct(domain.catalogEntry('blush-rose').product);
        if (!lab.exportLook().products.some(entry => entry.id === product.id)) await lab.addProduct(product);
        await window.__lot6.calm();
        lab.setOptions({
          ...lab.options,
          productId: product.id,
          tool: 'deposit',
          before: false,
          view: 'material',
          radius: 0.03,
          pressure: 0.8,
        });
        lab.view('front');
        await window.__lot6.wait(600);
        return product.id;
      }, root);
      await calm(page);
      for (const [u0, v] of [
        [0.26, 0.47],
        [0.27, 0.5],
      ]) {
        const points = await page.evaluate(
          ({ u0, v }) =>
            Array.from({ length: 8 }, (_, i) =>
              window.__makeupLab.screenPoint({ u: u0 + i * 0.006, v }, 'skin'),
            ).filter(Boolean),
          { u0, v },
        );
        assert.ok(points.length >= 6, `points écran ${points.length}`);
        await page.mouse.move(points[0].x, points[0].y);
        await page.waitForTimeout(120);
        await page.mouse.down();
        for (const point of points.slice(1)) {
          await page.mouse.move(point.x, point.y, { steps: 3 });
          await page.waitForTimeout(30);
        }
        await page.mouse.up();
        await calm(page);
      }
      await page.waitForFunction(() => window.__makeupLab.exportLook().strokes.length >= 2, null, { timeout: 120_000 });
      await calm(page);
      // La peinture en direct ne donne pas les bits du rejeu : la référence est le rejeu complet du journal peint.
      await page.evaluate(async () => {
        await window.__makeupLab.load(window.__makeupLab.exportLook());
        await window.__lot6.calm();
      });
      const painted = await exported(page),
        before = await fields(page);
      assert.equal(painted.schemaVersion, '0.24.0');
      result.painted = {
        strokes: painted.strokes.length,
        layers: painted.layers.filter(layer => layer.productId === blush).map(layer => layer.region),
      };

      // 3. Remplacer la teinte posée : la version reste v0.24, le mapping est gardé.
      const target = await page.evaluate(
        async ({ root, blush }) => {
          const domain = await import(`${root}/packages/domain/src/index.ts`),
            lab = window.__makeupLab;
          const current = lab.exportLook().products.find(product => product.id === blush);
          const entry = ['blush-peche', 'blush-prune']
            .map(id => domain.catalogEntry(id))
            .find(entry => entry && !domain.shadeSwapRefusal(current, domain.skinApplicationProduct(entry.product)));
          await lab.swapShade(blush, entry.product);
          await window.__lot6.calm();
          return { label: entry.product.label, id: domain.skinApplicationProduct(entry.product).id };
        },
        { root, blush },
      );
      const swappedLook = await exported(page),
        swapped = await fields(page);
      assert.equal(swappedLook.schemaVersion, '0.24.0');
      assert.equal(swappedLook.shadeSwaps.length, 1);
      assert.deepEqual(swappedLook.paintMapping, { model: 'skin-uv1-repair-v1' });
      assert.ok(swappedLook.products.some(product => product.id === target.id));
      assert.deepEqual(
        swappedLook.strokes.map(stroke => stroke.samples),
        painted.strokes.map(stroke => stroke.samples),
      );
      assert.notEqual(swapped.material, before.material, 'la matière change avec la teinte');
      assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.paintMapping), 'applied');
      result.swap = { to: target.id, version: swappedLook.schemaVersion };

      // 4. Annuler revient exactement à l'état peint, rétablir redonne la nouvelle teinte.
      await page.getByRole('button', { name: 'Annuler la dernière action' }).click();
      await page.waitForFunction(blush => window.__makeupLab.exportLook().products.some(p => p.id === blush), blush, {
        timeout: 120_000,
      });
      await calm(page);
      const undoneLook = await exported(page);
      assert.equal(undoneLook.schemaVersion, '0.24.0');
      assert.deepEqual(undoneLook.shadeSwaps, []);
      assert.deepEqual({ ...undoneLook, title: '' }, { ...painted, title: '' });
      assert.deepEqual(await fields(page), before, 'annuler au bit près');
      await page.getByRole('button', { name: 'Rétablir la dernière action' }).click();
      await page.waitForFunction(id => window.__makeupLab.exportLook().products.some(p => p.id === id), target.id, {
        timeout: 120_000,
      });
      await calm(page);
      assert.deepEqual(await exported(page), swappedLook);
      assert.deepEqual(await fields(page), swapped, 'rétablir au bit près');
      result.history = { undoExact: true, redoExact: true };

      // 5. Frise d'historique chargée à la demande : vignettes sans toucher à l'étude, point courant = la teinte remplacée.
      const lazyBefore = await page.evaluate(() =>
        performance.getEntriesByType('resource').some(entry => entry.name.includes('HistoryTimeline')),
      );
      await page.getByRole('button', { name: 'Historique visuel' }).click();
      const panel = page.locator('#history-timeline');
      await panel.waitFor();
      const buttons = panel.locator('.history-points button');
      await page.waitForFunction(
        () => {
          const n = document.querySelectorAll('#history-timeline .history-points button').length;
          return n > 0 && document.querySelectorAll('#history-timeline .history-thumb img').length === n;
        },
        null,
        { timeout: 300_000 },
      );
      const labels = await buttons.evaluateAll(list => list.map(button => button.getAttribute('aria-label')));
      assert.ok(labels.length >= 2, JSON.stringify(labels));
      assert.match(labels.at(-1), /état actuel/);
      assert.deepEqual(await exported(page), swappedLook);
      assert.deepEqual(await fields(page), swapped);
      const layout = await page.evaluate(() => {
        const box = document.querySelector('#history-timeline').getBoundingClientRect();
        return { left: box.left, right: box.right, width: innerWidth, scroll: document.documentElement.scrollWidth };
      });
      assert.ok(
        layout.left >= 0 && layout.right <= layout.width && layout.scroll <= layout.width,
        JSON.stringify(layout),
      );
      await panel.screenshot({ path: `${output}/${name}-frise.png` });
      await page.getByRole('button', { name: 'Historique visuel' }).click();
      result.timeline = { lazyBefore, points: labels.length, labels };

      // 6. Archive .makeup puis rechargement de la page (nouvelle étude v0.24) et réouverture.
      const archive = await page.evaluate(async root => {
        const io = await import(`${root}/packages/project-io/src/archive.ts`);
        const bytes = await io.encodeProject(await window.__makeupLab.captureProject());
        let text = '';
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { b64: btoa(text), bytes: bytes.length };
      }, root);
      await page.reload();
      await page.waitForFunction(
        () => {
          const lab = window.__makeupLab;
          return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
        },
        null,
        { timeout: 300_000 },
      );
      await page.evaluate(() => {
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        window.__lot6 = {
          wait,
          calm: async () => {
            const lab = window.__makeupLab;
            for (
              let i = 0;
              i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders || lab.diagnostics().gpuInspectionPending);
              i++
            )
              await wait(20);
          },
        };
      });
      assert.equal((await exported(page)).schemaVersion, '0.24.0');
      const reopened = await page.evaluate(
        async ({ root, b64 }) => {
          const io = await import(`${root}/packages/project-io/src/archive.ts`),
            lab = window.__makeupLab;
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)),
            opened = await io.openProject(bytes);
          await window.__lot6.calm();
          await lab.loadProject(opened);
          await window.__lot6.calm();
          return { version: opened.look.schemaVersion, paintMapping: lab.snapshot.paintMapping };
        },
        { root, b64: archive.b64 },
      );
      await page.evaluate(() => {
        window.__lot6.fields = async () => {
          const { checkpoint } = await window.__makeupLab.captureProject();
          const hash = async data =>
            [
              ...new Uint8Array(
                await crypto.subtle.digest('SHA-256', new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
              ),
            ]
              .slice(0, 12)
              .map(n => n.toString(16).padStart(2, '0'))
              .join('');
          return {
            scalar: await hash(checkpoint.scalar),
            material: await hash(checkpoint.material),
            brush: checkpoint.brush ? await hash(checkpoint.brush.values) : null,
            tick: checkpoint.tick,
          };
        };
      });
      assert.equal(reopened.version, '0.24.0');
      assert.equal(reopened.paintMapping, 'applied');
      const reopenedLook = await exported(page);
      assert.deepEqual({ ...reopenedLook, title: '' }, { ...swappedLook, title: '' });
      assert.deepEqual(await fields(page), swapped, 'archive au bit près');
      // Rejeu complet du journal rouvert, puis annulation du remplacement après réouverture.
      await page.evaluate(async () => {
        await window.__makeupLab.load(window.__makeupLab.exportLook());
        await window.__lot6.calm();
      });
      const replayed = await fields(page);
      result.archive = {
        bytes: archive.bytes,
        version: reopened.version,
        fullReplayExact: replayed.material === swapped.material && replayed.scalar === swapped.scalar,
      };
      await page.evaluate(async () => {
        await window.__lot6.calm();
        await window.__makeupLab.undo();
        await window.__lot6.calm();
      });
      const afterUndo = await exported(page);
      assert.deepEqual(afterUndo.shadeSwaps, []);
      assert.ok(afterUndo.products.some(product => product.id === blush));
      assert.deepEqual(await fields(page), before, 'annuler après réouverture au bit près');
      result.archive.undoAfterReopen = true;
      assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);
      assert.deepEqual(errors, []);
      result.backend = await page.evaluate(() => window.__makeupLab.diagnostics().backend);
      result.passed = true;
    } catch (error) {
      result.failure = String(error?.stack ?? error).slice(0, 1200);
      failed = true;
    } finally {
      result.seconds = Math.round((Date.now() - started) / 100) / 10;
      await context.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(`${output}/rapport.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = failed ? 1 : 0;
}
