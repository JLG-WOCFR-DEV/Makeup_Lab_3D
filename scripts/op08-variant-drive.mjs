// OP-08 · variant-compare-v1 — « Essayer une variante » dans le vrai studio, IndexedDB réel, sans capture d'écran :
// l'original est enregistré avant toute modification et reste identique (modification, échec d'écriture, annulation,
// réouverture) ; comparer sans rien changer donne deux images identiques ; un changement de lumière seul ne modifie pas
// le look et refuse la comparaison ; « Garder les deux » crée deux entrées liées lisibles par le lecteur actuel ;
// « Revenir à l'original » avertit puis restaure les champs exacts ; départ depuis un point de la frise.
// Prérequis : serveur Vite du studio via Portly (PROOF_URL, par défaut http://localhost:5194/).
// PROFILE=desktop (1440 × 900, souris + clavier) | mobile (390 × 844, tactile, menu Plus). PAINT=cpu pour le repli CPU.
// Contexte Chrome jetable : la galerie de l'utilisateur n'est ni lue ni écrite.
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
const profile = process.env.PROFILE ?? 'desktop',
  mobile = profile === 'mobile';
const paint = process.env.PAINT === 'cpu' ? '&paint=cpu' : '';
const root = `/@fs${process.cwd()}`;
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});

/** Pannes d'IndexedDB activables, installées avant le studio. */
function instrument() {
  window.__op08 = { failWrites: false };
  for (const method of ['add', 'put']) {
    const original = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function (...args) {
      const request = original.apply(this, args);
      // Comme un quota plein : le navigateur annule la transaction, sans exception dans la page.
      if (window.__op08.failWrites && this.name === 'archives' && args[1] !== 'recovery') this.transaction.abort();
      return request;
    };
  }
}

const report = { profile, paint: paint ? 'cpu' : 'gpu', viewport: mobile ? '390x844' : '1440x900' };
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
  reducedMotion: 'reduce',
  acceptDownloads: true,
});
await context.addInitScript(instrument);
const page = await context.newPage(),
  errors = [];
page.on('pageerror', error => errors.push(String(error)));
// Le plein écran à îlots est la mise en page par défaut ; l'accueil est fermé pour aller droit au studio.
await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
await page.goto(`${url}?layout=immersive${paint}`);
await page.waitForFunction(
  () => {
    const lab = window.__makeupLab;
    return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
  },
  null,
  { timeout: 300_000 },
);
assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);

