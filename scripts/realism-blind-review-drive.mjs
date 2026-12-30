// Revue à l'aveugle (`realism-blind-review.html`) : chaque essai montre-t-il vraiment deux versions différentes ?
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// TRIALS=0,1,2,3 : essais à contrôler (défaut : tous). UI=1 : votes, clavier, rechargement et bilan. SCENE=1 : maquillage, cheveux, visage.
// LIGHTS=1 : même écart sous chaque éclairage proposé par l'essai.
// Deux moitiés peuvent tourner ensemble : TRIALS=0,1,2,3 et TRIALS=4,5,6,7.
import { address, launchStudio } from './studio-ui.mjs';

const url = address(`/@fs${new URL('./realism-blind-review.html', import.meta.url).pathname}?seed=42`);
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const started = Date.now();
const browser = await launchStudio();
try {
  const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    }),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => message.type() === 'error' && errors.push(message.text().slice(0, 200)));
  const idle = () =>
    page.waitForFunction(() => window.__blindReview?.getState().busy === false, null, { timeout: 180_000 });
  await page.goto(url, { waitUntil: 'commit' });
  await idle();
  const names = await page.evaluate(() => window.__blindReview.trials),
    wanted = (process.env.TRIALS ?? names.map((_, i) => i).join()).split(',').map(Number);

  await page.evaluate(() => {
    const lab = window.__blindReview.studio,
      canvas = lab.renderer.domElement,
      flat = document.createElement('canvas'),
      frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done()));
    // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
    window.__grab = async () => {
      flat.width = canvas.width;
      flat.height = canvas.height;
      const context = flat.getContext('2d', { willReadFrequently: true });
      await frames(3);
      return new Promise(done =>
        requestAnimationFrame(now => {
          lab.renderRequested = true;
          lab.frame(now);
          context.drawImage(canvas, 0, 0);
          done(context.getImageData(0, 0, flat.width, flat.height).data);
        }),
      );
    };
    window.__gap = (a, b) => {
      let moved = 0,
        most = 0,
        sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (!d) continue;
        moved++;
        sum += d;
        most = Math.max(most, d);
      }
      return { pixels: moved, mean: +(sum / (moved || 1)).toFixed(1), most };
    };
  });
  /** Bascule par le bouton, comme la personne, puis attend l'affichage de ce côté. */
  const side = async name => {
    await page.click(`#btn-${name.toLowerCase()}`);
    await page.waitForFunction(name => document.querySelector('#badge-side').textContent === `Version ${name}`, name, {
      timeout: 120_000,
    });
  };

  for (const i of wanted) {
    await page.evaluate(i => window.__blindReview.enterTrial(i), i);
    await page.waitForTimeout(600); // Fin du glissement de caméra vers la vue de l'essai.
    const { lastError } = await page.evaluate(() => window.__blindReview.getState());
    if (lastError) {
      say(false, `${names[i]} · ${lastError}`);
      continue;
    }
    await page.evaluate(async () => (window.__a = await __grab()));
    await side('B');
    await page.evaluate(async () => (window.__b = await __grab()));
    await side('A');
    const { gap, back } = await page.evaluate(async () => {
      const again = await __grab();
      return { gap: __gap(__a, __b), back: __gap(__a, again) };
    });
    say(
      gap.pixels > 200,
      `${names[i]} · A et B diffèrent : ${gap.pixels} pixels, écart moyen ${gap.mean}, max ${gap.most}`,
    );
    say(back.pixels === 0, `${names[i]} · retour à A identique (${back.pixels} pixels, max ${back.most})`);
    if (process.env.LIGHTS === '1')
      for (const light of await page.locator('#light-select option').evaluateAll(all => all.map(o => o.value))) {
        await page.selectOption('#light-select', light);
        await idle();
        await page.evaluate(async () => (window.__a = await __grab()));
        await side('B');
        const under = await page.evaluate(async () => __gap(__a, await __grab()));
        await side('A');
        console.log(`    ${light} : ${under.pixels} pixels, écart moyen ${under.mean}, max ${under.most}`);
      }
  }

  if (process.env.UI === '1') {
    const last = names.length - 1;
    await page.evaluate(i => window.__blindReview.enterTrial(i), last);
    // Deux appuis collés : le second est ignoré, l'affichage et le réglage restent d'accord.
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('#badge-side').textContent === 'Version B');
    await page.keyboard.press('3');
    const before = await page.evaluate(() => window.__blindReview.getState());
    say(before.votes[last] === 'B', 'vote au clavier');
    await page.reload({ waitUntil: 'commit' });
    await idle();
    const after = await page.evaluate(() => window.__blindReview.getState());
    say(
      JSON.stringify([after.votes, after.effectSide, after.index]) ===
        JSON.stringify([before.votes, before.effectSide, last]),
      'rechargement : votes, tirage et essai gardés',
    );
    await page.click('#btn-next');
    const text = await page.inputValue('#summary-text'),
      verdict = after.effectSide[last] === 'B' ? 'garder' : 'retirer';
    say(
      (await page.locator('#summary-rows tr').count()) === names.length && text.includes(`**${verdict}** (Préfère B`),
      `bilan : ${names.length} lignes, verdict juste`,
    );
    say(await page.evaluate(() => localStorage.length === 0), 'aucune préférence du studio écrite');
  }
  if (process.env.SCENE === '1') {
    await page.evaluate(() => window.__blindReview.enterTrial(0));
    const differ = async name => {
      await idle();
      const { lastError } = await page.evaluate(() => window.__blindReview.getState());
      await page.evaluate(async () => (window.__a = await __grab()));
      await side('B');
      const gap = await page.evaluate(async () => __gap(__a, await __grab()));
      await side('A');
      say(!lastError && gap.pixels > 200, `${name} · A et B diffèrent : ${gap.pixels} pixels ${lastError ?? ''}`);
    };
    const strokes = () => page.evaluate(() => window.__blindReview.studio.look.strokes.length);
    await page.click('#btn-makeup');
    await idle();
    say((await strokes()) > 0, 'maquillage posé');
    await differ('maquillage');
    await page.click('#btn-hair');
    await differ('cheveux');
    await page.selectOption('#face-select', 'zuri');
    await idle();
    say(
      (await page.evaluate(() => window.__blindReview.studio.snapshot.metahumanFace)) === 'zuri' &&
        (await strokes()) === 0,
      'visage Zuri, peau nue',
    );
    await page.waitForTimeout(600);
    await differ('Zuri');
  }
  say(!errors.length, `aucune erreur de page ${errors.join(' | ')}`);
} finally {
  await browser.close();
}
console.log(`${failed ? 'ÉCHEC' : 'VALIDÉ'} · ${Math.round((Date.now() - started) / 1000)} s`);
process.exitCode = failed ? 1 : 0;
