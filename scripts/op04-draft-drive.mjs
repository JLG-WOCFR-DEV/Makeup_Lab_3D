// OP-04 · draft-status-v1 — état du brouillon vérifié dans le vrai studio, avec IndexedDB réel et pannes injectées :
// écriture normale, quota plein (peinture toujours possible, export .makeup sans IndexedDB, Réessayer), écriture
// lente terminée après une nouvelle modification, onglet masqué, deux onglets (conflit puis Remplacer).
// Prérequis : serveur Vite du studio via Portly (PROOF_URL, par défaut http://localhost:5194/).
// Contexte Chrome jetable : la galerie de l'utilisateur n'est ni lue ni écrite. Aucune capture d'écran.
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
// LAYOUT=immersive : même parcours en plein écran à îlots, avec contrôle que l'état ne touche pas la capsule.
const layout = process.env.LAYOUT ? `&layout=${process.env.LAYOUT}` : '';
const width = Number(process.env.WIDTH ?? 1440);
const root = `/@fs${process.cwd()}`;
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});

/** Installé avant le studio : journal des états du brouillon et pannes d'IndexedDB activables. */
function instrument() {
  window.__draft = { log: [], quota: false, slowOpen: 0 };
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = put.apply(this, args);
    // Comme un vrai quota : la transaction est annulée par le navigateur, sans exception dans la page.
    if (window.__draft.quota && this.name === 'archives') this.transaction.abort();
    return request;
  };
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const request = open.apply(this, args),
      delay = window.__draft.slowOpen;
    if (delay > 0 && args[0] === 'makeup-lab-look-library') {
      // La réponse arrive en retard : l'écriture du brouillon commence après une éventuelle modification.
      Object.defineProperty(request, 'onsuccess', {
        set(handler) {
          request.addEventListener('success', event => setTimeout(() => handler.call(request, event), delay));
        },
      });
    }
    return request;
  };
  const watch = () => {
    let last = '';
    new MutationObserver(() => {
      const node = document.querySelector('.draft-status'),
        entry = node ? `${node.dataset.state}|${node.querySelector('span')?.firstChild?.textContent?.trim()}` : 'none|';
      if (entry === last) return;
      last = entry;
      const [state, text] = entry.split('|');
      window.__draft.log.push({ state, text, t: Date.now() });
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  };
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch);
}

