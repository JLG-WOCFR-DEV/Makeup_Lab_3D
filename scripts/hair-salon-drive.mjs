// Salon de coiffure (hair-salon-v1) dans le vrai studio, piloté au pointeur ; des nombres seulement, aucune image du visage.
// Prérequis : serveur Vite via Portly (PROOF_URL). PART=tools,store,faces,mobile  STYLE=long-straight
// SHOT=<fichier.png> : capture de l'interface, canevas masqués.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.env.PROOF_URL ?? 'http://127.0.0.1:5194',
  parts = (process.env.PART ?? 'tools,store').split(','),
  style = process.env.STYLE ?? 'long-straight',
  mobile = parts.includes('mobile'),
  // Cheveux tout attachés : rien ne pend sous la mâchoire, les gestes visent donc le dessus du crâne.
  tied = ['atelier-low-bun', 'atelier-french-twist'].includes(style);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
  ...(mobile && { hasTouch: true, isMobile: true }),
});
await context.addInitScript(id => {
  if (sessionStorage.seeded) return;
  sessionStorage.seeded = '1';
  localStorage.setItem('makeup-lab-hair-v1', id);
  localStorage.setItem('makeup-lab.welcome.v1', 'closed');
}, style);
const page = await context.newPage(),
  errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
page.on(
  'console',
  m => m.type() === 'error' && !m.text().startsWith('Failed to load') && errors.push(m.text().slice(0, 400)),
);
let failed = 0;
const check = (name, ok, value) => {
  if (!ok) failed++;
  console.log(
    `${ok ? 'ok   ' : 'ÉCHEC'} ${name}`,
    JSON.stringify(value ?? null, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)),
  );
};
/** Attend une condition lue dans la page. */
const until = (test, arg, timeout = 40_000) => page.waitForFunction(test, arg, { timeout });
const free = () => until(() => window.__makeupLab?.canMutate() && !window.__makeupLab.surface?.hair?.scalpJob);
const ready = async () => {
  await free();
  await until(() => window.__makeupLab.surface.visibleHair);
  await page.waitForTimeout(300);
  await free();
};
/** Coiffure affichée : comptes, longueurs, bas des pointes, empreinte exacte des points. */
const read = () =>
  page.evaluate(() => {
    const lab = window.__makeupLab,
      hair = lab.surface.visibleHair,
      set = lab.hairSalon?.groom.set ?? hair.strandHair?.set;
    if (!set) return { tailored: hair.tailored, count: 0 };
    let hash = 2166136261,
      low = Infinity,
      roots = 0;
    const bits = new Uint32Array(set.points.buffer, set.points.byteOffset, set.points.length);
    for (const b of bits) hash = Math.imul(hash ^ b, 16777619);
    const tips = [];
    let sparse = 0;
    for (let s = 0; s < set.count; s++) {
      // Assez de points pour une boucle : un tous les 8,5 mm (curlSpacing), à 20 % près comme prepare().
      let length = 0;
      for (let i = set.starts[s] + 1; i < set.starts[s + 1]; i++)
        length += Math.hypot(...[0, 1, 2].map(k => set.points[i * 3 + k] - set.points[i * 3 - 3 + k]));
      const wanted = Math.min(40, Math.max(10, Math.ceil(length / 0.0085) + 1));
      if (length > 0.03 && set.starts[s + 1] - set.starts[s] < wanted * 0.8) sparse++;
      tips.push(set.points[(set.starts[s + 1] - 1) * 3 + 1]);
      roots = Math.imul(roots ^ Math.round(set.points[set.starts[s] * 3] * 1e6), 16777619);
    }
    for (const y of tips) low = Math.min(low, y);
    tips.sort((a, b) => a - b);
    const session = lab.hairSalon;
    return {
      tailored: hair.tailored,
      count: set.count,
      points: set.points.length / 3,
      sparse,
      hash: hash >>> 0,
      roots: roots >>> 0,
      low,
      tip: tips[tips.length >> 1],
      length: session?.groom.medianLength(session.settings.zone),
      stats: session && { ...session.stats },
      strokes: lab.strokeCount,
    };
  });
/** Point d'écran d'un point du repère des mèches. */
const at = point =>
  page.evaluate(p => {
    const lab = window.__makeupLab,
      root = lab.surface.visibleHair.root,
      v = lab.scene.position.clone().set(...p);
    root.updateWorldMatrix(true, false);
    root.localToWorld(v);
    lab.camera.updateMatrixWorld();
    v.project(lab.camera);
    const r = lab.renderer.domElement.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }, point);
