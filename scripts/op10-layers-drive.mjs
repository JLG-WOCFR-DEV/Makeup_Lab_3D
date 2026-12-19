// OP-10 · layer-session-v1 — corriger un détail sans refaire le look, par les vrais boutons du panneau Calques.
// Aucun aperçu (zone isolée, teinte essayée) ne change le look ni les gestes ; le quitter rend la même image ; une
// opacité liée s'annule des deux côtés ; un côté verrouillé ne reçoit ni geste, ni miroir, ni réglage.
// Prérequis : serveur Vite du studio via Portly (PROOF_URL, par défaut http://localhost:5194/).
// PROFILE=desktop (1440 × 900) | mobile (390 × 844, tactile). PAINT=cpu pour le repli CPU.
// Les images sont comparées par le script ; aucune n'est enregistrée. Contexte Chrome jetable.
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/',
  mobile = process.env.PROFILE === 'mobile',
  paint = process.env.PAINT === 'cpu' ? '&paint=cpu' : '',
  root = `/@fs${process.cwd()}`;
const checks = [];
const check = (name, ok, value) => {
  checks.push(!!ok);
  console.log(`${ok ? 'ok ' : 'KO '} ${name} ${value === undefined ? '' : JSON.stringify(value)}`);
};
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  reducedMotion: 'reduce',
});
const page = await context.newPage(),
  errors = [];