await page.evaluate(async root => {
  const domain = await import(`${root}/packages/domain/src/index.ts`),
    lab = window.__makeupLab;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const hex = async bytes =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  const join = parts => {
    const total = parts.reduce((sum, part) => sum + part.byteLength, 0),
      out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      out.set(new Uint8Array(part.buffer ?? part, part.byteOffset ?? 0, part.byteLength), at);
      at += part.byteLength;
    }
    return out;
  };
  /** Empreinte des gestes, produits et champs (titre exclu : l'original enregistré porte « · original »). */
  const projectHash = async project => {
    const { look, checkpoint } = project;
    const text = new TextEncoder().encode(
      JSON.stringify([look.products, look.layers, look.strokes, 'shadeSwaps' in look ? look.shadeSwaps : null]),
    );
    const brush = new TextEncoder().encode(
      JSON.stringify(checkpoint.brush ?? null, (_, value) => (ArrayBuffer.isView(value) ? Array.from(value) : value)),
    );
    return hex(join([text, checkpoint.scalar, checkpoint.material, brush]));
  };
  const library = () =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open('makeup-lab-look-library', 1);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('entries', { keyPath: 'id' });
        request.result.createObjectStore('archives');
      };
      request.addEventListener('success', () => {
        const database = request.result,
          transaction = database.transaction(['entries', 'archives'], 'readonly');
        const entries = transaction.objectStore('entries').getAll(),
          archives = transaction.objectStore('archives').getAll(),
          keys = transaction.objectStore('archives').getAllKeys();
        transaction.oncomplete = () => {
          database.close();
          const byId = new Map(keys.result.map((key, i) => [key, archives.result[i]]));
          resolve(
            entries.result
              .filter(entry => entry.id !== 'recovery' && !entry.deleted)
              .map(({ thumbnail: _thumbnail, ...entry }) => ({ ...entry, archive: byId.get(entry.id) })),
          );
        };
      });
    });
  const { decodeProject } = await import(`${root}/packages/project-io/src/archive.ts`);
  window.__variant = {
    wait,
    calm: async () => {
      for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++) await wait(20);
    },
    current: async () => projectHash(await lab.captureProject()),
    entries: async () =>
      Promise.all(
        (await library()).map(async ({ archive, ...entry }) => ({
          ...entry,
          bytes: archive?.byteLength ?? 0,
          sha: archive ? await hex(archive) : null,
          zip: archive ? new TextDecoder().decode(new Uint8Array(archive, 0, 2)) : null,
          project: archive ? await projectHash(await decodeProject(new Uint8Array(archive))) : null,
          strokes: archive ? (await decodeProject(new Uint8Array(archive))).look.strokes.length : null,
        })),
      ),
    lookText: () => JSON.stringify(lab.exportLook()),
    /** Écarts entre les deux images de la comparaison ouverte (original à gauche, variante à droite). */
    imageDiff: () => {
      const before = document.querySelector('.comparison-before canvas'),
        after = document.querySelector('.comparison-image:not(.comparison-before) canvas');
      if (!before || !after) return null;
      const read = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const a = read(before),
        b = read(after);
      let changed = 0,
        max = 0,
        minY = Infinity,
        maxY = -1;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (d > max) max = d;
        if (d > 2) {
          changed++;
          const y = Math.floor(i / 4 / before.width);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
      return {
        size: [before.width, before.height, after.width, after.height],
        changed,
        share: changed / (a.length / 4),
        max,
        rows: maxY >= 0 ? [minY / before.height, maxY / before.height] : null,
      };
    },
  };
  for (const id of ['blush-rose', 'rouge-framboise']) {
    const product = domain.skinApplicationProduct(domain.catalogEntry(id).product);
    if (!lab.exportLook().products.some(entry => entry.id === product.id)) await lab.addProduct(product);
    await window.__variant.calm();
  }
  window.__variant.products = lab.exportLook().products.map(product => product.id);
  lab.view('front');
  await wait(600);
}, root);

const products = await page.evaluate(() => window.__variant.products);
const blush = products.find(id => id.startsWith('blush-rose')),
  rouge = products.find(id => id.startsWith('rouge-framboise'));
assert.ok(blush && rouge, `produits ${products}`);

/** Un vrai glisser au pointeur (souris ou doigt) le long de points UV. */
async function stroke(productId, uvs, label, pressure = 0.6) {
  await page.evaluate(
    async ([productId, pressure]) => {
      const lab = window.__makeupLab;
      await window.__variant.calm();
      lab.setOptions({
        ...lab.options,
        productId,
        tool: 'deposit',
        view: 'material',
        radius: 0.02,
        pressure,
        before: false,
      });
    },
    [productId, pressure],
  );
  const points = await page.evaluate(
    uvs => uvs.map(uv => window.__makeupLab.screenPoint(uv, 'skin')).filter(Boolean),
    uvs,
  );
  assert.ok(points.length >= uvs.length - 1, `${label} : points écran ${points.length}/${uvs.length}`);
  const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await page.mouse.move(points[0].x, points[0].y);
  await page.waitForTimeout(80);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(n => window.__makeupLab.exportLook().strokes.length > n, before, { timeout: 60_000 });
  await page.evaluate(() => window.__variant.calm());
}
const cheek = row => Array.from({ length: 8 }, (_, i) => ({ u: 0.26 + i * 0.006, v: 0.44 + 0.02 * row }));
// Trois passages sur la bouche (repères de `levres_centre` des recettes), de commissure à commissure.
const lips = v => Array.from({ length: 9 }, (_, i) => ({ u: 0.468 + i * 0.008, v }));
const LIP_ROWS = [0.292, 0.298, 0.318, 0.324];
const hash = () => page.evaluate(() => window.__variant.current());
const entries = () => page.evaluate(() => window.__variant.entries());
const bar = () =>
  page.evaluate(() => {
    const node = document.querySelector('.variant-bar');
    return node ? { phase: node.dataset.phase, original: node.dataset.original, image: node.dataset.image } : null;
  });
