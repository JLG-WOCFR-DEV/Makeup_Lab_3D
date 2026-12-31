// OP-25 · guide du creux, parcours complet dans l'interface : ouverture, points tirés, clavier, curseurs, yeux, tracé,
// annulation unique, reprise, verrou, passage d'un guide à l'autre, fermeture. `PROFILE=desktop|mobile`, `CPU=1`, `FACE=`.
import { openStudio } from './op15-studio.mjs';

const mobile = process.env.PROFILE === 'mobile',
  { page, errors, close } = await openStudio({
    product: 'fard-chocolat',
    step: 'eyes',
    face: process.env.FACE ?? 'makeup-neutral',
    cpu: process.env.CPU === '1',
    ...(mobile ? { mobile, viewport: { width: 390, height: 844 } } : {}),
  }),
  failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined || detail === '' ? '' : ` · ${detail}`}`);
};
const HANDLES = ['start', 'height', 'width', 'reach'],
  SIDES = ['right', 'left'];
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.crease-guide.v1') ?? 'null'));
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
const button = name => page.locator('.crease-guide-card').getByRole('button', { name, exact: true });
const slider = name => page.locator('.crease-guide-card').getByRole('slider', { name, exact: true });
const idle = () =>
  page.waitForFunction(
    () => document.querySelector('.crease-guide-card')?.getAttribute('aria-busy') === 'false',
    null,
    {
      timeout: 30_000,
    },
  );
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
  await page.evaluate(() => window.__op15.clear());
  await calm();
  const tool = await page.evaluate(() => window.__op15.lab.options.tool);
  check('bouton dans l’étape Yeux', await open('Guide du creux'));
  await page.waitForSelector('.crease-guide-card');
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
  check('rien de posé à l’ouverture', (await strokes()) === 0);
  // « Tracer » s'ouvre quand l'atelier a fini sa préparation : attendre cet état, pas une durée.
  const ready = await page
    .waitForFunction(() => document.querySelector('.crease-guide-card .liner-guide-trace:enabled'), null, {
      timeout: 20_000,
    })
    .then(
      () => true,
      () => false,
    );
  check(
    'fard en main, prêt à tracer',
    ready,
    await page.evaluate(
      () =>
        `${window.__op15.lab.options.productId} ${document.querySelector('.crease-guide-card [role=status]')?.textContent ?? ''}`,
    ),
  );

  // La forme la plus longue tient à l'écran, des deux côtés.
  await button('Étiré').click();
  await page.waitForTimeout(1200);
  const ends = [await spot('reach', 'right'), await spot('reach', 'left')],
    wideScreen = page.viewportSize().width;
  check(
    'forme étirée : les deux bouts restent saisissables',
    ends.every(end => end?.top && end.x > 10 && end.x < wideScreen - 10),
    ends.map(end => end?.x.toFixed(0)).join(' '),
  );
  await button('Classique').click();
  const start = await saved();
  await pull('width', 0, -14, 'left');
  const broad = await saved();
  check('tirer « Largeur » élargit, depuis l’autre œil', broad.width > start.width, `${broad.width.toFixed(1)} mm`);
  // Très large, le fondu touche déjà la limite : monter la hauteur n'y change rien, et ne la baisse pas.
  await pull('height', 0, -10);
  const stuck = await saved();
  check(
    'fondu très large : tirer « Hauteur » vers le haut ne la baisse pas',
    stuck.height >= broad.height,
    `${stuck.height.toFixed(1)} mm`,
  );
  await button('Classique').click();
  await pull('height', 0, -10);
  const high = await saved();
  check('tirer « Hauteur » vers le sourcil monte le fondu', high.height > start.height, `${high.height.toFixed(1)} mm`);
  // Le fondu peut déjà toucher la limite sous le sourcil : il ne s'élargit plus, mais ne doit jamais se rétrécir.
  await pull('width', 0, -14, 'left');
  const wide = await saved();
  check('sous le sourcil, tirer encore ne rétrécit pas', wide.width >= high.width, `${wide.width.toFixed(1)} mm`);
  await pull('width', 0, 30, 'left');
  const tight = await saved();
  check('tirer vers l’œil rétrécit toujours', tight.width < wide.width, `${tight.width.toFixed(1)} mm`);
  await pull('reach', -16, -2);
  const far = await saved();
  check('tirer « Étirement » vers la tempe allonge', far.reach > tight.reach, `${far.reach.toFixed(1)} mm`);
  await pull('start', -16, 0);
  const late = await saved();
  check('tirer « Début » vers la tempe raccourcit', late.start > far.start, late.start.toFixed(2));
  check(
    'un point ne change que son réglage',
    late.height === high.height && late.width === tight.width && late.reach === far.reach && late.depth === start.depth,
  );
  await page.focus('.liner-guide-handle[data-handle=height][data-side=left]');
  await page.keyboard.press('ArrowDown');
  const keyed = await saved();
  check('réglage au clavier', Math.abs(keyed.height - (late.height - 0.25)) < 1e-6, `${keyed.height.toFixed(2)} mm`);
  await slider('Intensité').fill('0.8');
  check('curseur nommé', (await saved()).depth === 0.8, await slider('Intensité').getAttribute('aria-valuetext'));

  await button('Fermer les yeux pour vérifier le fondu').click();
  await page.waitForFunction(() => window.__op15.lab.options.faceMotion?.eyes === 'closed', null, { timeout: 10_000 });
  await button('Rouvrir les yeux').click();
  await page.waitForFunction(() => window.__op15.lab.options.faceMotion?.eyes === 'open', null, { timeout: 10_000 });
  check('yeux fermés puis rouverts', true);

  await button('Prune fumée').click();
  await page.waitForFunction(() => /fard-prune/.test(window.__op15.lab.options.productId), null, {
    timeout: 15_000,
  });
  await calm();
  await button('Étiré').click();
  await button('Tracer le creux').click();
  await button('Retracer le creux').waitFor({ timeout: 20_000 });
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
    'fondu posé avec la teinte choisie, paupières et tempe seulement',
    first.count > 0 && first.zones === 'faceSkin,leftEyelid,rightEyelid' && /fard-prune/.test(first.product),
    `${first.count} gestes, ${first.product}`,
  );
  await button('Voile').click();
  const began = Date.now();
  await button('Retracer le creux').click();
  await page.waitForTimeout(100);
  await idle();
  await calm();
  const spent = Date.now() - began,
    presses = await page.evaluate(() => window.__op15.lab.snapshot.presses);
  check(
    'retracer remplace le fondu précédent',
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
  check('rétablir rend le même fondu', (await journal()) === traced);

  const locked = await page.evaluate(async () => {
    const { lab, calm } = window.__op15,
      guide = await import('/src/crease-guide.ts'),
      { CreaseOverlay } = await import('/src/crease-overlay.ts'),
      count = lab.exportLook().strokes.length,
      refusal = lab.layerSession.refusal;
    // Même réponse qu'un calque verrouillé depuis le panneau des calques.
    lab.layerSession.refusal = (_, region) => (region === 'leftEyelid' ? 'Zone verrouillée.' : null);
    const result = await lab.traceGuide(
      new CreaseOverlay(lab).strokes(guide.CREASE_PRESETS.classic.shape),
      guide.creaseSettings(guide.CREASE_PRESETS.classic.shape),
    );
    lab.layerSession.refusal = refusal;
    await calm();
    return { result, kept: lab.exportLook().strokes.length === count };
  });
  check('zone verrouillée : refus, rien de posé', locked.result === 'Zone verrouillée.' && locked.kept, locked.result);

  await page.keyboard.press('Escape');
  await page.waitForSelector('.crease-guide-card', { state: 'detached' });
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
    await command('Guide du creux');
    await page.waitForSelector('#crease-guide-title');
    for (const [label, title, pose] of [
      ['Guide de liner', '#liner-guide-title', 'open'],
      ['Guide du creux', '#crease-guide-title', 'open'],
      ['Guide des lèvres', '#lip-guide-title', eyes],
      ['Guide du creux', '#crease-guide-title', 'open'],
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
    await page.waitForSelector('.crease-guide-card', { state: 'detached' });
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