page.setDefaultTimeout(8_000);
page.on('pageerror', error => errors.push(String(error).slice(0, 300)));
await page.addInitScript(() => {
  localStorage.setItem('makeup-lab.welcome.v1', 'closed');
  localStorage.setItem('makeup-lab.step.v1', 'complexion');
});
try {
  await page.goto(`${url}?layout=immersive${paint}`);
  await page.waitForFunction(
    () => {
      const state = window.__makeupLab?.snapshot;
      return state?.error || (state?.interactive && !state.completingStartup);
    },
    null,
    { timeout: 180_000 },
  );
  // Étude : blush sur les deux joues et rouge sur la lèvre, gestes identiques à chaque exécution.
  await page.evaluate(async root => {
    const lab = window.__makeupLab,
      domain = await import(`${root}/packages/domain/src/index.ts`),
      { wideBrowsLook } = await import(`${root}/packages/domain/src/outer-skin.ts`),
      { parseLook } = await import(`${root}/packages/domain/src/parse-look.ts`);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const calm = async () => {
      for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++) await wait(20);
      await wait(250);
    };
    const shade = id => domain.skinApplicationProduct(domain.catalogEntry(id).product),
      blush = shade('blush-rose'),
      lipstick = shade('lipstick-carmin');
    let look = wideBrowsLook(domain.deferredLayersLook(domain.createStudyLook([blush, lipstick])));
    look = domain.withProductLayers(look, blush, ['rightCheek', 'leftCheek']);
    look = domain.withProductLayers(look, lipstick, ['lowerLip']);
    const layer = (product, region) =>
      look.layers.find(entry => entry.productId === product.id && entry.region === region).id;
    for (const [id, u, v] of [
      [layer(blush, 'rightCheek'), 0.27, 0.48],
      [layer(blush, 'leftCheek'), 0.71, 0.48],
      [layer(lipstick, 'lowerLip'), 0.49, 0.28],
    ])
      for (let pass = 0; pass < 3; pass++)
        look.strokes.push({
          id: `${id}-${pass}`,
          layerId: id,
          mode: 'deposit',
          applicator: 'soft-brush',
          radiusUV: 0.045,
          load: 0.8,
          seed: 42,
          material: { model: 'surface-film-v1' },
          transfer: { model: 'finite-brush-v2', flow: 1 },
          surface: { model: 'continuous-skin-v1', layerIds: [id] },
          samples: Array.from({ length: 8 }, (_, i) => ({
            uv: { u: u + i * 0.003, v },
            tMs: i * 36,
            simulationTick: 0,
            pressure: 0.9,
            angleRad: 0,
          })),
        });
    await calm();
    await lab.load(parseLook(JSON.stringify(look)));
    await calm();
    const pixels = async () => {
      lab.renderRequested = true;
      await wait(500);
      const image = await createImageBitmap(await (await fetch(lab.screenshot())).blob()),
        surface = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
      surface.drawImage(image, 0, 0);
      return surface.getImageData(0, 0, image.width, image.height);
    };
    const shots = {};
    window.__op10 = {
      wait,
      calm,
      ids: {
        blush: blush.id,
        lipstick: lipstick.id,
        right: layer(blush, 'rightCheek'),
        left: layer(blush, 'leftCheek'),
        lip: layer(lipstick, 'lowerLip'),
      },
      shoot: async name => {
        await calm();
        shots[name] = await pixels();
      },
      diff: (a, b) => {
        const p = shots[a].data,
          q = shots[b].data;
        let changed = 0,
          max = 0,
          sum = 0;
        for (let i = 0; i < p.length; i += 4) {
          const d = Math.max(...[0, 1, 2].map(k => Math.abs(p[i + k] - q[i + k])));
          max = Math.max(max, d);
          sum += d;
          if (d > 2) changed++;
        }
        return { changed, max, mean: +(sum / (p.length / 4)).toFixed(4) };
      },
      state: () => {
        const look = lab.exportLook();
        return {
          text: JSON.stringify(look),
          strokes: look.strokes.length,
          swaps: look.shadeSwaps?.length ?? 0,
          opacity: Object.fromEntries(
            look.layers.filter(entry => entry.productId === blush.id).map(entry => [entry.region, entry.opacity]),
          ),
          session: lab.snapshot.layerSession,
          canUndo: lab.snapshot.canUndo,
        };
      },
      /** Empreinte des champs d'un calque. */
      field: async id => {
        const { checkpoint } = await lab.captureProject(),
          tile = checkpoint.layout.tiles.find(entry => entry.id === id),
          data = checkpoint.material.slice(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4);
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].join('.');
      },
    };
  }, root);
  const call = (name, ...args) => page.evaluate(([name, args]) => window.__op10[name](...args), [name, args]);
  const state = () => call('state'),
    ids = await page.evaluate(() => window.__op10.ids);
  const bar = () => page.locator('.layer-preview');
  const press = async target => {
    await target.scrollIntoViewIfNeeded();
    if (mobile) await target.tap();
    else await target.click();
    await call('calm');
  };
  const panel = () => page.locator('details.layers-section');
  const openPanel = async () => {
    if ((await panel().count()) && (await panel().first().isVisible())) return;
    await press(page.locator(mobile ? '.layers-toggle' : '.tool-overlay-layers').first());
    await panel().waitFor();
  };
  const group = async label => {
    await openPanel();
    if (!(await panel().evaluate(node => node.open))) await press(panel().locator('> summary'));
    const found = page.locator('.layer-group', { hasText: label }).first();
    if (!(await found.evaluate(node => node.open))) await press(found.locator('> summary > span'));
    return found;
  };
  const shoot = async name => {
    if (!mobile) await page.mouse.move(700, 4);
    await call('shoot', name);
  };
  const row = id => page.locator(`[data-layer="${id}"]`);

  const blushGroup = await group('Blush');
  const before = await state();
  await shoot('base');
  await shoot('again');
  const noise = await call('diff', 'base', 'again');
  check('image de référence stable', noise.changed === 0, noise);

  // 1. Isoler une zone, puis revenir.
  await press(row(ids.left).locator('.layer-isolate'));
  await shoot('isolated');
  const isolated = await state(),
    isolatedDiff = await call('diff', 'base', 'isolated');
  check('isoler : seule la zone reste, l’image change', isolatedDiff.changed > 50, isolatedDiff);
  check('isoler : look identique, aucun geste', isolated.text === before.text);
  check('isoler : état annoncé', isolated.session.isolated?.join() === ids.left && (await bar().isVisible()));
  const layout = await page.evaluate(() => {
    const box = selector => document.querySelector(selector)?.getBoundingClientRect(),
      own = box('.layer-preview'),
      capsule = box('.tool-capsule');
    const small = [...document.querySelectorAll('.layer-preview button, .layers-section button, .layers-section input')]
      .filter(node => node.offsetParent && !node.closest('[popover]'))
      .map(node => [node.getAttribute('aria-label') ?? node.textContent, node.getBoundingClientRect()])
      .filter(([, rect]) => rect.height < 43.5 || (rect.width > 0 && rect.width < 43.5))
      .map(([name, rect]) => `${name} ${rect.width.toFixed(0)}×${rect.height.toFixed(0)}`);
    const covered = [...document.querySelectorAll('.layer-preview button')].filter(node => {
      const rect = node.getBoundingClientRect();
      return !node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }).length;
    const section = document.querySelector('details.layers-section'),
      scroller = section.closest('.layers-menu, aside') ?? section;
    return {
      inside: own.left >= 0 && own.right <= innerWidth && own.top >= 0 && own.bottom <= innerHeight,
      aboveCapsule: !capsule || own.bottom <= capsule.top,
      covered,
      small: [...new Set(small)],
      overflow: scroller.scrollWidth - scroller.clientWidth,
    };
  });
  check(
    'bandeau visible, cibles de 44 px, panneau sans débordement',
    layout.inside && layout.aboveCapsule && !layout.covered && !layout.small.length && layout.overflow <= 0,
    layout,
  );
  await press(bar().getByRole('button', { name: 'Tout réafficher' }));
  await shoot('back');
  const back = await call('diff', 'base', 'back');
  check('quitter l’isolement : image identique', back.changed === 0 && back.max === 0, back);
  check('quitter l’isolement : bandeau retiré', (await bar().count()) === 0);

  // 2. Essayer une teinte, quitter, puis la garder et annuler.
  await openPanel();
  const swap = blushGroup.locator('.shade-swap');
  if (!(await swap.evaluate(node => node.open))) await press(swap.locator('> summary'));
  const preview = () => swap.locator('.shade-preview:not(:disabled)').last();
  const historyBefore = await page.evaluate(() => window.__makeupLab.strokeCount);
  await press(preview());
  await shoot('tried');
  const tried = await state(),
    triedDiff = await call('diff', 'base', 'tried');
  check('essai de teinte : l’image change', triedDiff.changed > 50, {
    ...triedDiff,
    teinte: tried.session.shade?.label,
  });
  check(
    'essai de teinte : look et gestes identiques',
    tried.text === before.text && historyBefore === (await page.evaluate(() => window.__makeupLab.strokeCount)),
  );
  await press(bar().getByRole('button', { name: 'Quitter l’aperçu' }));
  await shoot('untried');
  const untried = await call('diff', 'base', 'untried');
  check('quitter l’essai : image identique', untried.changed === 0 && untried.max === 0, untried);
  await openPanel();
  await press(preview());
  await press(bar().getByRole('button', { name: 'Garder cette teinte' }));
  await page.waitForFunction(() => window.__makeupLab.exportLook().shadeSwaps?.length === 1, null, { timeout: 60_000 });
  await shoot('kept');
  const kept = await state();
  check('garder la teinte : un remplacement, mêmes gestes', kept.swaps === 1 && kept.strokes === before.strokes);
  // L'essai montre la matière déjà posée ; « garder » rejoue les gestes avec les propriétés de la nouvelle teinte.
  const keptDiff = await call('diff', 'tried', 'kept');
  check('teinte gardée proche de l’essai', keptDiff.mean < triedDiff.mean, keptDiff);
  await page.evaluate(() => window.__makeupLab.undo());
  await shoot('undone');
  const undone = await call('diff', 'base', 'undone');
  check('annuler le remplacement : teinte d’avant', (await state()).swaps === 0 && undone.max <= 1, undone);

  // 3. Opacité liée des deux côtés, par le curseur, au clavier.
  await group('Blush');
  const slide = async (id, keys) => {
    const input = row(id).locator('input[type=range]');
    await input.focus();
    for (const key of keys) await page.keyboard.press(key);
    await call('calm');
  };
  await slide(ids.right, ['PageDown']);
  const apart = (await state()).opacity;
  check('sans lien : un seul côté change', apart.rightCheek === 0.9 && apart.leftCheek === 1, apart);
  await press(page.locator('.layer-link'));
  check('lien annoncé', /Joue gauche, Joue droite/.test(await row(ids.left).locator('.layer-linked-to').innerText()));
  await slide(ids.left, ['PageDown', 'PageDown', 'PageDown']);
  const together = (await state()).opacity;
  check('liés : même valeur des deux côtés', together.leftCheek === together.rightCheek && together.leftCheek < 0.9, {
    ...together,
  });
  let steps = 0;
  while ((await state()).opacity.leftCheek !== 1 && steps++ < 6) {
    await page.evaluate(() => window.__makeupLab.undo());
    await call('calm');
  }
  const unlinked = await state();
  check(
    'annuler le réglage lié : valeurs initiales des deux côtés, gestes intacts',
    unlinked.opacity.leftCheek === 1 && unlinked.opacity.rightCheek === 0.9 && unlinked.strokes === before.strokes,
    { steps, ...unlinked.opacity },
  );
  await page.evaluate(() => window.__makeupLab.redo());
  await call('calm');
  const again = (await state()).opacity;
  check('rétablir agit des deux côtés', again.leftCheek === again.rightCheek && again.leftCheek < 1, again);
  while ((await state()).opacity.rightCheek !== 1) {
    await page.evaluate(() => window.__makeupLab.undo());
    await call('calm');
  }
  await shoot('opacity-back');
  const opacityBack = await call('diff', 'base', 'opacity-back');
  check('après annulation des opacités : même image', opacityBack.max <= 1, opacityBack);

  // 4. Verrou : joue droite.
  await group('Blush');
  const rightField = await call('field', ids.right);
  await press(row(ids.right).locator('.layer-lock'));
  const lockedRow = await row(ids.right).evaluate(node => ({
    erase: node.querySelector('.layer-erase').disabled,
    opacity: node.querySelector('input').disabled,
    text: node.innerText.replace(/\s+/g, ' '),
  }));
  check(
    'zone verrouillée : effacer et opacité bloqués, état écrit',
    lockedRow.erase && lockedRow.opacity && /Verrouillé/.test(lockedRow.text),
    lockedRow,
  );
  await slide(ids.left, ['PageDown']);
  const guarded = (await state()).opacity;
  check(
    'réglage lié : le côté verrouillé garde son opacité',
    guarded.leftCheek < 1 && guarded.rightCheek === 1,
    guarded,
  );
  await page.evaluate(() => window.__makeupLab.undo());
  await call('calm');
  if (!mobile) await page.keyboard.press('Escape');
  const pointer = async (u, v, symmetry) => {
    await page.evaluate(
      async ([productId, symmetry]) => {
        const lab = window.__makeupLab;
        await window.__op10.calm();
        lab.setOptions({
          ...lab.options,
          productId,
          tool: 'deposit',
          radius: 0.02,
          pressure: 0.6,
          before: false,
          brushSymmetry: symmetry,
        });
        lab.view('front');
        await window.__op10.wait(500);
      },
      [ids.blush, symmetry],
    );
    const points = await page.evaluate(
      ([u, v]) =>
        Array.from({ length: 6 }, (_, i) => window.__makeupLab.screenPoint({ u: u + i * 0.005, v }, 'skin')).filter(
          Boolean,
        ),
      [u, v],
    );
    const count = (await state()).strokes;
    await page.mouse.move(points[0].x, points[0].y);
    await page.waitForTimeout(250);
    const hover = await page.evaluate(() => window.__makeupLab.snapshot.hover?.label);
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 4 });
    const during = await page.evaluate(() => window.__makeupLab.snapshot.region);
    await page.mouse.up();
    await call('calm');
    await page.waitForTimeout(300);
    return { points: points.length, added: (await state()).strokes - count, hover, during };
  };
  const refused = await pointer(0.27, 0.48, false);
  check(
    'peindre la zone verrouillée : aucun geste, raison lisible',
    refused.points > 3 && refused.added === 0 && /verrouillée/.test(`${refused.hover} ${refused.during}`),
    refused,
  );
  const mirrored = await pointer(0.71, 0.48, true);
  check('peindre l’autre côté avec le miroir : un geste, pas de miroir', mirrored.added >= 1, mirrored);
  const touched = await page.evaluate(
    ([right, from]) =>
      window.__makeupLab
        .exportLook()
        .strokes.slice(from)
        .some(s => s.layerId === right || s.surface?.layerIds.includes(right)),
    [ids.right, before.strokes],
  );
  check('zone verrouillée : champ identique au bit près', !touched && rightField === (await call('field', ids.right)));
  // 5. Peindre met fin à l'aperçu ; rien de la session n'entre dans le look.
  await page.evaluate(id => window.__makeupLab.isolateLayers([id]), ids.lip);
  await call('calm');
  const resumed = await pointer(0.71, 0.5, false),
    after = await state();
  check(
    'peindre pendant un isolement : geste posé sur l’étude entière',
    resumed.added >= 1 && after.session.isolated === null,
    resumed,
  );
  check(
    'look sans trace de la session',
    !/isolated|locked|linked/.test(after.text) && JSON.parse(after.text).layers.every(layer => layer.visible),
  );
  check('aucune erreur de page', errors.length === 0, errors);
} catch (error) {
  check('parcours mené à terme', false, String(error.stack ?? error).slice(0, 900));
  console.log(errors);
} finally {
  await browser.close();
}
const failed = checks.filter(ok => !ok).length;
console.log(
  `${checks.length - failed}/${checks.length} contrôles · ${mobile ? 'mobile' : 'bureau'} · ${paint ? 'CPU' : 'GPU'}`,
);
process.exitCode = failed ? 1 : 0;
