// Outil, taille et symétrie pendant l'enregistrement du brouillon (`canAdjust`). Le brouillon est tenu ouvert par le
// pilote : aucune durée n'entre en jeu. Chrome sans fenêtre, nombres seulement, aucune image.
// node scripts/draft-tools-drive.mjs   PROFILE=desktop|mobile  PAINT=cpu
import { address, DESKTOP, goToStep, interactive, launchStudio, MOBILE, profiles } from './studio-ui.mjs';

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
const browser = await launchStudio();
for (const mobile of profiles()) {
  const label = mobile ? 'mobile' : 'bureau',
    page = await browser.newPage(mobile ? MOBILE : DESKTOP),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.setDefaultTimeout(30_000);
  await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(address(process.env.PAINT === 'cpu' ? '?paint=cpu' : ''));
  await interactive(page);
  await goToStep(page, 'Lèvres');
  if (mobile) {
    const close = page.getByRole('button', { name: 'Fermer les réglages' });
    if (await close.isVisible()) await close.click();
  }
  await page.waitForFunction(() => window.__makeupLab.options.tool === 'deposit');
  await page.evaluate(() => {
    const lab = window.__makeupLab,
      key = lab.recoveryKey.bind(lab),
      io = lab.withProjectIO.bind(lab);
    // Seul le pilote lance un brouillon : l'automatique, à la seconde près, brouillerait la lecture.
    let mine = false;
    lab.recoveryKey = (...args) => (mine ? key(...args) : null);
    const capture = () => {
      mine = true;
      const running = lab.captureDraft();
      mine = false;
      return running;
    };
    let release = null;
    lab.withProjectIO = work =>
      io(async () => {
        const result = await work();
        await window.__hold;
        return result;
      });
    /** Champs du brouillon, tableaux typés résumés par SHA-256. */
    const digest = async value => {
      const parts = [];
      const visit = async (at, node) => {
        if (ArrayBuffer.isView(node)) {
          const hash = await crypto.subtle.digest('SHA-256', node.slice().buffer);
          parts.push(`${at}:${node.length}:${[...new Uint8Array(hash).slice(0, 8)].join()}`);
        } else if (node && typeof node === 'object')
          for (const [name, child] of node instanceof Map ? node : Object.entries(node))
            await visit(`${at}/${name}`, child);
        else parts.push(`${at}=${node}`);
      };
      await visit('', value);
      return parts;
    };
    window.__draft = {
      hold() {
        window.__hold = new Promise(done => (release = done));
        window.__running = capture();
        return !!window.__running;
      },
      async release() {
        release();
        window.__hold = null;
        return !!(await window.__running);
      },
      /** Un brouillon lu au calme, puis un autre pendant que l'outil, la taille et la symétrie changent sans cesse. */
      async compare() {
        const calm = await digest(await capture()),
          before = { ...lab.options },
          tools = ['smudge', 'erase', 'cotton', 'orbit', 'deposit'];
        let running = true,
          changes = 0;
        const shaken = capture().finally(() => (running = false));
        while (running) {
          if (lab.canAdjust() && !lab.canMutate()) {
            lab.setOptions({
              ...lab.options,
              tool: tools[changes % tools.length],
              radius: 0.01 + (changes % 7) * 0.005,
              brushSymmetry: changes % 2 === 0,
            });
            changes++;
          }
          await new Promise(done => setTimeout(done, 1));
        }
        const moved = await digest(await shaken);
        lab.setOptions(before);
        return {
          changes,
          fields: calm.length,
          apart: calm.filter((part, i) => part !== moved[i]).length + Math.abs(calm.length - moved.length),
        };
      },
    };
  });
  const state = () =>
      page.evaluate(() => {
        const { snapshot, options } = window.__makeupLab;
        return {
          busy: snapshot.busy,
          interactive: snapshot.interactive,
          tool: options.tool,
          radius: options.radius,
          symmetry: !!options.brushSymmetry,
          strokes: snapshot.strokes,
          notice: snapshot.region,
        };
      }),
    /** Bouton de la capsule dans l'état voulu : React suit le studio d'une image ou deux. */
    capsule = enabled =>
      page
        .waitForFunction(wanted => document.querySelector('.capsule-tool')?.matches(':enabled') === wanted, enabled, {
          timeout: 5000,
        })
        .then(
          () => true,
          () => false,
        ),
    becomes = (field, value) =>
      page
        .waitForFunction(([name, wanted]) => (window.__makeupLab.options[name] ?? false) === wanted, [field, value], {
          timeout: 5000,
        })
        .then(
          () => true,
          () => false,
        );
  let lips = null;
  /** Le premier trait replie le tiroir et recentre le visage : la lèvre se relit une fois la vue arrivée. */
  const aim = async () => {
    await page.waitForFunction(() => {
      const { inset, target } = window.__makeupLab.viewState();
      return Object.keys(target).every(side => Math.abs(inset[side] - target[side]) <= 0.5);
    });
    lips = await page.evaluate(() => {
      const found = [];
      for (let y = innerHeight * 0.1; y < innerHeight * 0.8; y += 8)
        for (let x = innerWidth * 0.25; x < innerWidth * 0.75; x += 8)
          if (
            document.elementFromPoint(x, y) instanceof HTMLCanvasElement &&
            window.__makeupLab.regionAtScreen(x, y)?.region === 'lowerLip'
          )
            found.push([x, y]);
      const middle = k => found.reduce((sum, point) => sum + point[k], 0) / found.length;
      return { x: middle(0), y: middle(1), size: found.length };
    });
    if (!(lips.size > 3)) throw new Error('Lèvre introuvable à l’écran');
  };
  const client = mobile ? await page.context().newCDPSession(page) : null;
  const touch = (type, x) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: lips.y }] });
  const down = async () => {
    if (mobile) {
      await touch('touchStart', lips.x - 12);
      for (const dx of [-6, 0, 6, 12]) await touch('touchMove', lips.x + dx);
    } else {
      await page.mouse.move(lips.x - 12, lips.y);
      await page.mouse.down();
      await page.mouse.move(lips.x + 12, lips.y, { steps: 6 });
    }
  };
  const up = () => (mobile ? touch('touchEnd') : page.mouse.up());
  const strokes = count =>
    page
      .waitForFunction(n => window.__makeupLab.snapshot.strokes >= n && window.__makeupLab.canMutate(), count)
      .then(
        () => true,
        () => false,
      );
  await aim();
  await down();
  await up();
  check(`${label} · un trait posé`, await strokes(1));
  await aim();

  // Brouillon en cours : les réglages du pinceau répondent, l'étude reste figée.
  await page.evaluate(() => window.__draft.hold());
  await page.waitForFunction(() => window.__makeupLab.snapshot.busy);
  check(`${label} · brouillon en cours, outil toujours actif`, await capsule(true));
  const held = await state();
  if (mobile) {
    const box = await page.locator('.capsule-tool').boundingBox();
    check(`${label} · bouton d'outil visible`, box?.width > 40);
  } else {
    await page.locator('.capsule-tool').hover();
    await page.mouse.wheel(0, 120);
    check(`${label} · molette : outil suivant`, await becomes('tool', 'smudge'));
    await page.keyboard.press('b');
    check(`${label} · touche B : Déposer`, await becomes('tool', 'deposit'));
    await page.keyboard.press(']');
    check(
      `${label} · touche ] : taille`,
      await page
        .waitForFunction(radius => window.__makeupLab.options.radius > radius, held.radius, { timeout: 5000 })
        .then(
          () => true,
          () => false,
        ),
    );
    await page.keyboard.press('m');
    check(`${label} · touche M : symétrie`, await becomes('brushSymmetry', !held.symmetry));
    await page.keyboard.press('m');
    await becomes('brushSymmetry', held.symmetry);
    const undo = page.getByRole('button', { name: /^Annuler/ }).first();
    check(`${label} · Annuler attend toujours`, await undo.isDisabled());
  }
  const after = await state();
  check(`${label} · brouillon encore en cours, étude inchangée`, after.busy && after.strokes === held.strokes);
  check(`${label} · brouillon rendu`, await page.evaluate(() => window.__draft.release()));

  // Trait commencé pendant le brouillon : réglages figés, et le trait se pose.
  await page.evaluate(() => window.__draft.hold());
  await page.waitForFunction(() => window.__makeupLab.snapshot.busy);
  await down();
  check(`${label} · un trait attend : outil figé`, await capsule(false));
  await up();
  if (!mobile) await page.keyboard.press('s');
  const waiting = await state();
  check(
    `${label} · relevé, il attend encore avec son outil`,
    waiting.busy && waiting.tool === 'deposit' && waiting.strokes === held.strokes && (await capsule(false)),
  );
  await page.evaluate(() => window.__draft.release());
  check(`${label} · trait posé après le brouillon`, await strokes(held.strokes + 1), JSON.stringify(await state()));
  check(`${label} · outil de nouveau actif`, await capsule(true));

  const { changes, fields, apart } = await page.evaluate(() => window.__draft.compare());
  check(
    `${label} · brouillon identique au bit près pendant les changements`,
    changes > 0 && fields > 10 && apart === 0,
    `${changes} changements, ${fields} champs, ${apart} écart`,
  );
  check(`${label} · aucune erreur`, !errors.length, errors.join(' | '));
  await page.close();
}
await browser.close();
if (failed) {
  console.error(`${failed} contrôle(s) en échec`);
  process.exit(1);
}