async function open(context) {
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${url}?step=makeup${layout}`);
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
    window.__op04 = {
      wait,
      calm: async () => {
        for (let i = 0; i < 3000 && (!lab.canMutate() || lab.snapshot.preparingShaders); i++) await wait(20);
      },
      recovery: () =>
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
            const entry = transaction.objectStore('entries').get('recovery'),
              archive = transaction.objectStore('archives').get('recovery');
            transaction.oncomplete = () => {
              database.close();
              resolve(
                entry.result
                  ? { savedAt: entry.result.savedAt, title: entry.result.title, bytes: archive.result?.byteLength ?? 0 }
                  : null,
              );
            };
          });
        }),
    };
    const product = domain.skinApplicationProduct(domain.catalogEntry('blush-rose').product);
    if (!lab.exportLook().products.some(entry => entry.id === product.id)) await lab.addProduct(product);
    await window.__op04.calm();
    lab.setOptions({ ...lab.options, productId: product.id, tool: 'deposit', view: 'material', radius: 0.03 });
    lab.view('front');
    await wait(600);
  }, root);
  return { page, errors };
}

let row = 0;
/** Un glisser réel au pointeur sur la joue ; renvoie l'heure de fin dans la page. */
async function stroke(page) {
  const v = 0.44 + 0.02 * (row++ % 6);
  const points = await page.evaluate(
    v =>
      Array.from({ length: 8 }, (_, i) => window.__makeupLab.screenPoint({ u: 0.26 + i * 0.006, v }, 'skin')).filter(
        Boolean,
      ),
    v,
  );
  assert.ok(points.length >= 6, `points écran ${points.length}`);
  const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await page.mouse.move(points[0].x, points[0].y);
  await page.waitForTimeout(100);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction(n => window.__makeupLab.exportLook().strokes.length > n, before, { timeout: 60_000 });
  return page.evaluate(() => Date.now());
}

const draft = page =>
  page.evaluate(() => {
    const node = document.querySelector('.draft-status');
    return node
      ? { state: node.dataset.state, text: node.querySelector('span')?.firstChild?.textContent?.trim() }
      : null;
  });
const waitState = (page, state, timeout = 30_000) =>
  page.waitForFunction(s => document.querySelector('.draft-status')?.dataset.state === s, state, { timeout });
const recovery = page => page.evaluate(() => window.__op04.recovery());
const hhmm = (page, time) =>
  page.evaluate(t => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(t), time);

const report = {};
try {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  await context.addInitScript(instrument);
  const { page: a, errors } = await open(context);

  // 1. Rien à dire sans modification, puis attente et heure après validation de la transaction.
  assert.equal(await draft(a), null, 'aucun état avant modification');
  const end1 = await stroke(a);
  await waitState(a, 'idle');
  const first = await recovery(a);
  assert.ok(first && first.bytes > 0 && first.savedAt >= end1, 'brouillon écrit après le geste');
  assert.equal((await draft(a)).text, `Brouillon à ${await hhmm(a, first.savedAt)}`);
  const log1 = await a.evaluate(() => window.__draft.log.map(entry => entry.state));
  assert.ok(log1.includes('pending') && log1.includes('saving'), `séquence ${log1.join(' → ')}`);
  report.normal = { sequence: log1, bytes: first.bytes };

  // 2. Quota plein : échec visible, rien de confirmé, peinture toujours possible, export .makeup sans IndexedDB.
  await a.evaluate(() => (window.__draft.quota = true));
  await stroke(a);
  await waitState(a, 'failed');
  assert.equal((await draft(a)).text, 'Brouillon non enregistré');
  // L'état le plus large reste dans la barre d'état, visible, sans recouvrir la capsule d'outil.
  report.layout = await a.evaluate(() => {
    const box = element => element?.getBoundingClientRect();
    const status = box(document.querySelector('.draft-status')),
      capsule = box(document.querySelector('.tool-capsule'));
    const overlap =
      capsule && status
        ? Math.max(0, Math.min(status.right, capsule.right) - Math.max(status.left, capsule.left)) *
          Math.max(0, Math.min(status.bottom, capsule.bottom) - Math.max(status.top, capsule.top))
        : 0;
    // Aucun autre élément au-dessus de l'état : on teste le centre et les quatre coins intérieurs.
    const covered = status
      ? [
          [0.5, 0.5],
          [0.05, 0.2],
          [0.95, 0.2],
          [0.05, 0.8],
          [0.95, 0.8],
        ].filter(([x, y]) => {
          const hit = document.elementFromPoint(status.left + x * status.width, status.top + y * status.height);
          return !hit?.closest('.draft-status');
        }).length
      : 5;
    return {
      covered,
      status: status && [Math.round(status.left), Math.round(status.top), Math.round(status.width)],
      capsule: capsule && [Math.round(capsule.left), Math.round(capsule.top), Math.round(capsule.width)],
      overlap,
      inside: status ? status.right <= innerWidth && status.left >= 0 && status.bottom <= innerHeight : false,
    };
  });
  assert.equal(report.layout.overlap, 0, `capsule libre ${JSON.stringify(report.layout)}`);
  assert.ok(report.layout.inside, 'état visible');
  assert.equal(report.layout.covered, 0, 'état non recouvert');
  assert.equal((await recovery(a)).savedAt, first.savedAt, 'aucune fausse écriture');
  const strokes = await a.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  await stroke(a);
  assert.equal(await a.evaluate(() => window.__makeupLab.exportLook().strokes.length), strokes + 1, 'pinceau libre');
  assert.equal((await draft(a)).state, 'failed', 'l’échec reste affiché');
  const [download] = await Promise.all([
    a.waitForEvent('download', { timeout: 60_000 }),
    a.click('.draft-status button:has-text("Exporter .makeup")'),
  ]);
  const archive = await download.createReadStream().then(
    stream =>
      new Promise(resolve => {
        const chunks = [];
        stream.on('data', chunk => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
      }),
  );
  assert.equal(archive.subarray(0, 2).toString(), 'PK', 'archive ZIP');
  report.quota = { exportBytes: archive.length, file: download.suggestedFilename() };

  // 3. Réessayer une fois le stockage revenu.
  await a.evaluate(() => (window.__draft.quota = false));
  await a.click('.draft-status button:has-text("Réessayer")');
  await waitState(a, 'idle');
  const retried = await recovery(a);
  assert.ok(retried.savedAt > first.savedAt, 'Réessayer écrit le brouillon');
  report.retry = { savedAt: retried.savedAt - first.savedAt };

  // 4. Écriture lente terminée après une nouvelle modification : jamais « à jour » avant la seconde écriture.
  await a.evaluate(() => {
    window.__draft.slowOpen = 4000;
    window.__draft.log.length = 0;
  });
  await stroke(a);
  await waitState(a, 'saving', 10_000);
  const end4 = await stroke(a);
  await a.evaluate(() => (window.__draft.slowOpen = 0));
  await a.waitForFunction(
    end => {
      const log = window.__draft.log;
      return log.some(entry => entry.state === 'idle' && entry.t > end);
    },
    end4,
    { timeout: 60_000 },
  );
  const log4 = await a.evaluate(() => window.__draft.log.map(entry => entry.state));
  const firstIdle = log4.indexOf('idle');
  assert.ok(log4.slice(0, firstIdle).filter(state => state === 'saving').length >= 2, `séquence ${log4.join(' → ')}`);
  const slow = await recovery(a);
  assert.ok(slow.savedAt >= end4, 'le brouillon final contient le dernier geste');
  report.slow = { sequence: log4 };

  // 5. Onglet masqué : aucune écriture, état « en attente », puis écriture au retour.
  await a.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));
  const end5 = await stroke(a);
  await a.waitForTimeout(5000);
  assert.equal((await draft(a)).state, 'pending');
  assert.ok((await recovery(a)).savedAt < end5, 'rien écrit en arrière-plan');
  await a.evaluate(() => delete document.hidden);
  await waitState(a, 'idle');
  assert.ok((await recovery(a)).savedAt >= end5);
  report.hidden = 'pending puis idle';

  // 6. Deux onglets : l'écriture lente de A perd contre B, plus récent ; A ne l'écrase pas en silence.
  const { page: b, errors: errorsB } = await open(context);
  await a.evaluate(() => {
    window.__draft.slowOpen = 6000;
    window.__draft.log.length = 0;
  });
  await stroke(a);
  await waitState(a, 'saving', 10_000);
  const endB = await stroke(b);
  await waitState(b, 'idle');
  const fromB = await recovery(b);
  assert.ok(fromB.savedAt >= endB);
  await a.evaluate(() => (window.__draft.slowOpen = 0));
  await waitState(a, 'conflict', 30_000);
  assert.equal((await draft(a)).text, 'Brouillon plus récent ailleurs');
  assert.equal((await recovery(a)).savedAt, fromB.savedAt, 'le brouillon de B est intact');
  await stroke(a);
  await a.waitForTimeout(4000);
  assert.equal((await recovery(a)).savedAt, fromB.savedAt, 'pas d’écrasement automatique');
  assert.equal((await draft(a)).state, 'conflict');
  await a.click('.draft-status button:has-text("Remplacer")');
  await waitState(a, 'idle');
  assert.ok((await recovery(a)).savedAt > fromB.savedAt, 'Remplacer écrit explicitement');
  report.tabs = 'conflit puis Remplacer';

  assert.deepEqual(errors, []);
  assert.deepEqual(errorsB, []);
  console.log(JSON.stringify(report));
  console.log('brouillon draft-status-v1 : OK');
} finally {
  await browser.close();
}