const waitPhase = (phase, timeout = 120_000) =>
  page.waitForFunction(p => document.querySelector('.variant-bar')?.dataset.phase === p, phase, { timeout });
const press = async selector => {
  // Tactile sur mobile, clavier (focus + Entrée) sur bureau : les deux chemins réels des boutons.
  const target = page.locator(selector).first();
  await target.waitFor({ state: 'visible', timeout: 30_000 });
  if (mobile) await target.tap();
  else {
    await target.focus();
    await page.keyboard.press('Enter');
  }
};
const variantButton = name => `.variant-bar button:has-text("${name}")`;

/** Menu Aperçu (bureau) ou menu Plus (mobile). */
async function startFromMenu() {
  if (mobile) {
    await press('.more-toggle');
    await press('.mobile-more-item:has-text("Essayer une variante")');
  } else {
    await page.click('.stage-menu-trigger, button[aria-haspopup="menu"]:has-text("Aperçu")');
    await page.click('[role="menuitem"]:has-text("Une variante du look")');
  }
  await page.waitForSelector('.variant-bar', { timeout: 30_000 });
}
async function openComparison() {
  await press(variantButton('Comparer à l’original'));
  await page.waitForFunction(
    () =>
      document.querySelector('.comparison-dialog .comparison-viewport canvas') ||
      document.querySelector('.variant-mismatch, .comparison-dialog [role="alert"]'),
    null,
    { timeout: 120_000 },
  );
}
const closeComparison = async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.comparison-dialog'), null, { timeout: 10_000 });
};
const layoutCheck = () =>
  page.evaluate(() => {
    const box = element => element?.getBoundingClientRect();
    const node = document.querySelector('.variant-bar'),
      own = box(node),
      capsule = box(document.querySelector('.tool-capsule'));
    const overlap = (a, b) =>
      a && b
        ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
        : 0;
    const buttons = [...node.querySelectorAll('button')].map(button => box(button));
    const covered = [...node.querySelectorAll('button')].filter(button => {
      const r = box(button),
        hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !button.contains(hit);
    }).length;
    return {
      bar: [Math.round(own.left), Math.round(own.top), Math.round(own.width), Math.round(own.height)],
      inside: own.left >= 0 && own.top >= 0 && own.right <= innerWidth && own.bottom <= innerHeight,
      capsuleOverlap: overlap(own, capsule),
      minTarget: Math.min(...buttons.map(r => Math.min(r.width, r.height))),
      covered,
    };
  });

