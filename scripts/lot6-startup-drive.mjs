// Démarrage (startup-early-brush-v1, lot OP-21), bureau 1440 × 900 puis mobile 390 × 844 : le pinceau est prêt avec le
// visage, une ligne nomme ce qui arrive encore, et tout sert déjà : étapes, teintes hors trousse, traits.
// PROFILE=desktop|mobile, PROOF_URL (voir studio-ui.mjs).
// La coiffure est retardée de HAIR_DELAY ms (route Playwright) pour que cette fenêtre soit observable sur un Mac rapide.
// Un second passage la fait échouer : le studio doit rester utilisable. Contextes jetables : aucune étude lue ni écrite.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { DESKTOP, MOBILE, STUDIO_URL, address, goToStep, launchStudio, profiles, shot } from './studio-ui.mjs';

const DELAY = Number(process.env.HAIR_DELAY ?? 6000),
  /** Attente admise entre le visage et le pinceau (critère proposé dans la feuille de route). */
  BRUSH_MS = 500;
const HAIR = /\/makeup-neutral\/hair\/.+\.glb(\.gzbin)?$/;
const out = 'output/lot6/startup';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, hairDelayMs: DELAY, runs: [] },
  errors = [];
const arrived = page =>
  page.waitForFunction(() => window.__makeupLab.canMutate() && !window.__makeupLab.arriving, null, {
    timeout: 120_000,
  });
