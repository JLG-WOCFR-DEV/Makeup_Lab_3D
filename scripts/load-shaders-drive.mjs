// Chargement et compilation des shaders : chronologie page → premier visage → studio interactif, puis les attentes des
// actions courantes (survol, premier appui, nouvelle zone, outil, produit, ambiance, coupe, visage, annuler, rétablir).
// Bundle de production figé (perf-qualification.vite.config.mjs) servi par perf-static-serve.mjs via Portly.
// Chrome for Testing sans écran, WebGPU, profil vierge, jamais d'IndexedDB ni d'onglet de l'utilisateur.
//
// Usage : ROUNDS=3 node scripts/load-shaders-drive.mjs ref=http://127.0.0.1:5251/ new=http://127.0.0.1:5252/
//   CACHE=cold  chaque shader reçoit un sel : le cache Metal du système (2,5 Go, partagé, jamais effacé) ne le connaît pas.
//               Un profil vierge seul ne suffit pas : ce cache survit et masque les compilations.
//   CACHE=fresh (défaut) profil vierge, cache du système tel quel : premier passage d'une version déjà vue par la machine.
//   CACHE=warm  second passage du même profil jetable : caches HTTP, Dawn et Metal chauds. Le premier passage n'est pas compté.
//   SCENARIOS=load,hover,press,…  (défaut : tous) ; DUMP=dossier écrit le WGSL ; DETAIL=1 liste tâches, pipelines et ressources ;
//   PROFILE=1 profil CPU du chargement ; MOBILE=1 mise en page tactile (niveau Auto) ; MBPS=20 débit simulé.
//   MAX_START_LOAD=4 attend jusqu’à quatre minutes avant chaque passage mesuré (charge moyenne sur une minute).
//   FIRST_FACE_BEFORE_MS=4000 vérifie le délai strict du premier visage, distinct de l’interactivité.
//   MAX_STARTUP_PIPELINES limite le nombre total de pipelines créés avant l’interactivité.
//   MAX_UNUSED_STARTUP_PIPELINES=19 fait échouer le contrôle si la compilation initiale dépasse ce budget.
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const executablePath = `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const args = ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'];
const cache = process.env.CACHE ?? 'fresh',
  rounds = +(process.env.ROUNDS ?? 1),
  query = process.env.QUERY ?? '?step=makeup';
const wanted = (process.env.SCENARIOS ?? 'load,hover,press,zone,tool,product,lighting,undo,redo,hair,face').split(',');
const unusedBudget =
  process.env.MAX_UNUSED_STARTUP_PIPELINES === undefined ? null : Number(process.env.MAX_UNUSED_STARTUP_PIPELINES);
if (unusedBudget !== null && (!Number.isInteger(unusedBudget) || unusedBudget < 0))
  throw new Error('Budget de pipelines invalide.');
const startupBudget =
  process.env.MAX_STARTUP_PIPELINES === undefined ? null : Number(process.env.MAX_STARTUP_PIPELINES);
if (startupBudget !== null && (!Number.isInteger(startupBudget) || startupBudget < 1))
  throw new Error('Budget de pipelines créés invalide.');
function positiveThreshold(name) {
  if (process.env[name] === undefined) return null;
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || value <= 0) throw Error(name + ' doit être un nombre positif.');
  return value;
}
const startupCodeBudget = positiveThreshold('MAX_STARTUP_CODE_KIB');
const maxStartLoad = positiveThreshold('MAX_START_LOAD');
const firstFaceDeadline = positiveThreshold('FIRST_FACE_BEFORE_MS');

async function waitForStartLoad() {
  if (maxStartLoad === null) return;
  const start = performance.now();
  for (;;) {
    const charge = loadavg()[0];
    if (charge < maxStartLoad) {
      console.log(JSON.stringify({ chargeAuDépart: charge, attenteMs: Math.round(performance.now() - start) }));
      return;
    }
    if (performance.now() - start >= 240000)
      throw Error(`Mesure différée : charge ${charge.toFixed(2)} (seuil ${maxStartLoad}).`);
    await new Promise(resolve => setTimeout(resolve, 10000));
  }
}
const variants = process.argv.slice(2).map(t => {
  const i = t.indexOf('=');
  return { name: t.slice(0, i), url: t.slice(i + 1) };
});
if (!variants.length) {
  console.error('Usage : node scripts/load-shaders-drive.mjs nom=url …');
  process.exit(2);
}

/** Instrumentation posée avant tout script de la page. `salt` rend chaque shader inconnu du cache du système. */
function instrument(salt) {
  const ev = [],
    log = (k, d) => ev.push({ t: performance.now(), k, ...d });
  const S = (window.__ls = { ev, wgsl: [], device: null, frames: [], salt });
  new PerformanceObserver(l => {
    for (const e of l.getEntries()) log('long', { at: e.startTime, ms: e.duration });
  }).observe({ type: 'longtask', buffered: true });
  const raf = t => {
    S.frames.push(t);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  performance.setResourceTimingBufferSize(4000);
  // Sel : une instruction que le compilateur ne peut pas retirer (elle dépend d'une variable privée du module) et qui ne
  // change aucun résultat visible à l'échelle d'une mesure de durée. Les pixels ne sont jamais comparés en mode cold.
  const salted = code => {
    if (!salt) return code;
    // Même sel pour toute la session : deux shaders identiques le restent, et les caches de Dawn et de Metal les
    // reconnaissent comme chez un utilisateur. Un sel par module compterait les doublons comme des compilations.
    const k = salt;
    return code.replace(
      /(@(?:vertex|fragment|compute)[^{]*?fn\s+\w+\s*\([^{]*?\{)/s,
      `var<private> lsSalt : u32 = ${k}u;\n$1\n\tlsSalt = lsSalt * 1664525u + ${k}u;\n`,
    );
  };
  const D = globalThis.GPUDevice?.prototype,
    A = globalThis.GPUAdapter?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    B = globalThis.GPUBuffer?.prototype;
  if (!D) return;
  const request = A.requestDevice;
  A.requestDevice = async function (...a) {
    const d = await request.apply(this, a);
    S.device = d;
    return d;
  };
  // Identité d'un shader sans le sel ni la numérotation des nœuds : deux générations du même graphe TSL ont le même `key`.
  const ids = new WeakMap(),
    pipes = new WeakMap();
  S.pipes = [];
  const norm = code => {
    let h = 2166136261;
    const t = code.replace(/lsSalt[^\n]*\n/g, '').replace(/\d+/g, '#');
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36) + ':' + t.length;
  };
  const describe = (kind, mode, d) => {
    // État relevé avant chaque création : un sondage en retard comptait au démarrage les noyaux préparés pour le premier trait.
    S.sample?.();
    const v = ids.get(d.vertex?.module),
      f = ids.get(d.fragment?.module),
      c = ids.get(d.compute?.module);
    const row = {
      t: performance.now(),
      kind,
      mode,
      label: d.label ?? '',
      ko: Math.round(((v?.bytes ?? 0) + (f?.bytes ?? 0) + (c?.bytes ?? 0)) / 1024),
      mods: [v?.n, f?.n, c?.n].filter(n => n !== undefined).join('+'),
      key: [
        v?.key,
        f?.key,
        c?.key,
        kind === 'Render'
          ? JSON.stringify([
              d.fragment?.targets?.map(t => [t.format, t.blend, t.writeMask]),
              d.depthStencil,
              d.multisample,
              d.primitive,
              d.vertex?.buffers?.map(b => [
                b.arrayStride,
                b.stepMode,
                b.attributes?.map(a => [a.format, a.offset, a.shaderLocation]),
              ]),
            ])
          : '',
      ].join('|'),
      used: null,
      done: null,
    };
    S.pipes.push(row);
    return row;
  };
  for (const P of [globalThis.GPURenderPassEncoder?.prototype, globalThis.GPUComputePassEncoder?.prototype]) {
    const set = P.setPipeline;
    P.setPipeline = function (p) {
      const row = pipes.get(p);
      if (row && row.used === null) row.used = performance.now();
      return set.call(this, p);
    };
  }
  const module = D.createShaderModule;
  D.createShaderModule = function (d) {
    const code = salted(d.code),
      stage = /@compute/.test(code) ? 'compute' : /@fragment/.test(code) ? 'fragment' : 'vertex';
    S.wgsl.push({ t: performance.now(), stage, label: d.label ?? '', code });
    log('module', { stage, bytes: code.length });
    const m = module.call(this, { ...d, code });
    ids.set(m, { n: S.wgsl.length - 1, bytes: code.length, key: norm(code) });
    return m;
  };
  for (const kind of ['Render', 'Compute']) {
    const sync = D[`create${kind}Pipeline`],
      async_ = D[`create${kind}PipelineAsync`];
    D[`create${kind}Pipeline`] = function (d) {
      const row = describe(kind, 'sync', d),
        a = performance.now(),
        p = sync.call(this, d);
      pipes.set(p, row);
      row.done = performance.now();
      log('pipeline', { kind, mode: 'sync', ms: performance.now() - a, label: row.label });
      return p;
    };
    D[`create${kind}PipelineAsync`] = function (d) {
      const row = describe(kind, 'async', d),
        a = performance.now();
      return async_
        .call(this, d)
        .then(p => {
          pipes.set(p, row);
          row.done = performance.now();
          return p;
        })
        .finally(() => log('pipeline', { kind, mode: 'async', at: a, ms: performance.now() - a, label: row.label }));
    };
  }
  const writeTexture = Q.writeTexture;
  Q.writeTexture = function (dst, data, ...r) {
    const a = performance.now();
    writeTexture.call(this, dst, data, ...r);
    log('upload', { bytes: data.byteLength ?? 0, ms: performance.now() - a });
  };
  const copy = Q.copyExternalImageToTexture;
  Q.copyExternalImageToTexture = function (src, dst, size) {
    const a = performance.now();
    copy.call(this, src, dst, size);
    const [w, h] = Array.isArray(size) ? size : [size.width, size.height ?? 1];
    log('upload', { bytes: w * h * 4, ms: performance.now() - a, external: true });
  };
  const writeBuffer = Q.writeBuffer;
  Q.writeBuffer = function (b, o, data, start, size) {
    writeBuffer.call(this, b, o, data, start, size);
    log('buffer', { bytes: size !== undefined ? size * (data.BYTES_PER_ELEMENT ?? 1) : (data.byteLength ?? 0) });
  };
  const map = B.mapAsync;
  B.mapAsync = function (...a) {
    log('read', { bytes: a[2] ?? this.size });
    return map.apply(this, a);
  };
  const bitmap = window.createImageBitmap;
  window.createImageBitmap = function (...a) {
    const s = performance.now();
    return bitmap.apply(this, a).then(b => {
      log('decode', { ms: performance.now() - s, px: b.width * b.height });
      return b;
    });
  };
  // Latence de la file GPU : une compilation synchrone de pipeline ne bloque pas JavaScript, elle retarde la file.
  let pending = false;
  setInterval(() => {
    if (!S.device || pending) return;
    pending = true;
    const a = performance.now();
    S.device.queue.onSubmittedWorkDone().then(
      () => {
        const ms = performance.now() - a;
        if (ms > 40) log('gpuWait', { at: a, ms });
        pending = false;
      },
      () => {
        pending = false;
      },
    );
  }, 60);
  // États du studio : apparition, voile de préparation, canevas visible, interactivité.
  let last = '';
  S.sample = () => {
    const lab = window.__makeupLab,
      s = lab?.snapshot;
    if (!s) return;
    const canvas = document.querySelector('.stage canvas');
    const retained = !!document.querySelector('.stage-retained');
    const state = {
      ready: !!s.ready,
      veil: !!s.preparingShaders && !retained,
      retained,
      busy: !!s.busy,
      canvas: retained || (!!canvas && canvas.style.visibility !== 'hidden' && !!s.ready),
      hair: !!s.hairLoading,
      brows: !!s.browLoading,
      // Pinceau prêt, tel que le studio le publie. `canMutate()` retombe pendant la préparation d'une zone, alors que l'appui
      // reste accepté : selon l'instant du relevé, la limite du démarrage se déplaçait de 0,9 s et le compte changeait.
      interactive: !!s.interactive,
      error: s.error ?? null,
    };
    const key = JSON.stringify(state);
    if (key !== last) {
      last = key;
      log('state', state);
    }
  };
  setInterval(S.sample, 8);
}

/** Attend le calme : studio interactif, ni voile ni chargement, file GPU vide, puis `settle` ms sans changement d'état. */
async function quiet(page, settle = 1200, timeout = 240000) {
  // Prédicat synchrone : Playwright tient une promesse pour vraie sans l'attendre.
  await page.waitForFunction(
    settle => {
      const S = window.__ls,
        lab = window.__makeupLab,
        s = lab?.snapshot;
      if (!s) return false;
      if (s.error) return true;
      if (
        !s.ready ||
        s.preparingShaders ||
        s.hairLoading ||
        s.browLoading ||
        s.busy ||
        !lab.canMutate() ||
        lab.needsShaderPreparation
      )
        return false;
      const last = S.ev.findLast(e => e.k === 'state' || e.k === 'module' || e.k === 'pipeline');
      return performance.now() - last.t >= settle;
    },
    settle,
    { timeout, polling: 100 },
  );
  await page.evaluate(() => window.__ls.device?.queue.onSubmittedWorkDone());
}

/** Résumé d'une fenêtre [from, to[ du journal. */
function summarize(ev, frames, from, to) {
  const w = ev.filter(e => e.t >= from && e.t < to),
    sum = (a, f = x => x.ms) => Math.round(a.reduce((s, x) => s + f(x), 0));
  const of = k => w.filter(e => e.k === k),
    pipes = of('pipeline'),
    mods = of('module'),
    long = of('long'),
    up = of('upload'),
    dec = of('decode'),
    wait = of('gpuWait');
  const states = ev.filter(e => e.k === 'state');
  let veil = 0,
    hidden = 0,
    retained = 0;
  states.forEach((s, i) => {
    const a = Math.max(s.t, from),
      b = Math.min(states[i + 1]?.t ?? to, to);
    if (b > a) {
      if (s.veil) veil += b - a;
      if (s.ready && !s.canvas) hidden += b - a;
      if (s.retained) retained += b - a;
    }
  });
  const gaps = frames.filter(t => t >= from && t < to).map((t, i, a) => (i ? t - a[i - 1] : 0));
  const pick = (kind, mode) => {
    const p = pipes.filter(x => x.kind === kind && x.mode === mode);
    return p.length ? `${p.length}/${sum(p)}/${Math.round(Math.max(...p.map(x => x.ms)))}` : '0';
  };
  return {
    ms: Math.round(to - from),
    voile: Math.round(veil),
    masqué: Math.round(hidden),
    imageConservée: Math.round(retained),
    modules: mods.length,
    wgslKo: Math.round(sum(mods, x => x.bytes) / 1024),
    // nombre / somme ms / max ms. Synchrone : durée de l'appel seulement, la compilation se lit dans attenteGPU.
    renduSync: pick('Render', 'sync'),
    renduAsync: pick('Render', 'async'),
    calculSync: pick('Compute', 'sync'),
    calculAsync: pick('Compute', 'async'),
    longues: sum(long),
    longueMax: Math.round(Math.max(0, ...long.map(x => x.ms))),
    trouMax: Math.round(Math.max(0, ...gaps)),
    attenteGPU: Math.round(Math.max(0, ...wait.map(x => x.ms))),
    envoisMo: +(sum(up, x => x.bytes) / 2 ** 20).toFixed(1),
    envoisMs: sum(up),
    decodages: dec.length,
    decodageMs: sum(dec),
    lecturesMo: +(sum(of('read'), x => x.bytes) / 2 ** 20).toFixed(1),
  };
}

async function run(variant, round, profileDir, counted) {
  const salt = cache === 'cold' ? 1 + Math.floor(Math.random() * 1e6) : 0;
  // MOBILE=1 : 390 × 844 tactile, donc le niveau graphique Auto et sa seconde variante d'occlusion.
  const size = process.env.MOBILE
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 };
  const browser = profileDir ? null : await chromium.launch({ headless: true, executablePath, args });
  const context = profileDir
    ? await chromium.launchPersistentContext(profileDir, { headless: true, executablePath, args, ...size })
    : await browser.newContext(size);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
    });
    await page.addInitScript(instrument, salt);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    let wire = 0;
    cdp.on('Network.loadingFinished', e => {
      wire += e.encodedDataLength;
    });
    if (process.env.MBPS)
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 20,
        downloadThroughput: +process.env.MBPS * 125000,
        uploadThroughput: 1250000,
      });
    const windows = [],
      began = Date.now();
    if (process.env.PROFILE) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
    }
    const address = new URL(variant.url);
    for (const [key, value] of new URLSearchParams(query))
      if (!address.searchParams.has(key)) address.searchParams.append(key, value);
    await page.goto(address.href, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__makeupLab?.snapshot.ready || window.__makeupLab?.snapshot.error, null, {
      timeout: 240000,
      polling: 50,
    });
    await quiet(page);
    if (process.env.PROFILE) {
      // Profil CPU du chargement (bundle PERF_MINIFY=0 pour lire les noms) : temps propre et temps cumulé par fonction.
      const { profile } = await cdp.send('Profiler.stop');
      await mkdir('output/load-shaders', { recursive: true });
      await writeFile(`output/load-shaders/${variant.name}.cpuprofile`, JSON.stringify(profile));
      const nodes = new Map(profile.nodes.map(n => [n.id, n])),
        parent = new Map();
      for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
      const name = n => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`,
        self = new Map(),
        total = new Map();
      profile.samples.forEach((id, i) => {
        const dt = (profile.timeDeltas[i] ?? 0) / 1000,
          n = nodes.get(id);
        self.set(name(n), (self.get(name(n)) ?? 0) + dt);
        const seen = new Set();
        for (let k = id; k; k = parent.get(k)) {
          const key = name(nodes.get(k));
          if (!seen.has(key)) {
            seen.add(key);
            total.set(key, (total.get(key) ?? 0) + dt);
          }
        }
      });
      const top = (map, n) =>
        [...map]
          .sort((a, b) => b[1] - a[1])
          .slice(0, n)
          .map(([k, v]) => `${v.toFixed(0)} ${k}`)
          .join('\n');
      console.log('--- PROPRE (ms)\n' + top(self, 35) + '\n--- CUMULÉ (ms)\n' + top(total, 90));
    }
    const now = () => page.evaluate(() => performance.now());
    const step = async (name, action, settle) => {
      if (!wanted.includes(name)) return;
      const from = await now();
      let note;
      try {
        note = await action();
        await quiet(page, settle);
      } catch (e) {
        note = { échec: String(e).slice(0, 200) };
      }
      // La fin d'une action est le dernier changement d'état ou travail GPU, pas la fin de l'attente de calme.
      const end = await page.evaluate(
        from =>
          Math.max(
            from,
            ...window.__ls.ev
              .filter(e => e.t >= from && ['state', 'module', 'pipeline', 'gpuWait', 'long'].includes(e.k))
              .map(e => e.t),
          ),
        from,
      );
      windows.push({ name, from, to: end, note });
    };
    const box = await page.locator('.stage canvas').first().boundingBox(),
      cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    const drag = async (x0, y0, x1, y1) => {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let i = 1; i <= 16; i++) {
        await page.mouse.move(x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * i) / 16);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
    };
    const strokes = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    // Les options appartiennent à App : le pilote les modifie par l'API du studio, sans passer par les panneaux.
    const set = patch =>
      page.evaluate(patch => {
        const lab = window.__makeupLab;
        lab.setOptions({ ...lab.options, ...patch });
      }, patch);

    await step('hover', async () => {
      for (let i = 0; i < 12; i++) {
        await page.mouse.move(cx - 70 - i, cy + 60);
        await page.waitForTimeout(30);
      }
    });
    await step('press', async () => {
      const a = await strokes();
      await drag(cx - 80, cy + 60, cx - 40, cy + 80);
      await page.waitForTimeout(300);
      return { gestes: (await strokes()) - a };
    });
    await step('zone', () =>
      page.evaluate(async () => {
        const lab = window.__makeupLab,
          look = lab.look;
        const free = look.products.flatMap(product =>
          product.allowedRegions
            .filter(z => !look.layers.some(l => l.productId === product.id && l.region === z))
            .map(zone => ({ product, zone })),
        );
        const target = free[Math.floor(Math.random() * free.length)];
        if (!target) return { échec: 'aucune zone libre' };
        await lab.extendStudy(target.product, [target.zone]);
        return { zone: target.zone, calques: lab.look.layers.length };
      }),
    );
    await step('tool', async () => {
      await set({ tool: 'blend' });
      const a = await strokes();
      await drag(cx - 80, cy + 60, cx - 40, cy + 80);
      await page.waitForTimeout(300);
      const n = (await strokes()) - a;
      await set({ tool: 'deposit' });
      return { gestes: n };
    });
    await step('product', async () => {
      const id = await page.evaluate(() => {
        const lab = window.__makeupLab,
          mine = lab.look.products.find(p => p.id === lab.options.productId),
          other =
            lab.look.products.find(
              p => p.id !== mine.id && p.allowedRegions.some(r => mine.allowedRegions.includes(r)),
            ) ?? lab.look.products.find(p => p.id !== mine.id);
        lab.setOptions({ ...lab.options, productId: other.id, tool: 'deposit' });
        return other.id;
      });
      for (let i = 0; i < 8; i++) {
        await page.mouse.move(cx + 70 + i, cy + 60);
        await page.waitForTimeout(30);
      }
      await page.waitForFunction(() => window.__makeupLab.canMutate(), null, { timeout: 60000 });
      const a = await strokes();
      await drag(cx + 60, cy + 60, cx + 90, cy + 80);
      await page.waitForTimeout(300);
      return { produit: id, gestes: (await strokes()) - a };
    });
    await step('lighting', async () => {
      const from = await page.evaluate(() => window.__makeupLab.options.lighting);
      const to = from === 'rembrandt' ? 'softbox' : 'rembrandt';
      await set({ lighting: to });
      return { de: from, vers: to };
    });
    await step('undo', () =>
      page.evaluate(async () => {
        const a = performance.now();
        await window.__makeupLab.undo();
        return { retour: Math.round(performance.now() - a) };
      }),
    );
    await step('redo', () =>
      page.evaluate(async () => {
        const a = performance.now();
        await window.__makeupLab.redo();
        return { retour: Math.round(performance.now() - a) };
      }),
    );
    await step(
      'hair',
      async () => {
        const to = process.env.HAIR ?? 'long-straight';
        await set({ hairStyle: to });
        await page.waitForFunction(
          to => window.__makeupLab.snapshot.hairShown === to || window.__makeupLab.snapshot.hairError,
          to,
          { timeout: 120000 },
        );
        return { vers: to };
      },
      2000,
    );
    await step(
      'face',
      () =>
        page.evaluate(async face => {
          const a = performance.now();
          const error = await window.__makeupLab.switchAvatar('metahuman', face);
          return { vers: face, retour: Math.round(performance.now() - a), ...(error && { erreur: String(error) }) };
        }, process.env.FACE ?? 'vivian'),
      2000,
    );

    const r = await page.evaluate(() => {
      const S = window.__ls,
        lab = window.__makeupLab,
        nav = performance.getEntriesByType('navigation')[0],
        paint = Object.fromEntries(performance.getEntriesByType('paint').map(e => [e.name, Math.round(e.startTime)]));
      const res = performance.getEntriesByType('resource').map(e => ({
        at: Math.round(e.startTime),
        end: Math.round(e.responseEnd),
        ko: Math.round((e.encodedBodySize || e.decodedBodySize) / 1024),
        wire: e.transferSize,
        name: e.name.replace(/^.*?\/\/[^/]+/, ''),
      }));
      return {
        ev: S.ev,
        frames: S.frames,
        wgsl: S.wgsl,
        pipes: S.pipes,
        res,
        nav: { html: Math.round(nav.responseEnd), dcl: Math.round(nav.domContentLoadedEventEnd) },
        paint,
        error: lab.snapshot.error,
        backend: lab.snapshot.backend,
        paintBackend: lab.snapshot.paintingBackend,
        strokes: lab.exportLook().strokes.length,
        layers: lab.look.layers.length,
      };
    });
    const states = r.ev.filter(e => e.k === 'state'),
      first = f => Math.round(states.find(f)?.t ?? -1);
    const loadEnd = windows[0]?.from ?? r.ev.at(-1).t,
      interactive = Math.round(
        states.find((s, i) => s.interactive && !s.veil && !states.slice(i + 1).some(n => n.t - s.t < 1000 && n.veil))
          ?.t ?? -1,
      ),
      firstInteractive = first(s => s.interactive && !s.veil);
    const kinds = {};
    for (const e of r.res) {
      const k = /\.(js|wasm)$/.test(e.name)
        ? 'code'
        : /\.(glb|bin)$/.test(e.name)
          ? 'géométrie'
          : /\.(png|webp|jpg|ktx2)$/.test(e.name)
            ? 'textures'
            : 'autre';
      if (e.at < interactive) kinds[k] = (kinds[k] ?? 0) + e.ko;
    }
    if (startupCodeBudget !== null && (!kinds.code || kinds.code > startupCodeBudget)) {
      process.exitCode = 1;
      console.error(`Budget réseau ${variant.name} : ${kinds.code ?? 0} Kio de code (maximum ${startupCodeBudget}).`);
    }
    const load = {
      v: variant.name,
      round,
      cache,
      charge: +loadavg()[0].toFixed(1),
      backend: `${r.backend} / ${r.paintBackend}`,
      jalons: {
        html: r.nav.html,
        fcp: r.paint['first-contentful-paint'],
        studio: Math.round(r.ev.find(e => e.k === 'module')?.t ?? -1),
        prêt: first(s => s.ready),
        visage: first(s => s.canvas),
        premièreMain: firstInteractive,
        interactif: interactive,
      },
      réseauKo: kinds,
      réseauFin: Math.max(0, ...r.res.filter(e => e.at < interactive).map(e => e.end)),
      transfertMio: +(wire / 2 ** 20).toFixed(1),
      ...summarize(r.ev, r.frames, 0, interactive),
      erreurs: errors,
      erreur: r.error,
    };
    if (counted) {
      console.log(JSON.stringify(load));
      if (
        firstFaceDeadline !== null &&
        (load.jalons.visage < 0 ||
          load.jalons.visage >= firstFaceDeadline ||
          interactive < 0 ||
          r.error ||
          errors.length)
      ) {
        process.exitCode = 1;
        console.error(
          `Premier visage ${variant.name} : ${load.jalons.visage} ms (strictement sous ${firstFaceDeadline} ms, studio fonctionnel requis).`,
        );
      }
      for (const w of windows)
        console.log(
          JSON.stringify({
            v: variant.name,
            round,
            cache,
            action: w.name,
            ...summarize(r.ev, r.frames, w.from, w.to + 1),
            note: w.note,
          }),
        );
      const unique = new Map();
      for (const m of r.wgsl) {
        const k = m.code.replace(/lsSalt[^\n]*\n/g, '');
        unique.set(k, (unique.get(k) ?? 0) + 1);
      }
      console.log(
        JSON.stringify({
          v: variant.name,
          round,
          wgsl: {
            modules: r.wgsl.length,
            distincts: unique.size,
            ko: Math.round(r.wgsl.reduce((s, m) => s + m.code.length, 0) / 1024),
            max: Math.max(...r.wgsl.map(m => m.code.length)),
          },
          gestes: r.strokes,
          calques: r.layers,
          durée: Math.round((Date.now() - began) / 1000),
        }),
      );
      // Pipelines créés avant l'interactivité : jamais utilisés par un rendu, ou doublons d'un pipeline déjà créé (même graphe, même état).
      const seen = new Map(),
        early = r.pipes.filter(p => p.t < interactive);
      const unused = early.filter(p => p.used === null);
      if (
        unusedBudget !== null &&
        (unused.length > unusedBudget || !early.length || interactive < 0 || r.error || errors.length)
      ) {
        process.exitCode = 1;
        console.error(
          `Budget de pipelines ${variant.name} : ${unused.length} inutilisés sur ${early.length} créés (maximum ${unusedBudget}).`,
        );
      }
      if (
        startupBudget !== null &&
        (early.length > startupBudget || !early.length || interactive < 0 || r.error || errors.length)
      ) {
        process.exitCode = 1;
        console.error(`Budget de pipelines ${variant.name} : ${early.length} créés (maximum ${startupBudget}).`);
      }
      for (const p of r.pipes) {
        p.dup = seen.has(p.key);
        if (!p.dup) seen.set(p.key, p);
      }
      const tally = a => `${a.length} (${a.reduce((s, p) => s + p.ko, 0)} Ko)`;
      console.log(
        JSON.stringify({
          v: variant.name,
          round,
          pipelinesChargement: {
            créés: tally(early),
            jamaisUtilisés: tally(unused),
            doublons: tally(early.filter(p => p.dup)),
            utilesDistincts: tally(early.filter(p => p.used !== null && !p.dup)),
          },
          pipelinesSession: {
            créés: tally(r.pipes),
            jamaisUtilisés: tally(r.pipes.filter(p => p.used === null)),
            doublons: tally(r.pipes.filter(p => p.dup)),
          },
        }),
      );
      if (process.env.DETAIL) {
        console.log(
          'pipelines (création→prêt, premier usage, Ko, libellé)\n' +
            r.pipes
              .map(
                p =>
                  `${Math.round(p.t)}→${Math.round(p.done ?? -1)} ${p.used === null ? 'JAMAIS' : 'usage ' + Math.round(p.used)} ${p.kind[0]}${p.mode[0]} ${p.ko} Ko ${p.dup ? 'DOUBLON ' : ''}${p.label} wgsl ${p.mods} ${p.key.split('|').slice(0, 3).join(' ')}`,
              )
              .join('\n'),
        );
        console.log(
          'longues',
          r.ev
            .filter(e => e.k === 'long' && e.ms > 80)
            .map(e => `${Math.round(e.at)}:${Math.round(e.ms)}`)
            .join(' '),
        );
        console.log(
          'modules',
          r.ev
            .filter(e => e.k === 'module')
            .map(e => `${Math.round(e.t)}:${e.stage[0]}:${Math.round(e.bytes / 1024)}`)
            .join(' '),
        );
        console.log(
          'attentes GPU',
          r.ev
            .filter(e => e.k === 'gpuWait')
            .map(e => `${Math.round(e.at)}:${Math.round(e.ms)}`)
            .join(' '),
        );
        console.log(
          'états',
          states
            .map(
              s =>
                `${Math.round(s.t)}:${['ready', 'veil', 'busy', 'canvas', 'hair', 'brows', 'interactive'].filter(k => s[k]).join('+')}`,
            )
            .join(' | '),
        );
        console.log(
          'ressources\n' +
            r.res
              .filter(e => e.ko > 150)
              .sort((a, b) => a.at - b.at)
              .map(e => `${e.at}-${e.end} ${e.ko} Ko ${e.name.slice(-70)}`)
              .join('\n'),
        );
      }
      if (process.env.DUMP && round === 1) {
        const dir = join(process.env.DUMP, variant.name);
        await mkdir(dir, { recursive: true });
        await Promise.all(
          r.wgsl.map((m, i) =>
            writeFile(join(dir, `${String(i).padStart(3, '0')}-${Math.round(m.t)}-${m.stage}.wgsl`), m.code),
          ),
        );
      }
    }
  } catch (e) {
    if (unusedBudget !== null || firstFaceDeadline !== null) process.exitCode = 1;
    console.log(JSON.stringify({ v: variant.name, round, échec: String(e).slice(0, 500) }));
  } finally {
    await context.close();
    await browser?.close();
  }
}

for (let round = 1; round <= rounds; round++)
  for (const variant of round % 2 ? variants : [...variants].reverse()) {
    if (cache !== 'warm') {
      await waitForStartLoad();
      await run(variant, round, null, true);
      continue;
    }
    await mkdir('output/load-shaders/profils', { recursive: true });
    const dir = await mkdtemp('output/load-shaders/profils/p-');
    try {
      await run(variant, round, dir, false);
      await waitForStartLoad();
      await run(variant, round, dir, true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