const drag = async (from, to, steps = 12) => {
  const [a, b] = [await at(from), await at(to)];
  await page.mouse.move(...a);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps);
    await page.waitForTimeout(16);
  }
  const during = await read();
  if (!during.stats?.dabs)
    console.log(
      'pointeur sans effet',
      JSON.stringify(
        await page.evaluate(([x, y]) => {
          const lab = window.__makeupLab,
            salon = lab.hairSalon,
            e = document.elementFromPoint(x, y);
          return {
            x,
            y,
            sous: `${e?.tagName}.${e?.className}`,
            pointeur: salon?.pointer,
            pause: salon?.paused,
            libre: lab.canMutate(),
            touche: salon?.pick(x, y)?.at,
          };
        }, a),
      ),
    );
  await page.mouse.up();
  await page.waitForTimeout(60);
  return during;
};
const press = name => page.getByRole('button', { name, exact: true }).click();
const openSalon = async () => {
  if (!(await page.locator('.hair-gallery').isVisible()))
    await page.evaluate(() => document.querySelector('.inspector-toggle, [aria-controls="studio-inspector"]')?.click());
  await page.locator('.hair-gallery').waitFor({ state: 'visible', timeout: 15_000 });
  if (!(await page.locator('.hair-gallery[open]').count())) await page.locator('.hair-gallery > summary').click();
  await page.getByRole('button', { name: 'Coiffer cette coupe' }).click();
  const started = Date.now();
  await until(() => window.__makeupLab.hairSalon);
  return Date.now() - started;
};
try {
  const loaded = Date.now();
  await page.goto(`${base}/?step=hair`);
  await ready();
  console.log('page prête', Date.now() - loaded, 'ms');
  const opening = await openSalon(),
    start = await read();
  check('ouvre le salon depuis la galerie', start.tailored && start.count > 10_000, { opening, ...start });
  if (process.env.SHOT) {
    const veil = await page.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
    await page.screenshot({ path: process.env.SHOT });
    // Un canevas masqué ne reçoit plus les appuis.
    await veil.evaluate(node => node.remove());
  }
  const box = await page.locator('.hair-salon-card').boundingBox(),
    capsule = await page.locator('.tool-capsule').boundingBox();
  check('le panneau ne couvre pas la capsule', !box || !capsule || box.y + box.height <= capsule.y + 1, {
    box,
    capsule,
  });
  const small = await page.locator('.hair-salon-card').evaluate(card =>
    [...card.querySelectorAll('button, select, input:not([type=checkbox]), label.hair-salon-check, summary')]
      .filter(e => e.offsetParent)
      .map(e => [e.textContent.slice(0, 20) || e.type, e.getBoundingClientRect().height])
      .filter(([, h]) => h < 43.5),
  );
  check('cibles de 44 px', !small.length, small);
  if (parts.includes('tools')) {
    // Peigne : les pointes suivent, racines et longueurs restent.
    const during = await (tied
        ? drag([0.038, 1.696, 0.075], [0.061, 1.682, 0.056])
        : drag([0.08, 1.55, 0.06], [0.14, 1.6, 0.06])),
      combed = await read();
    check('peigne au pointeur', combed.hash !== start.hash && combed.roots === start.roots, {
      dab: during.stats.dabMs,
      touched: during.stats.touched,
      end: combed.stats.endMs,
      length: [start.length, combed.length],
    });
    await page.keyboard.press('Meta+z');
    await page.waitForTimeout(100);
    const undone = await read();
    check('⌘Z rend les points au bit près, sans toucher au maquillage', undone.hash === start.hash, {
      strokes: undone.strokes,
    });
    await page.keyboard.press('Meta+Shift+z');
    check('rétablit', (await read()).hash === combed.hash);
    // Ciseaux : un trait horizontal devant l'épaule, ou 2 cm au-dessus des pointes d'une coupe qui s'arrête plus haut
    // (le carré droit finit à 1,522 m : à 1,50 m, les ciseaux passaient sous les cheveux).
    await press('Couper');
    const before = await read(),
      level = Math.max(1.5, before.tip + 0.02);
    await (tied
      ? drag([0.038, 1.696, 0.075], [-0.017, 1.701, 0.083], 16)
      : drag([0.03, level, 0.08], [0.16, level, 0.05], 16));
    const cut = await read();
    check(
      'coupe où passe le pinceau',
      cut.hash !== before.hash && cut.length <= before.length && cut.roots === before.roots,
      {
        level: tied ? null : level,
        points: [before.points, cut.points],
        dab: cut.stats.dabMs,
        end: cut.stats.endMs,
      },
    );
    // Appui à côté de la tête : la vue tourne, la coiffure ne bouge pas.
    const camera = () => page.evaluate(() => window.__makeupLab.camera.position.toArray()),
      eye = await camera();
    await page.mouse.move(330, 330);
    await page.mouse.down();
    await page.mouse.move(420, 330, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const turned = await camera();
    check(
      'un appui dans le vide tourne la vue',
      Math.hypot(...turned.map((v, i) => v - eye[i])) > 0.5 && (await read()).hash === cut.hash,
    );
    await page.evaluate(() => window.__makeupLab.view('front'));
    await page.waitForTimeout(300);
    // Coupe au trait, puis tête entière.
    await page.locator('.hair-salon-card summary', { hasText: 'Coupe au trait' }).click();
    await page.getByRole('button', { name: 'Couper au trait' }).click();
    const bob = await read();
    check('coupe au trait au menton', bob.low > 1.5 && (tied || bob.tip < 1.6), { low: bob.low, tip: bob.tip });
    const straight = await read();
    await press('Boucler');
    await page.getByRole('button', { name: 'Boucler toute la tête' }).click();
    const curled = await read();
    // Une coupe déjà ondulée a d'avance les points d'une boucle ; les autres doivent en gagner. Une mèche sur mille au plus en manque (arrondi de longueur).
    check(
      'boucle toute la tête',
      (tied ? curled.hash !== straight.hash : curled.tip > straight.tip) &&
        curled.sparse <= curled.count / 1000 &&
        (curled.points > straight.points || !straight.sparse),
      {
        points: [straight.points, curled.points],
        sparse: [straight.sparse, curled.sparse],
        tip: [straight.tip, curled.tip],
        end: curled.stats.endMs,
      },
    );
    await page.locator('.hair-salon-card summary', { hasText: 'Coiffages' }).click();
    await press('Frange droite');
    check('frange toute prête', (await read()).hash !== curled.hash);
    // Fer maintenu sans bouger : il agit tant qu'on appuie.
    await press('Lisser');
    const hold = await read(),
      [x, y] = await at([0.075, 1.58, 0.05]);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.mouse.up();
    check('appui maintenu', (await read()).hash !== hold.hash);
  }
  if (parts.includes('store')) {
    // Après PART=tools, la section est déjà ouverte.
    if (!(await page.getByRole('button', { name: 'Raie à gauche', exact: true }).isVisible()))
      await page.locator('.hair-salon-card summary', { hasText: 'Coiffages' }).click();
    await press('Raie à gauche');
    const own = await read();
    // Le brouillon s'écrit seul ; un rechargement rend la même coiffure.
    await until(() => localStorage.getItem('makeup-lab.hair-custom.v1')?.endsWith(':draft'));
    // Un brouillon plus ancien peut déjà exister : on laisse passer celui du dernier geste.
    await page.waitForTimeout(3000);
    await page.reload();
    await ready();
    const again = await read();
    check(
      'retrouve le travail après un rechargement',
      again.tailored && again.points === own.points && Math.abs(again.tip - own.tip) < 0.001,
      {
        points: [own.points, again.points],
        tip: [own.tip, again.tip],
      },
    );
    await openSalon();
    await page.locator('.hair-salon-card summary', { hasText: 'Enregistrer' }).click();
    await page.getByLabel('Nom de la coiffure').fill('Essai');
    await page.locator('.hair-salon-save').getByRole('button', { name: 'Enregistrer' }).click();
    await until(() => localStorage.getItem('makeup-lab.hair-custom.v1')?.includes(':style-'));
    await page.getByRole('button', { name: 'Fermer le salon' }).click();
    await until(() => !window.__makeupLab.hairSalon);
    await page.evaluate(() => document.querySelector('.inspector-toggle, [aria-controls="studio-inspector"]')?.click());
    await page.locator('.hair-gallery').waitFor({ state: 'visible' });
    if (!(await page.locator('.hair-gallery[open]').count())) await page.locator('.hair-gallery > summary').click();
    const mine = await page.locator('.hair-custom').allInnerTexts(),
      thumb = await page.locator('.hair-custom img').first().getAttribute('src');
    check('range la coiffure dans la galerie', mine.some(t => t.includes('Essai')) && thumb?.startsWith('data:image'), {
      mine,
      thumb: thumb?.length,
    });
    // Le pinceau lit les mèches affichées, pas les cartes de la coupe d'origine.
    const native = async id => {
      await page.locator(`.hair-gallery input[value="${id}"]`).evaluate(input => input.click());
      await page.waitForTimeout(200);
      await ready();
    };
    await native(style);
    const original = await read();
    check('la coupe livrée revient', !original.tailored, original);
    const id = await page.locator('.hair-custom input').first().getAttribute('value');
    await native(id);
    check('la coiffure enregistrée revient', (await read()).tailored);
    const essai = page.locator('.hair-custom', { hasText: 'Essai' });
    // Une coupe Epic ne s'exporte pas ; une coupe dessinée, si.
    check(
      'export permis aux seules coupes dessinées',
      (await essai.getByRole('button', { name: /^Export/ }).isEnabled()) === style.startsWith('atelier-'),
    );
    await essai.getByRole('button', { name: /^Supprimer/ }).click();
    await essai.getByRole('button', { name: /^Confirmer/ }).click();
    // La coupe livrée revient d'abord : une coupe dessinée se charge en plus de 400 ms.
    const erased = Date.now(),
      left = () => page.locator('.hair-custom', { hasText: 'Essai' }).count();
    while ((await left()) && Date.now() - erased < 5_000) await page.waitForTimeout(50);
    check('supprime après confirmation', !(await left()), { ms: Date.now() - erased });
  }
  if (parts.includes('faces')) {
    await page.locator('.hair-salon-card summary', { hasText: 'Coupe au trait' }).click();
    await page.getByRole('button', { name: 'Couper au trait' }).click();
    // Sous le trait, la peau du cou redevient accessible au pinceau ; dessus, les mèches l'arrêtent.
    const probe = points =>
      page.evaluate(list => {
        const lab = window.__makeupLab,
          hair = lab.surface.visibleHair,
          ray = lab.raycaster.clone?.() ?? new lab.raycaster.constructor();
        ray.layers.mask = lab.raycaster.layers.mask;
        return list.map(p => {
          const target = hair.root.localToWorld(lab.scene.position.clone().set(...p)),
            from = target.clone().sub(lab.camera.position).normalize();
          ray.set(lab.camera.position, from);
          const hits = [];
          for (const m of [hair.strandHair.mesh, ...hair.cards]) m.raycast(ray, hits);
          return hits.length;
        });
      }, points);
    const seen = await probe([tied ? [0.038, 1.696, 0.075] : [0.075, 1.6, 0.05], [0.09, 1.44, 0.06]]);
    check('le pinceau lit les mèches coupées', seen[0] > 0 && seen[1] === 0, seen);
    await until(() => localStorage.getItem('makeup-lab.hair-custom.v1')?.endsWith(':draft'));
    await page.getByRole('button', { name: 'Fermer le salon' }).click();
    await until(() => !window.__makeupLab.hairSalon);
    for (const face of (process.env.FACES ?? 'aoi,lani').split(',')) {
      await page.evaluate(id => window.__makeupLab.switchAvatar('metahuman', id), face);
      await ready();
      const r = await read(),
        stats = await page.evaluate(() => window.__makeupLab.surface.visibleHair.strandStats);
      check(`${face} : porte la coiffure sur mesure`, r.tailored && r.count > 10_000, { low: r.low, stats });
    }
  }
  if (mobile) {
    await page.waitForTimeout(800);
    const head = await at([0, 1.66, 0.1]),
      chin = await at([0, 1.53, 0.1]);
    check('la tête entière reste au-dessus du panneau', box.y > chin[1], { panneau: box, front: head, menton: chin });
    const [x, y] = await at([0.06, 1.69, 0.06]),
      before = await read(),
      cdp = await context.newCDPSession(page),
      touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x, y, id: 1 }]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [{ x: x + i * 5, y: y + i * 2, id: 1 }]);
      await page.waitForTimeout(20);
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(100);
    check('peigne au doigt', (await read()).hash !== before.hash);
  }
} catch (error) {
  failed++;
  console.log('ÉCHEC', String(error).slice(0, 600));
}
console.log('erreurs', JSON.stringify([...new Set(errors)].slice(0, 6)));
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