/** Un trait à la souris sur la joue, visée par sa coordonnée ; rend le nombre d'appuis enregistrés. */
async function stroke(page) {
  const at = await page.evaluate(() =>
    [0.71, 0.74, 0.77].map(u => {
      const { x, y } = window.__makeupLab.screenPoint({ u, v: 0.46 }, 'skin');
      return { x, y };
    }),
  );
  await page.mouse.move(at[0].x, at[0].y);
  await page.mouse.down();
  for (const p of at.slice(1)) await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.mouse.up();
}
const presses = page => page.evaluate(() => window.__makeupLab.snapshot.presses);
try {
  for (const mobile of profiles()) {
    const context = await browser.newContext({ ...(mobile ? MOBILE : DESKTOP), reducedMotion: 'reduce' });
    await context.route(HAIR, async route => {
      await new Promise(resolve => setTimeout(resolve, DELAY));
      await route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(90_000);
    page.on('pageerror', e => errors.push(String(e)));
    // Journal des phases, relevé dans la page à chaque image.
    await page.addInitScript(() => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      const log = (window.__startupLog = []);
      const tick = () => {
        const lab = window.__makeupLab,
          s = lab?.snapshot;
        if (s) {
          const entry = {
            face: !!s.ready,
            // Prêt à peindre, ou un appui déjà accepté pendant que le produit se prépare : il paraît juste après.
            // Le temps jusqu'à la première couleur se mesure dans `early-brush-drive.mjs`.
            brush: lab.canMutate() || !!lab.layerJob,
            hair: (s.hairShown ?? 'none') !== 'none',
            // Une image figée posée sur le canevas cacherait le trait en cours.
            frozen: !!s.retainingFrame,
            line: document.querySelector('.stage-progress')?.textContent ?? '',
          };
          const { t: _, ...last } = log.at(-1) ?? {};
          if (JSON.stringify(entry) !== JSON.stringify(last)) log.push({ t: Math.round(performance.now()), ...entry });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(address('?step=lips'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__makeupLab?.canMutate());
    const line = page.locator('.stage-progress');
    await line.getByText(/^Coiffure.* en chemin, vous pouvez déjà peindre$/).waitFor();
    assert.equal(await line.evaluate(node => getComputedStyle(node).pointerEvents), 'none', 'la ligne laisse peindre');
    const run = { mobile, during: await line.innerText() };
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-preparation.png`);
    // Pendant l'arrivée : choisir une étape, puis une teinte qui n'est pas encore dans la trousse.
    await goToStep(page, 'Teint');
    const swatches = page.locator('#studio-inspector .collection-swatches button');
    await swatches.first().waitFor();
    const owned = await page.evaluate(() => window.__makeupLab.getProducts().map(p => p.label));
    const names = (await swatches.allInnerTexts()).map(text => text.split('\n')[0].trim());
    const index = names.findIndex(name => !owned.includes(name));
    assert.ok(index >= 0, 'une teinte hors trousse');
    assert.equal(await swatches.nth(index).isDisabled(), false, 'teintes choisissables pendant l’arrivée');
    await swatches.nth(index).click();
    await page.waitForFunction(label => {
      const s = window.__makeupLab;
      return s.getProducts().find(p => p.id === s.options.productId)?.label === label;
    }, names[index]);
    run.shade = names[index];
    if (!mobile) {
      // Puis un trait, posé tout de suite.
      const before = await presses(page);
      await stroke(page);
      await page.waitForFunction(n => window.__makeupLab.snapshot.presses === n + 1, before);
      run.paintedEarly = await page.evaluate(() => window.__makeupLab.arriving);
      assert.equal(run.paintedEarly, true, 'trait posé avant la coiffure');
    }
    await arrived(page);
    await line.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => window.__makeupLab.snapshot.hairShown),
      'bob',
      'la coiffure mémorisée paraît',
    );
    if (!mobile) assert.equal(await presses(page), 1, 'le trait reste, seul');
    run.log = await page.evaluate(() => window.__startupLog);
    const first = test => run.log.find(test)?.t;
    run.faceMs = first(entry => entry.face);
    run.brushMs = first(entry => entry.brush);
    run.hairMs = first(entry => entry.hair);
    assert.ok(run.brushMs - run.faceMs <= BRUSH_MS, `pinceau ${run.brushMs - run.faceMs} ms après le visage`);
    assert.ok(run.hairMs - run.brushMs >= DELAY * 0.5, 'fenêtre d’arrivée observée');
    assert.ok(!run.log.some(entry => entry.t > run.brushMs && entry.frozen), 'aucune image figée après le pinceau');
    await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-pret.png`);
    report.runs.push(run);
    console.log(
      JSON.stringify({
        mobile,
        visage: run.faceMs,
        pinceau: run.brushMs,
        coiffure: run.hairMs,
        teinte: run.shade,
        ligne: run.during,
      }),
    );
    await context.close();
    if (mobile) continue;
    // Coiffure introuvable : le visage se maquille, la ligne disparaît, l'erreur est dite dans l'étape Cheveux.
    const broken = await browser.newContext({ ...DESKTOP, reducedMotion: 'reduce' });
    await broken.route(/\/makeup-neutral\/hair\/bob.*\.glb(\.gzbin)?$/, route => route.abort());
    const bare = await broken.newPage();
    bare.on('pageerror', e => errors.push(String(e)));
    await bare.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
    await bare.goto(address('?step=makeup'), { waitUntil: 'domcontentloaded' });
    await bare.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 90_000 });
    await arrived(bare);
    await stroke(bare);
    await bare.waitForFunction(() => window.__makeupLab.snapshot.presses === 1, null, { timeout: 30_000 });
    const state = await bare.evaluate(() => {
      const { hairShown, hairError, hairLoading, error } = window.__makeupLab.snapshot;
      return { hairShown, hairError: !!hairError, hairLoading, error };
    });
    assert.deepEqual(state, { hairShown: 'none', hairError: true, hairLoading: false, error: null });
    assert.equal(await bare.locator('.stage-progress').count(), 0, 'la ligne disparaît après un échec');
    console.log(JSON.stringify({ coiffureEnEchec: state }));
    await broken.close();
  }
  assert.deepEqual(errors, [], 'aucune erreur de page');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = String(error?.stack ?? error);
  report.errors = errors;
  throw error;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log('démarrage : OK');