try {
  // 1. L'original : deux touches de blush.
  await stroke(blush, cheek(0), 'blush 1');
  await stroke(blush, cheek(2), 'blush 2');
  const original = await hash();
  const originalStrokes = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  const originalStrokesText = await page.evaluate(() => JSON.stringify(window.__makeupLab.exportLook().strokes));

  // 2. Échec d'écriture au départ : l'étude reste telle quelle, l'export est proposé, rien n'est ajouté.
  await page.evaluate(() => (window.__op08.failWrites = true));
  await startFromMenu();
  await waitPhase('failed');
  const failure = await page.evaluate(() => document.querySelector('.variant-failure p')?.textContent);
  assert.match(failure, /n’a pas pu être enregistré/);
  assert.equal(await hash(), original, 'étude inchangée après l’échec');
  assert.equal((await entries()).length, 0, 'aucune entrée après l’échec');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    press('.variant-failure button:has-text("Exporter le projet .makeup")'),
  ]);
  const exported = await download.createReadStream().then(
    stream =>
      new Promise(resolve => {
        const chunks = [];
        stream.on('data', chunk => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
      }),
  );
  assert.equal(exported.subarray(0, 2).toString(), 'PK', 'export .makeup proposé');
  report.failure = { message: failure, exportBytes: exported.length };

  // 3. Réessayer : l'original est enregistré avant toute modification.
  await page.evaluate(() => (window.__op08.failWrites = false));
  const heap0 = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  const t0 = Date.now();
  await press('.variant-failure button:has-text("Réessayer")');
  await waitPhase('active');
  const startMs = Date.now() - t0;
  const heap1 = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  const saved = await entries();
  assert.equal(saved.length, 1);
  const [originalEntry] = saved;
  assert.equal(originalEntry.lineage?.role, 'original');
  assert.equal(originalEntry.lineage?.family, originalEntry.id);
  assert.match(originalEntry.title, / · original$/);
  assert.equal(originalEntry.zip, 'PK');
  assert.equal(originalEntry.project, original, 'archive de l’original = étude au départ');
  assert.equal(await hash(), original, 'le départ ne modifie pas l’étude');
  const image = (await bar()).image.split('x').map(Number);
  report.start = { ms: startMs, image, imageBytes: image[0] * image[1] * 4, heapDelta: heap1 - heap0 };
  report.layout = await layoutCheck();
  assert.ok(report.layout.inside, `bandeau visible ${JSON.stringify(report.layout)}`);
  assert.equal(report.layout.capsuleOverlap, 0, 'capsule libre');
  assert.equal(report.layout.covered, 0, 'boutons non recouverts');
  assert.ok(report.layout.minTarget >= 44, `cibles ${report.layout.minTarget}`);

  // 4. Comparer sans rien changer : même caméra, même pose, même lumière → images identiques.
  await page.evaluate(() => window.__makeupLab.view('left'));
  await page.waitForTimeout(400);
  await openComparison();
  report.unchanged = await page.evaluate(() => window.__variant.imageDiff());
  assert.ok(report.unchanged, 'comparaison ouverte');
  assert.equal(report.unchanged.size[0], report.unchanged.size[2]);
  assert.equal(report.unchanged.size[1], report.unchanged.size[3]);
  assert.ok(report.unchanged.share < 0.0005, `sans modification ${JSON.stringify(report.unchanged)}`);
  await closeComparison();
  await page.evaluate(() => window.__makeupLab.view('front'));
  await page.waitForTimeout(400);

  // 5. Changer la bouche, comparer, déplacer le rideau et basculer.
  for (const v of LIP_ROWS) await stroke(rouge, lips(v), `rouge ${v}`, 1);
  const variantHash = await hash();
  assert.notEqual(variantHash, original);
  await openComparison();
  report.changed = await page.evaluate(() => window.__variant.imageDiff());
  assert.ok(report.changed.changed > 50, `la bouche change ${JSON.stringify(report.changed)}`);
  // Les lignes changées restent dans le bas du visage (bouche), jamais toute l'image.
  assert.ok(report.changed.share < 0.05, `changement local ${JSON.stringify(report.changed)}`);
  assert.ok(report.changed.max >= 20, `la bouche se voit ${JSON.stringify(report.changed)}`);
  const slider = page.locator('.comparison-dialog .comparison-slider');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  const moved = await slider.getAttribute('aria-valuetext');
  await page.keyboard.press('b');
  const toggled = await slider.getAttribute('aria-valuetext');
  await page.keyboard.press('b');
  const toggledBack = await slider.getAttribute('aria-valuetext');
  assert.match(toggled, /^(0|100) % original/);
  assert.notEqual(toggled, toggledBack);
  if (mobile) await page.locator('.comparison-actions button').tap();
  report.curtain = { moved, toggled, toggledBack };
  await closeComparison();

  // 6. Lumière seule : le look ne change pas, la comparaison est refusée avec la raison, puis rétablie.
  const lookBefore = await page.evaluate(() => window.__variant.lookText());
  await page.evaluate(() => {
    const lab = window.__makeupLab;
    window.__variant.lightBefore = lab.options.lighting;
  });
  if (mobile) {
    // Même effet que la palette de commandes : réglage de rendu, jamais le look.
    await page.evaluate(() => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, lighting: lab.options.lighting === 'studio' ? 'daylight' : 'studio' });
    });
  } else {
    await page.keyboard.press('Meta+k');
    await page.waitForSelector('dialog.command-palette[open]');
    await page.keyboard.type('Ambiance · Studio');
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => window.__makeupLab.options.lighting !== window.__variant.lightBefore, null, {
    timeout: 10_000,
  });
  assert.equal(await page.evaluate(() => window.__variant.lookText()), lookBefore, 'la lumière ne modifie pas le look');
  assert.equal(await hash(), variantHash);
  await openComparison();
  const mismatch = await page.evaluate(() => document.querySelector('.variant-mismatch p')?.textContent ?? null);
  assert.match(mismatch ?? '', /la lumière a changé/);
  if (!mobile) {
    await press('.variant-mismatch button:has-text("Reprendre la lumière")');
    await page.waitForFunction(() => window.__makeupLab.options.lighting === window.__variant.lightBefore, null, {
      timeout: 10_000,
    });
    await page.waitForTimeout(500);
    await openComparison();
    const again = await page.evaluate(() => window.__variant.imageDiff());
    assert.ok(again && Math.abs(again.changed - report.changed.changed) <= Math.max(50, report.changed.changed * 0.05));
    await closeComparison();
  } else {
    await page.evaluate(() => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, lighting: window.__variant.lightBefore });
    });
  }
  report.lightOnly = { lookUnchanged: true, mismatch };

  // 7. Annuler dans la variante : l'archive de l'original ne bouge pas.
  for (let i = 0; i < LIP_ROWS.length; i++)
    await page.evaluate(async () => {
      await window.__makeupLab.undo();
      await window.__variant.calm();
    });
  // La zone des lèvres reste réservée après l'annulation (layer-allocation-v1) : on compare les gestes, pas la disposition.
  assert.equal(
    await page.evaluate(() => JSON.stringify(window.__makeupLab.exportLook().strokes)),
    originalStrokesText,
    'annuler la bouche rend les gestes de l’original',
  );
  for (let i = 0; i < LIP_ROWS.length; i++)
    await page.evaluate(async () => {
      await window.__makeupLab.redo();
      await window.__variant.calm();
    });
  assert.equal(await hash(), variantHash, 'rétablir rend la variante');
  assert.equal((await entries())[0].sha, originalEntry.sha, 'archive de l’original intacte après annulation');

  // 8. Revenir à l'original : avertissement (la variante n'est pas gardée), Échap le referme, puis retour exact.
  await press(variantButton('Revenir à l’original'));
  await page.waitForSelector('dialog.variant-confirm[open]');
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  assert.equal(focused, 'Continuer la variante', 'le choix sûr a le focus');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.variant-confirm[open]'));
  assert.equal(await hash(), variantHash, 'Échap garde la variante');
  await press(variantButton('Revenir à l’original'));
  await page.waitForSelector('dialog.variant-confirm[open]');
  await press('dialog.variant-confirm button:has-text("Revenir sans la garder")');
  await page.waitForFunction(() => !document.querySelector('.variant-bar'), null, { timeout: 180_000 });
  await page.evaluate(() => window.__variant.calm());
  assert.equal(await hash(), original, 'retour à l’original : gestes et champs exacts');
  assert.equal(await page.evaluate(() => window.__makeupLab.exportLook().strokes.length), originalStrokes);
  report.revert = { exact: true };

  // 9. Deuxième essai, « Garder les deux » : deux entrées liées, lisibles et rouvertes à l'identique.
  await startFromMenu();
  await waitPhase('active');
  for (const v of LIP_ROWS) await stroke(rouge, lips(v), `rouge bis ${v}`, 1);
  const kept = await hash();
  await press(variantButton('Garder les deux'));
  await page.waitForFunction(() => !document.querySelector('.variant-bar'), null, { timeout: 180_000 });
  const library = await entries();
  const second = library.filter(entry => entry.id !== originalEntry.id);
  const original2 = second.find(entry => entry.lineage?.role === 'original'),
    variantEntry = second.find(entry => entry.lineage?.role === 'variant');
  assert.ok(original2 && variantEntry, `deux entrées ${JSON.stringify(second.map(e => e.lineage))}`);
  assert.equal(variantEntry.lineage.parentId, original2.id);
  assert.equal(variantEntry.lineage.family, original2.id);
  assert.notEqual(variantEntry.id, original2.id);
  assert.equal(original2.zip, 'PK');
  assert.equal(variantEntry.zip, 'PK');
  assert.equal(variantEntry.project, kept, 'variante gardée = étude affichée');
  assert.equal(original2.project, (await entries()).find(e => e.id === original2.id).project);
  assert.equal(
    (await entries()).find(e => e.id === originalEntry.id).sha,
    originalEntry.sha,
    'premier original intact',
  );
  assert.equal(await hash(), kept, 'l’étude reste la variante');
  // Mes looks affiche la parenté ; ouvrir la variante depuis la galerie rend les mêmes champs.
  if (mobile) await press('.more-toggle');
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(b =>
      /Mes looks/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
    );
    button?.click();
  });
  await page.waitForSelector('dialog.look-library[open] .library-list', { timeout: 30_000 });
  const lineageText = await page.evaluate(() =>
    [...document.querySelectorAll('.library-lineage')].map(n => n.textContent),
  );
  assert.ok(
    lineageText.some(text => /^Variante de « .* · original »$/.test(text) && !/original · original/.test(text)),
    `parenté ${lineageText}`,
  );
  assert.ok(
    lineageText.some(text => /^Original · 1 variante$/.test(text)),
    `parenté ${lineageText}`,
  );
  await page.click(`dialog.look-library button[aria-label="Ouvrir ${variantEntry.title}"]`);
  await page.click('dialog.look-library button:has-text("Ouvrir le look")');
  await page.waitForFunction(() => !document.querySelector('dialog.look-library[open]'), null, { timeout: 180_000 });
  await page.evaluate(() => window.__variant.calm());
  assert.equal(await hash(), kept, 'réouverture de la variante : champs exacts');
  report.keepBoth = {
    lineage: lineageText,
    bytes: [original2.bytes, variantEntry.bytes],
    strokes: [original2.strokes, variantEntry.strokes],
  };

  // 10. Départ depuis un point de la frise : l'état actuel devient l'original, l'étude revient au point.
  if (!mobile) {
    const strokesNow = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    await page.click('button[aria-label*="Historique visuel"], button:has-text("Historique visuel")');
    await page.waitForSelector('#history-timeline .history-variant', { timeout: 30_000 });
    const target = page.locator('#history-timeline .history-variant').first();
    await target.focus();
    await page.keyboard.press('Enter');
    await waitPhase('active');
    await page.evaluate(() => window.__variant.calm());
    const strokesAfter = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    assert.ok(strokesAfter < strokesNow, `retour au point ${strokesNow} → ${strokesAfter}`);
    const pointOriginal = (await entries()).find(
      entry => entry.lineage?.role === 'original' && ![originalEntry.id, original2.id].includes(entry.id),
    );
    assert.equal(pointOriginal.project, kept, 'l’original du point = état avant le retour');
    await openComparison();
    report.point = {
      strokes: [strokesNow, strokesAfter],
      diff: await page.evaluate(() => window.__variant.imageDiff()),
    };
    assert.ok(report.point.diff.changed > 50, 'le point diffère de l’original');
    await closeComparison();
    // Revenir à l'original sans modification : pas d'avertissement, retour direct.
    await press(variantButton('Revenir à l’original'));
    await page.waitForFunction(() => !document.querySelector('.variant-bar'), null, { timeout: 180_000 });
    await page.evaluate(() => window.__variant.calm());
    assert.equal(await hash(), kept, 'retour depuis le point : état exact');
  }

  assert.deepEqual(errors, []);
  report.errors = errors.length;
  report.result = 'passed';
} catch (error) {
  report.result = 'failed';
  report.error = String(error?.stack ?? error);
  report.bar = await bar().catch(() => null);
  report.errors = errors;
  process.exitCode = 1;
} finally {
  console.log(JSON.stringify(report, null, 1));
  await browser.close();
}
