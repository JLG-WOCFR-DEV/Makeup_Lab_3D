// OP-25 · guide des lèvres, parcours complet dans l'interface : ouverture, points tirés, clavier, curseurs, tracé,
// annulation unique, reprise, verrou, passage d'un guide à l'autre, fermeture. `PROFILE=desktop|mobile`, `CPU=1`, `FACE=`.
import { openStudio } from './op15-studio.mjs';

const mobile = process.env.PROFILE === 'mobile',
  { page, errors, close } = await openStudio({
    product: 'crayon-levres-nude',
    step: 'lips',
    face: process.env.FACE ?? 'makeup-neutral',
    cpu: process.env.CPU === '1',
    ...(mobile ? { mobile, viewport: { width: 390, height: 844 } } : {}),
  }),
  failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined || detail === '' ? '' : ` · ${detail}`}`);
};
const HANDLES = ['upper', 'thickness', 'corner', 'lower'];
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.lip-guide.v1') ?? 'null'));
const strokes = () => page.evaluate(() => window.__op15.lab.exportLook().strokes.length);
const calm = () => page.evaluate(() => window.__op15.calm());
const spot = name =>
  page.evaluate(id => {
    const element = document.querySelector(`.liner-guide-handle[data-handle=${id}]`);
    if (!element || getComputedStyle(element).visibility !== 'visible') return null;
    const box = element.getBoundingClientRect(),
      x = box.left + box.width / 2,
      y = box.top + box.height / 2;
    return { x, y, size: element.offsetWidth, top: document.elementFromPoint(x, y) === element };
  }, name);
const button = name => page.locator('.lip-guide-card').getByRole('button', { name, exact: true });
const slider = name => page.locator('.lip-guide-card').getByRole('slider', { name, exact: true });
const idle = () =>
  page.waitForFunction(() => document.querySelector('.lip-guide-card')?.getAttribute('aria-busy') === 'false', null, {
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
async function pull(name, dx, dy) {
  const at = await spot(name);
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
  check('bouton dans l’étape Lèvres', await open('Guide des lèvres'));
  await page.waitForSelector('.lip-guide-card');
  await page.waitForTimeout(1500);

  const points = {};
  for (const name of HANDLES) points[name] = await spot(name);
  const hidden = HANDLES.filter(name => !points[name]?.top);
  check('quatre points visibles et saisissables', !hidden.length, hidden.join(' '));
  check(
    'cibles assez larges',
    HANDLES.every(name => points[name]?.size >= (mobile ? 44 : 36)),
    points.upper?.size,
  );
  const paths = await page.$$eval('.liner-guide-line', list => list.map(p => p.getAttribute('d')?.length ?? 0));
  check('deux contours dessinés', paths.length === 2 && paths.every(n => n > 200), paths.join(' '));
  check('rien de posé à l’ouverture', (await strokes()) === 0);
  // « Tracer » s'ouvre quand l'atelier a fini sa préparation : attendre cet état, pas une durée.
  const ready = await page
    .waitForFunction(() => document.querySelector('.lip-guide-card .liner-guide-trace:enabled'), null, {
      timeout: 20_000,
    })
    .then(
      () => true,
      () => false,
    );
  check(
    'produit de lèvres en main, prêt à tracer',
    ready,
    await page.evaluate(
      () =>
        `${window.__op15.lab.options.productId} ${document.querySelector('.lip-guide-card [role=status]')?.textContent ?? ''}`,
    ),
  );

  await button('Naturel').click();
  const start = await saved();
  await pull('upper', 0, 14);
  const top = await saved();
  check('tirer l’arc vers le bas rentre le trait', top.upper > start.upper, `${top.upper.toFixed(1)} mm`);
  await pull('lower', 0, -14);
  const bottom = await saved();
  check('tirer le bas vers le haut rentre le trait', bottom.lower > top.lower, `${bottom.lower.toFixed(1)} mm`);
  await pull('corner', -30, 6);
  const corner = await saved();
  check('le coin glisse le long de la lèvre', corner.corner > bottom.corner + 1, `${corner.corner.toFixed(1)} mm`);
  await pull('thickness', 0, 12);
  const thick = await saved();
  check('l’épaisseur grandit vers la bouche', thick.thickness > corner.thickness, `${thick.thickness.toFixed(1)} mm`);
  check(
    'un point ne change que son réglage',
    thick.upper === top.upper && thick.lower === bottom.lower && thick.corner === corner.corner,
  );
  await page.focus('.liner-guide-handle[data-handle=corner]');
  await page.keyboard.press('ArrowRight');
  const keyed = await saved();
  check('réglage au clavier', Math.abs(keyed.corner - (corner.corner - 0.5)) < 1e-6, `${keyed.corner.toFixed(1)} mm`);
  await slider('Coins du bas nus').fill('6');
  check('curseur nommé', (await saved()).corner === 6, await slider('Coins du bas nus').getAttribute('aria-valuetext'));

  await button('Brun').click();
  await page.waitForFunction(() => /crayon-levres-brun/.test(window.__op15.lab.options.productId), null, {
    timeout: 15_000,
  });
  await calm();
  await button('Défini').click();
  await button('Tracer le contour').click();
  await button('Retracer le contour').waitFor({ timeout: 20_000 });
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
    'contour posé avec le crayon choisi, lèvres seulement',
    first.count > 0 && first.zones === 'lowerLip,upperLip' && /crayon-levres-brun/.test(first.product),
    `${first.count} gestes, ${first.product}`,
  );
  await button('Affiné').click();
  const began = Date.now();
  await button('Retracer le contour').click();
  await page.waitForTimeout(100);
  await idle();
  await calm();
  const spent = Date.now() - began,
    presses = await page.evaluate(() => window.__op15.lab.snapshot.presses);
  check(
    'retracer remplace le contour précédent',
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
  check('rétablir rend le même contour', (await journal()) === traced);

  const locked = await page.evaluate(async () => {
    const { lab, calm } = window.__op15,
      guide = await import('/src/lip-guide.ts'),
      { LipOverlay } = await import('/src/lip-overlay.ts'),
      count = lab.exportLook().strokes.length,
      refusal = lab.layerSession.refusal;
    // Même réponse qu'un calque verrouillé depuis le panneau des calques.
    lab.layerSession.refusal = (_, region) => (region === 'lowerLip' ? 'Zone verrouillée.' : null);
    const result = await lab.traceGuide(new LipOverlay(lab).strokes(guide.LIP_PRESETS.natural.shape), guide.LIP_TRACE);
    lab.layerSession.refusal = refusal;
    await calm();
    return { result, kept: lab.exportLook().strokes.length === count };
  });
  check('zone verrouillée : refus, rien de posé', locked.result === 'Zone verrouillée.' && locked.kept, locked.result);

  await page.keyboard.press('Escape');
  await page.waitForSelector('.lip-guide-card', { state: 'detached' });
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
    const eyes = await page.evaluate(() => window.__op15.lab.options.faceMotion?.eyes ?? 'auto');
    await command('Guide de liner');
    await page.waitForSelector('#liner-guide-title');
    await command('Guide des lèvres');
    await page.waitForSelector('#lip-guide-title');
    await page.waitForTimeout(600);
    const swap = await page.evaluate(() => ({
      cards: document.querySelectorAll('.liner-guide-card').length,
      layers: document.querySelectorAll('.liner-guide-layer').length,
      eyes: window.__op15.lab.options.faceMotion?.eyes ?? 'auto',
      drawn: [...document.querySelectorAll('.liner-guide-line')].filter(p => p.getAttribute('d')?.length > 200).length,
    }));
    check(
      'd’un guide à l’autre : un seul, dessiné, yeux rendus',
      swap.cards === 1 && swap.layers === 1 && swap.drawn === 2 && swap.eyes === eyes,
      JSON.stringify(swap),
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('.lip-guide-card', { state: 'detached' });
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
