// OP-11 · Essai de dix minutes sur l'appareil (device-trial-v1). Chrome sans fenêtre, nombres seulement, aucune image.
// PART=flow : ouverture, minuterie, balancement du visage, arrêt sous le doigt, trait posé, arrière-plan, bilan, copie permise
//             puis refusée, vue rendue. PART=full : l'essai entier, dix minutes au premier plan, bilan complet.
// La cadence lue ici est celle du Mac du moment : elle est affichée, jamais jugée.
// PROOF_URL  PROFILE=desktop|mobile  SHOT=<dossier> : captures de l'interface, visage masqué.
import { address, DESKTOP, interactive, launchStudio, MOBILE, moreItem, profiles } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'flow').split(',');
let failed = 0;
const check = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
const browser = await launchStudio();
try {
  for (const mobile of profiles()) {
    const context = await browser.newContext({
        ...(mobile ? MOBILE : DESKTOP),
        permissions: ['clipboard-read', 'clipboard-write'],
      }),
      page = await context.newPage(),
      errors = [],
      where = mobile ? 'mobile' : 'bureau';
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(() => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
    });
    await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
    await interactive(page);
    const card = page.locator('.device-trial'),
      /** Angle de la caméra autour du visage, en degrés. */
      turn = () =>
        page.evaluate(() => {
          const { camera, controls } = window.__makeupLab;
          return (
            (Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) * 180) / Math.PI
          );
        }),
      until = (test, arg) => page.waitForFunction(test, arg, { timeout: 60_000, polling: 100 }),
      /** Capture de l'interface, visage masqué le temps de la prise : masqué, il ne reçoit plus le doigt. */
      shoot = async name => {
        const mask = await page.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
        await page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
        await mask.evaluate(node => node.remove());
      },
      seconds = () =>
        page.evaluate(() => {
          const [m, s] = document.querySelector('.device-trial [role="timer"]').textContent.split('/')[0].split(':');
          return +m * 60 + +s;
        }),
      start = async () => {
        if (mobile) await (await moreItem(page, 'Essai de dix minutes')).click();
        else {
          await page.getByRole('button', { name: 'Diagnostics', exact: true }).click();
          await page.getByRole('button', { name: 'Essai de dix minutes' }).click();
        }
        await card.waitFor();
      };
    if (parts.includes('flow')) {
      const home = await turn();
      await start();
      check((await page.locator('#diagnostics').count()) === 0, `${where} · le panneau de mesures laisse la place`);
      await until(() => +document.querySelector('.device-trial progress')?.value >= 2);
      const from = await turn();
      await until(from => {
        const { camera, controls } = window.__makeupLab;
        return (
          Math.abs(
            (Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) * 180) / Math.PI -
              from,
          ) > 5
        );
      }, from);
      check(true, `${where} · le visage tourne tout seul`);
      const free = await page.evaluate(() => {
        const card = document.querySelector('.device-trial').getBoundingClientRect(),
          over = [...document.querySelectorAll('.topbar button, .tool-capsule, .step-rail, .statusbar button')]
            .filter(node => node.checkVisibility())
            .filter(node => {
              const box = node.getBoundingClientRect();
              return (
                box.width &&
                box.left < card.right &&
                box.right > card.left &&
                box.top < card.bottom &&
                box.bottom > card.top
              );
            })
            .map(node => node.className || node.textContent);
        return {
          over,
          inside: card.left >= 0 && card.right <= innerWidth && card.top >= 0,
          share: card.bottom / innerHeight,
        };
      });
      check(
        free.inside && !free.over.length && free.share < 0.35,
        `${where} · la carte ne couvre aucune commande`,
        `bas à ${(free.share * 100).toFixed(0)} % de l'écran ${free.over.join(', ')}`,
      );
      if (process.env.SHOT) {
        await shoot(`essai-${where}`);
      }
      // Le doigt arrête le balancement et peint : la vue ne bouge plus sous lui.
      const canvas = page.locator('.stage canvas').first(),
        box = await canvas.boundingBox(),
        strokes = () => page.evaluate(() => window.__makeupLab.snapshot.strokes),
        before = await strokes(),
        spots = await page.evaluate(() => {
          const lab = window.__makeupLab,
            { left, top, width, height } = lab.renderer.domElement.getBoundingClientRect(),
            out = [];
          // Points de peau autour du centre, joues comprises : le blush ne se pose pas partout.
          for (let y = 0.25; y < 0.62; y += 0.04)
            for (let x = 0.3; x < 0.71; x += 0.04) {
              const at = { x: left + width * x, y: top + height * y };
              if (document.elementFromPoint(at.x, at.y) === lab.renderer.domElement && lab.skinAt(at.x, at.y))
                out.push(at);
            }
          return out;
        });
      check(spots.length > 5 && !!box, `${where} · la peau reste accessible pendant l'essai`, `${spots.length} points`);
      let still = 0,
        used = 0;
      for (const spot of spots) {
        await page.mouse.move(spot.x, spot.y);
        await page.mouse.down();
        const held = await turn();
        for (let i = 1; i <= 8; i++) await page.mouse.move(spot.x + i, spot.y + i / 2);
        await page.waitForTimeout(150);
        still = Math.max(still, Math.abs((await turn()) - held));
        await page.mouse.up();
        used++;
        await page.waitForTimeout(150);
        if ((await strokes()) > before) break;
      }
      check(still < 0.01, `${where} · la vue s'arrête sous le doigt`, still.toFixed(3));
      check((await strokes()) > before, `${where} · un trait se pose pendant l'essai`, `${used} appui(s)`);
      // Arrière-plan simulé : le temps s'arrête.
      const hide = state =>
        page.evaluate(state => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => state });
          document.dispatchEvent(new Event('visibilitychange'));
        }, state);
      await hide(true);
      const paused = await seconds();
      await page.waitForTimeout(2_500);
      check((await seconds()) === paused, `${where} · le temps s'arrête en arrière-plan`);
      await hide(false);
      await until(n => +document.querySelector('.device-trial progress').value > n, Math.max(paused + 1, 8));
      await card.getByRole('button', { name: 'Arrêter' }).click();
      await page.locator('.device-trial.is-done').waitFor();
      check(
        await page.evaluate(() => document.activeElement?.textContent === 'Essai arrêté'),
        `${where} · le bilan prend le focus`,
      );
      const drift = Math.abs((await turn()) - home);
      check(drift < 0.05, `${where} · la vue revient où elle était`, `${drift.toFixed(3)}°`);
      const text = () => card.getByRole('textbox', { name: 'Texte du bilan' }).inputValue();
      await card.getByLabel('Modèle de l’appareil').fill('Essai');
      await card.getByLabel('L’appareil est-il chaud ?').selectOption('tiède');
      const summary = await text();
      check(
        /Appareil : Essai\n/.test(summary) &&
          /Chauffe ressentie : tiède/.test(summary) &&
          /1 interruption\(s\), 1 trait\(s\)/.test(summary) &&
          /Essai incomplet/.test(summary) &&
          /Pinceau prêt en : [\d,]+ s/.test(summary) &&
          /\n1 \| [\d,]+ \| [\d,]+ ms \| .* \(\d+\) \| [\d,]+ ms \| /.test(summary),
        `${where} · le bilan est complet`,
        summary.split('\n').at(-1),
      );
      check(!/Mozilla|https?:|AppleWebKit/.test(summary), `${where} · rien d'identifiant dans le bilan`);
      await card.getByRole('button', { name: 'Copier le bilan' }).click();
      await card.getByRole('button', { name: 'Bilan copié' }).waitFor();
      check((await page.evaluate(() => navigator.clipboard.readText())) === summary, `${where} · bilan copié`);
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error('refusé'));
      });
      await card.getByRole('button', { name: 'Bilan copié' }).click();
      await card.getByText('La copie automatique est refusée ici').waitFor();
      await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA');
      check(
        await page.evaluate(() => document.activeElement.selectionEnd - document.activeElement.selectionStart > 200),
        `${where} · copie refusée : le texte est sélectionné`,
      );
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        card.getByRole('button', { name: 'Enregistrer' }).click(),
      ]);
      check(file.suggestedFilename() === 'essai-makeup-lab.txt', `${where} · bilan enregistré`);
      const small = await card.evaluate(node =>
        [...node.querySelectorAll('button, input, select')]
          .map(item => item.getBoundingClientRect())
          .filter(box => box.width < 43.5 || box.height < 43.5)
          .map(box => `${box.width.toFixed(0)}×${box.height.toFixed(0)}`),
      );
      check(!small.length, `${where} · boutons de 44 px`, small.join(' '));
      const covered = await card.evaluate(async node => {
        const out = [];
        for (const item of node.querySelectorAll('button, input, select, textarea')) {
          item.scrollIntoView({ block: 'nearest' });
          const box = item.getBoundingClientRect(),
            top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (!item.contains(top)) out.push(item.textContent || item.tagName);
        }
        return out;
      });
      check(!covered.length, `${where} · rien ne passe par-dessus le bilan`, covered.join(', '));
      if (process.env.SHOT) await shoot(`bilan-${where}`);
      await card.getByRole('button', { name: 'Fermer le bilan' }).click();
      check((await card.count()) === 0, `${where} · le bilan se ferme`);
      // Le studio retrouve son repos : l'essai ne laisse rien tourner.
      await until(() => window.__makeupLab.snapshot.renderIdle || window.__makeupLab.options.faceMotion).catch(
        () => {},
      );
      const rest = await turn();
      await page.waitForTimeout(1_000);
      check(Math.abs((await turn()) - rest) < 0.01, `${where} · plus rien ne tourne après`);
    }
    if (parts.includes('full')) {
      const home = await turn(),
        began = Date.now();
      await start();
      await page.locator('.device-trial.is-done').waitFor({ timeout: 1_500_000 });
      const summary = await card.getByRole('textbox', { name: 'Texte du bilan' }).inputValue(),
        rows = summary.split('Minute | ')[1].split('\n').slice(1);
      console.log(summary);
      check((await card.getByText('Essai terminé').count()) === 1, `${where} · essai mené au bout`);
      check(rows.length === 10, `${where} · dix minutes relevées`, `${((Date.now() - began) / 60_000).toFixed(1)} min`);
      check((await card.locator('tbody tr').count()) === 3, `${where} · trois repères : 1, 5 et 10`);
      check(Math.abs((await turn()) - home) < 0.05, `${where} · la vue revient où elle était`);
    }
    check(!errors.length, `${where} · aucune erreur`, errors.join(' | ').slice(0, 300));
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} ÉCHEC(S)` : 'OK');
process.exit(failed ? 1 : 0);
