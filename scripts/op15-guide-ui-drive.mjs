// OP-15 · guide de liner, parcours complet dans l'interface : ouverture, points tirés, côtés indépendants, clavier,
// tracé, annulation unique, reprise, verrou, yeux fermés, fermeture. `PROFILE=desktop|mobile`, `CPU=1`, `FACE=`.
import { openStudio } from './op15-studio.mjs';

const mobile = process.env.PROFILE === 'mobile',
  { page, errors, close } = await openStudio({
    product: 'eyeliner-creme-noir',
    face: process.env.FACE ?? 'makeup-neutral',
    cpu: process.env.CPU === '1',
    ...(mobile ? { mobile, viewport: { width: 390, height: 844 } } : {}),
  }),
  failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name);
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail === undefined || detail === '' ? '' : ` · ${detail}`}`);
};
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('makeup-lab.liner-guide.v1') ?? 'null'));
const strokes = () => page.evaluate(() => window.__op15.lab.exportLook().strokes.length);
const calm = () => page.evaluate(() => window.__op15.calm());
const spot = name =>
  page.evaluate(id => {
    const [side, handle] = id.split('.'),
      element = document.querySelector(`.liner-guide-handle[data-side=${side}][data-handle=${handle}]`);
    if (!element || getComputedStyle(element).visibility !== 'visible') return null;
    const box = element.getBoundingClientRect(),
      x = box.left + box.width / 2,
      y = box.top + box.height / 2;
    return { x, y, size: element.offsetWidth };
  }, name);
const button = name => page.locator('.liner-guide-card').getByRole('button', { name, exact: true });
const idle = () =>
  page.waitForFunction(() => document.querySelector('.liner-guide-card')?.getAttribute('aria-busy') === 'false', null, {
    timeout: 30_000,
  });

/** Un vrai appui au centre du point le prend-il ? Deux zones voisines peuvent se recouvrir : seul le résultat compte. */
async function takes(name) {
  const at = await spot(name);
  if (!at) return false;
  await page.evaluate(() => document.activeElement?.blur());
  if (mobile) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  return page.evaluate(
    name => `${document.activeElement?.dataset.side}.${document.activeElement?.dataset.handle}` === name,
    name,
  );
}

/** Glisser un point de réglage ; rend l'écart final entre le pointeur et le point, en pixels. */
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
  const now = await spot(name);
  return now && Math.hypot(now.x - at.x - dx, now.y - at.y - dy);
}

try {
  await page.evaluate(() => window.__op15.clear());
  const before = await page.evaluate(() => localStorage.getItem('makeup-lab.face-motion.v1'));
  const entry = await page.evaluate(() => {
    const open = [...document.querySelectorAll('.hair-salon-open')].find(b => b.textContent.includes('Guide de liner'));
    open?.click();
    return !!open;
  });
  check('bouton dans l’étape Yeux', entry);
  await page.waitForSelector('.liner-guide-card');
  await page.waitForTimeout(1500);

  const points = {};
  for (const side of ['right', 'left'])
    for (const handle of ['start', 'thickness', 'tip']) points[`${side}.${handle}`] = await spot(`${side}.${handle}`);
  const missed = [],
    shape = JSON.stringify(await saved());
  for (const id of Object.keys(points)) if (!(await takes(id))) missed.push(id);
  check('six points visibles et saisissables', !missed.length, missed.join(' '));
  check('toucher un point sans glisser ne règle rien', JSON.stringify(await saved()) === shape);
  check(
    'cibles assez larges',
    Object.values(points).every(p => p && p.size >= (mobile ? 44 : 36)),
    points['right.tip']?.size,
  );
  const paths = await page.$$eval('.liner-guide-line', list => list.map(p => p.getAttribute('d')?.length ?? 0));
  check('deux contours dessinés', paths.length === 2 && paths.every(n => n > 200), paths.join(' '));
  check('rien de posé à l’ouverture', (await strokes()) === 0);

  const missTip = await pull('right.tip', -10, -8),
    linked = await saved();
  check('la pointe suit le pointeur', missTip !== null && missTip < 4, `${missTip?.toFixed(1)} px d’écart`);
  check(
    'symétrie : les deux yeux changent',
    !!linked && JSON.stringify(linked.right) === JSON.stringify(linked.left),
    JSON.stringify(linked?.right),
  );
  await button('Œil gauche').click();
  await pull('left.thickness', 0, -6);
  const missStart = await pull('left.start', 14, 0),
    single = await saved();
  check(
    'côtés indépendants',
    JSON.stringify(single.right) === JSON.stringify(linked.right) && single.left.thickness > linked.right.thickness,
    `gauche ${single.left.thickness.toFixed(1)} mm`,
  );
  check(
    'le début glisse vers l’extérieur',
    single.left.start > linked.right.start,
    `${single.left.start.toFixed(2)}, ${missStart?.toFixed(1)} px d’écart`,
  );
  check('trois points seulement sur un œil', (await page.$$('.liner-guide-handle')).length === 3);
  await page.focus('.liner-guide-handle[data-handle=tip]');
  // Raccourcir : une aile tirée au doigt peut déjà être à sa longueur maximale.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  const keyed = await saved();
  check(
    'réglage au clavier',
    Math.abs(single.left.length - keyed.left.length - 0.5) < 1e-6 &&
      Math.abs(keyed.left.lift - single.left.lift - 2) < 1e-6,
    `${JSON.stringify(single.left)} → ${JSON.stringify(keyed.left)}`,
  );

  await button('Tracer l’œil gauche').click();
  await button('Retracer l’œil gauche').waitFor({ timeout: 20_000 });
  await calm();
  const leftOnly = await page.evaluate(() => {
    const look = window.__op15.lab.exportLook();
    return {
      count: look.strokes.length,
      left: look.strokes.every(s => s.samples.every(p => p.uv.u > 0.5)),
      version: look.schemaVersion,
    };
  });
  check('un seul œil tracé', leftOnly.count > 0 && leftOnly.left, `${leftOnly.count} gestes, ${leftOnly.version}`);

  await button('Deux yeux').click();
  await button('Félin').click();
  const start = Date.now();
  await button('Retracer les deux yeux').click();
  await page.waitForTimeout(100);
  await idle();
  await calm();
  const spent = Date.now() - start,
    both = await page.evaluate(() => {
      const { lab } = window.__op15,
        look = lab.exportLook();
      return {
        count: look.strokes.length,
        right: look.strokes.filter(s => s.samples[0].uv.u < 0.5).length,
        presses: lab.snapshot.presses,
      };
    });
  check(
    'retracer remplace le trait précédent',
    both.presses === 1 && both.right > 0 && both.right < both.count,
    `${both.count} gestes, ${both.presses} appui, ${spent} ms`,
  );
  const journal = () => page.evaluate(() => JSON.stringify(window.__op15.lab.exportLook().strokes)),
    traced = await journal();
  await page.evaluate(() => window.__op15.lab.undo());
  await calm();
  check('une seule annulation retire tout', (await strokes()) === 0);
  await page.evaluate(() => window.__op15.lab.redo());
  await calm();
  check('rétablir rend le même trait', (await journal()) === traced);

  const locked = await page.evaluate(async () => {
    const { lab, calm } = window.__op15,
      guide = await import('/src/liner-guide.ts'),
      { LinerOverlay } = await import('/src/liner-overlay.ts'),
      overlay = new LinerOverlay(lab),
      shape = guide.LINER_PRESETS.natural.shape,
      count = lab.exportLook().strokes.length,
      refusal = lab.layerSession.refusal;
    // Même réponse qu'un calque verrouillé depuis le panneau des calques.
    lab.layerSession.refusal = (_, region) => (region === 'rightEyelid' ? 'Zone verrouillée.' : null);
    const result = await lab.traceGuide(overlay.strokes({ right: shape, left: shape }, ['right']), guide.LINER_TRACE);
    lab.layerSession.refusal = refusal;
    await calm();
    return { result, kept: lab.exportLook().strokes.length === count };
  });
  check('zone verrouillée : refus, rien de posé', locked.result === 'Zone verrouillée.' && locked.kept, locked.result);

  await page.locator('.liner-guide-card button[aria-pressed][aria-label*="yeux"]').click();
  await page.waitForTimeout(900);
  const closed = await page.evaluate(() => window.__op15.lab.options.faceMotion.eyes),
    tipClosed = await spot('right.tip');
  check('yeux fermés pour vérifier, le guide suit', closed === 'closed' && !!tipClosed);

  await page.keyboard.press('Escape');
  await page.waitForSelector('.liner-guide-card', { state: 'detached' });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => {
    const { lab } = window.__op15;
    return {
      tool: lab.options.tool,
      eyes: lab.options.faceMotion?.eyes,
      stored: localStorage.getItem('makeup-lab.face-motion.v1'),
      hook: lab.onPresented === null,
      layer: !!document.querySelector('.liner-guide-layer'),
    };
  });
  check(
    'fermeture : outil, yeux et préférence rendus',
    after.stored === before && after.hook && !after.layer && after.tool === 'deposit' && after.eyes !== 'closed',
    JSON.stringify({ ...after, stored: after.stored === before }),
  );
  check('aucune erreur de page', !errors.length, errors.join(' | '));
} catch (error) {
  failures.push('parcours');
  console.log('ÉCHEC parcours ·', String(error.message).slice(0, 500), errors.join(' | '));
} finally {
  await close();
}
console.log(failures.length ? `${failures.length} échec(s)` : 'tout est bon');
if (failures.length) process.exitCode = 1;
