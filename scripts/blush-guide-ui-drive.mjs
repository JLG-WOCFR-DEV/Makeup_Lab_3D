// OP-25 · guide du blush, parcours complet dans l'interface : ouverture, points tirés, clavier, curseurs, profil beauté, tracé,
// annulation unique, reprise, verrou, passage d'un guide à l'autre, fermeture. `PROFILE=desktop|mobile`, `CPU=1`, `FACE=`.
import { openStudio } from './op15-studio.mjs';

const mobile = process.env.PROFILE === 'mobile',
  { page, errors, close } = await openStudio({
    product: 'blush-rose',
    step: 'sculpt',
    face: process.env.FACE ?? 'makeup-neutral',
    cpu: process.env.CPU === '1',
    ...(mobile ? { mobile, viewport: { width: 390, height: 844 } } : {}),
  }),
  failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined || detail === '' ? '' : ` · ${detail}`}`);
};
const HANDLES = ['start', 'height', 'width', 'end'],
  SIDES = ['right', 'left'];
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.blush-guide.v1') ?? 'null'));
const strokes = () => page.evaluate(() => window.__op15.lab.exportLook().strokes.length);
const calm = () => page.evaluate(() => window.__op15.calm());
const spot = (name, side = 'right') =>
  page.evaluate(
    ([id, side]) => {
      const element = document.querySelector(`.liner-guide-handle[data-handle=${id}][data-side=${side}]`);
      if (!element || getComputedStyle(element).visibility !== 'visible') return null;
      const box = element.getBoundingClientRect(),
        x = box.left + box.width / 2,
        y = box.top + box.height / 2;
      return { x, y, size: element.offsetWidth, top: document.elementFromPoint(x, y) === element };
    },
    [name, side],
  );
const button = name => page.locator('.blush-guide-card').getByRole('button', { name, exact: true });
const slider = name => page.locator('.blush-guide-card').getByRole('slider', { name, exact: true });
const idle = () =>
  page.waitForFunction(() => document.querySelector('.blush-guide-card')?.getAttribute('aria-busy') === 'false', null, {
    timeout: 30_000,
  });
/** Un bouton de la page, trouvé par son texte : le même au bureau et dans le tiroir mobile. */
const open = label =>
  page.evaluate(text => {
    const found = [...document.querySelectorAll('.hair-salon-open')].find(b => b.textContent.includes(text));
    found?.click();
    return !!found;
  }, label);

/** Glisser un point de réglage. */
async function pull(name, dx, dy, side) {
  const at = await spot(name, side);
  if (mobile) {
    const client = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', at.x, at.y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', at.x + (dx * i) / 6, at.y + (dy * i) / 6);
    await touch('touchEnd');
  } else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 });
    await page.mouse.up();
  }
  await page.waitForTimeout(120);
}

try {
  // Un visage décrit comme rond ouvre le guide sur la forme conseillée.
  await page.evaluate(() => {
    localStorage.setItem(
      'makeup-lab.beauty-profile.v1',
      JSON.stringify({ model: 'beauty-profile-v1', answers: { face: 'round' } }),
    );
    localStorage.removeItem('makeup-lab.blush-guide.v1');
  });
  await page.evaluate(() => window.__op15.clear());
  await calm();
  const tool = await page.evaluate(() => window.__op15.lab.options.tool);
  check('bouton dans l’étape Sculpter', await open('Guide du blush'));
  await page.waitForSelector('.blush-guide-card');
  await page.waitForTimeout(1500);

  const points = [];
  for (const side of SIDES)
    for (const name of HANDLES) points.push({ id: `${side}.${name}`, ...(await spot(name, side)) });
  const hidden = points.filter(point => !point.top).map(point => point.id);
  check('huit points visibles et saisissables', !hidden.length, hidden.join(' '));
  check(
    'cibles assez larges',
    points.every(point => point.size >= (mobile ? 44 : 36)),
    points[0].size,
  );
  const paths = await page.$$eval('.liner-guide-line', list => list.map(p => p.getAttribute('d')?.length ?? 0));
  check('deux contours dessinés', paths.length === 2 && paths.every(n => n > 200), paths.join(' '));
  check(
    'forme conseillée par le profil beauté',
    (await button('Remonté').getAttribute('aria-pressed')) === 'true' &&
      (await page.locator('.blush-guide-card').textContent()).includes('Conseillé par votre profil beauté : Remonté'),
  );
  check('rien de posé à l’ouverture', (await strokes()) === 0);
  // « Tracer » s'ouvre quand l'atelier a fini sa préparation : attendre cet état, pas une durée.
  const ready = await page
    .waitForFunction(() => document.querySelector('.blush-guide-card .liner-guide-trace:enabled'), null, {
      timeout: 20_000,
    })
    .then(
      () => true,
      () => false,
    );
  check(
    'blush en main, prêt à tracer',
    ready,
    await page.evaluate(
      () =>
        `${window.__op15.lab.options.productId} ${document.querySelector('.blush-guide-card [role=status]')?.textContent ?? ''}`,
    ),
  );

  await button('Classique').click();
  const start = await saved();
  await pull('height', 0, -14);
  const high = await saved();
  check('tirer « Hauteur » vers l’œil monte le voile', high.height > start.height, `${high.height} mm`);
  await pull('width', 0, -10, 'left');
  const wide = await saved();
  check('tirer « Largeur » élargit, depuis l’autre joue', wide.width > high.width, `${wide.width} mm`);
  await pull('end', 0, -24);
  const far = await saved();
  check('tirer le bout vers la tempe remonte', far.lift > wide.lift, `${far.lift.toFixed(1)} mm`);
  await pull('end', 26, 0);
  const short = await saved();
  check('tirer le bout vers le nez raccourcit', short.length < far.length, `${short.length.toFixed(1)} mm`);
  await pull('start', -14, 0);
  const late = await saved();
  check('tirer « Début » vers l’oreille éloigne du nez', late.start > short.start, `${late.start} mm`);
  check(
    'un point ne change que son réglage',
    late.height === high.height && late.width === wide.width && late.lift === short.lift && late.depth === start.depth,
  );
  await page.focus('.liner-guide-handle[data-handle=height][data-side=left]');
  await page.keyboard.press('ArrowDown');
  const keyed = await saved();
  check('réglage au clavier', Math.abs(keyed.height - (late.height - 1)) < 1e-6, `${keyed.height} mm`);
  await page.focus('.liner-guide-handle[data-handle=end][data-side=left]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  const both = await saved();
  check(
    'le bout se règle au clavier dans les deux sens',
    both.length > keyed.length && both.lift < keyed.lift,
    `${both.length.toFixed(1)} et ${both.lift.toFixed(1)} mm`,
  );
  await slider('Intensité').fill('0.8');
  check('curseur nommé', (await saved()).depth === 0.8, await slider('Intensité').getAttribute('aria-valuetext'));

  await button('Pêche lumineuse').click();
  await page.waitForFunction(() => /blush-peche/.test(window.__op15.lab.options.productId), null, {
    timeout: 15_000,
  });
  await calm();
  await button('Drapé').click();
  await button('Tracer le blush').click();
  await button('Retracer le blush').waitFor({ timeout: 20_000 });
  await calm();
  const first = await page.evaluate(() => {
    const look = window.__op15.lab.exportLook(),
      used = new Set(look.strokes.map(s => s.layerId));
    return {
      count: look.strokes.length,
      zones: [...new Set(look.layers.filter(l => used.has(l.id)).map(l => l.region))].sort().join(),
      product: [...new Set(look.layers.filter(l => used.has(l.id)).map(l => l.productId))].join(),
    };
  });
  check(
    'blush posé avec la teinte choisie, joues et teint seulement',
    first.count > 0 && first.zones === 'faceSkin,leftCheek,rightCheek' && /blush-peche/.test(first.product),
    `${first.count} gestes, ${first.product}`,
  );
  await button('Droit').click();
  const began = Date.now();
  await button('Retracer le blush').click();
  await page.waitForTimeout(100);
  await idle();
  await calm();
  const spent = Date.now() - began,
    presses = await page.evaluate(() => window.__op15.lab.snapshot.presses);
  check(
    'retracer remplace le voile précédent',
    presses === 1,
    `${await strokes()} gestes, ${presses} appui, ${spent} ms`,
  );
  const journal = () => page.evaluate(() => JSON.stringify(window.__op15.lab.exportLook().strokes)),
    traced = await journal();
  await page.evaluate(() => window.__op15.lab.undo());
  await calm();
  check('une seule annulation retire tout', (await strokes()) === 0);
  await page.evaluate(() => window.__op15.lab.redo());
  await calm();
  check('rétablir rend le même voile', (await journal()) === traced);

  const locked = await page.evaluate(async () => {
    const { lab, calm } = window.__op15,
      guide = await import('/src/blush-guide.ts'),
      { BlushOverlay } = await import('/src/blush-overlay.ts'),
      count = lab.exportLook().strokes.length,
      refusal = lab.layerSession.refusal;
    // Même réponse qu'un calque verrouillé depuis le panneau des calques.
    lab.layerSession.refusal = (_, region) => (region === 'leftCheek' ? 'Zone verrouillée.' : null);
    const result = await lab.traceGuide(
      new BlushOverlay(lab).strokes(guide.BLUSH_PRESETS.classic.shape),
      guide.blushSettings(guide.BLUSH_PRESETS.classic.shape, true),
    );
    lab.layerSession.refusal = refusal;
    await calm();
    return { result, kept: lab.exportLook().strokes.length === count };
  });
  check('zone verrouillée : refus, rien de posé', locked.result === 'Zone verrouillée.' && locked.kept, locked.result);

  await page.keyboard.press('Escape');
  await page.waitForSelector('.blush-guide-card', { state: 'detached' });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => {
    const { lab } = window.__op15;
    return {
      tool: lab.options.tool,
      hook: lab.onPresented === null,
      layer: !!document.querySelector('.liner-guide-layer'),
    };
  });
  check(
    'fermeture : outil et affichage rendus',
    after.tool === tool && after.hook && !after.layer,
    JSON.stringify(after),
  );

  // D'un guide à l'autre par la recherche : un seul reste, et les yeux retrouvent leur pose.
  if (!mobile) {
    const command = async label => {
      await page.keyboard.press('Meta+k');
      const field = page.locator('dialog[open] input').first();
      await field.fill(label);
      // Entrée lance la première commande listée : attendre que ce soit la bonne.
      await page.waitForFunction(
        text => document.querySelector('dialog[open] .command-list button span')?.textContent === text,
        label,
      );
      await page.keyboard.press('Enter');
    };
    const state = () =>
        page.evaluate(() => ({
          cards: document.querySelectorAll('.liner-guide-card').length,
          layers: document.querySelectorAll('.liner-guide-layer').length,
          eyes: window.__op15.lab.options.faceMotion?.eyes ?? 'auto',
          drawn: [...document.querySelectorAll('.liner-guide-line')].filter(p => p.getAttribute('d')?.length > 200)
            .length,
        })),
      eyes = (await state()).eyes;
    await command('Guide du blush');
    await page.waitForSelector('#blush-guide-title');
    for (const [label, title, pose] of [
      ['Guide du creux', '#crease-guide-title', 'open'],
      ['Guide du blush', '#blush-guide-title', eyes],
      ['Guide des lèvres', '#lip-guide-title', eyes],
      ['Guide du blush', '#blush-guide-title', eyes],
    ]) {
      await command(label);
      await page.waitForSelector(title);
      await page.waitForTimeout(600);
      const swap = await state();
      check(
        `${label} à la place du précédent : un seul, dessiné`,
        swap.cards === 1 && swap.layers === 1 && swap.drawn === 2 && swap.eyes === pose,
        JSON.stringify(swap),
      );
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('.blush-guide-card', { state: 'detached' });
    check('fermeture : pose des yeux d’avant', (await state()).eyes === eyes, eyes);
  }
  check('aucune erreur de page', !errors.length, errors.join(' | '));
} catch (error) {
  failures.push('parcours');
  console.log('ÉCHEC parcours ·', String(error.message).slice(0, 500), errors.join(' | '));
} finally {
  await close();
}
console.log(failures.length ? `${failures.length} échec(s)` : 'tout est bon');
if (failures.length) process.exitCode = 1;
