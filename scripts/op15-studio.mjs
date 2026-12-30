// OP-15 · ouverture du studio pour les pilotes du guide de liner : Chrome sans fenêtre, profil vierge, une seule crème.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL_ = process.env.PROOF_URL ?? 'http://localhost:5194/';

export async function openStudio({
  product,
  face = 'makeup-neutral',
  cpu = false,
  viewport = { width: 1440, height: 900 },
  mobile = false,
  step = 'eyes',
}) {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ??
      `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
  });
  try {
    const context = await browser.newContext({
      viewport,
      reducedMotion: 'reduce',
      ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    context.setDefaultTimeout(10_000);
    // Par les préférences, pas seulement par les options : React réécrit les options à chaque rendu.
    await context.addInitScript(wanted => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.graphics.v1', 'high');
      localStorage.setItem('makeup-lab.face.v1', wanted);
    }, face);
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 200));
    });
    await page.goto(`${URL_}?step=${step}&layout=immersive${cpu ? '&paint=cpu' : ''}`);
    await page.waitForFunction(
      () =>
        window.__makeupLab?.snapshot?.error || (window.__makeupLab?.canMutate() && !window.__makeupLab.startupPending),
      null,
      { timeout: 120_000 },
    );
    await page.evaluate(install, { root: `/@fs${process.cwd()}`, product });
    return { page, errors, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/** Aides de page : étude neuve à un produit, pose et vue tenues, tracés mesurés en mm sur la peau. */
async function install({ root, product: id }) {
  const lab = window.__makeupLab,
    domain = await import(`${root}/packages/domain/src/index.ts`),
    wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
    calm = async () => {
      for (let i = 0; i < 1500 && (!lab.canMutate() || lab.layerJob); i++) await wait(20);
    },
    product = domain.skinApplicationProduct(domain.catalogEntry(id).product);
  if (lab.snapshot.error) throw new Error(lab.snapshot.error);
  const wanted = { productId: product.id, tool: 'deposit', brush: 'liner', radius: 0.006, pressure: 0.7, flow: 0.5 };
  const pose = async eyes => {
    lab.setOptions({
      ...lab.options,
      ...wanted,
      faceMotion: { intensity: 1, eyeSteps: true, lipFinish: true, ...lab.options.faceMotion, enabled: false, eyes },
    });
    await wait(700);
  };
  const clear = async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      await calm();
      if (!lab.exportLook().strokes.length) return;
      lab.clear();
      await wait(60);
    }
    throw new Error('étude non vidée');
  };
  const world = uv => lab.surface.paintWorldPoint(uv, 'skin');
  /** Le trait voulu, échantillonné en longueur, en mm (100 unités par mètre). */
  const dense = points => {
    const out = [];
    for (let i = 1; i < points.length; i++)
      for (let k = i === 1 ? 0 : 1; k <= 12; k++)
        out.push({
          u: points[i - 1].u + ((points[i].u - points[i - 1].u) * k) / 12,
          v: points[i - 1].v + ((points[i].v - points[i - 1].v) * k) / 12,
        });
    return out;
  };
  const mm = (a, b) => a.distanceTo(b) * 10;
  const segment = (p, a, b) => {
    const ab = b.clone().sub(a),
      t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq())));
    return p.distanceTo(a.clone().addScaledVector(ab, t)) * 10;
  };
  /** Occupations du studio vues par le pointeur pendant un tracé : un échantillon reçu alors attend ou se perd. */
  const busy = new Set();
  addEventListener(
    'pointermove',
    () => {
      if (lab.snapshot.preparingShaders) busy.add('shaders');
      if (lab.layerJob) busy.add('calque');
      if (lab.ioLocks > (lab.layerJob ? 1 : 0)) busy.add('verrou');
    },
    true,
  );
  await calm();
  lab.clear();
  await calm();
  await lab.setKit([product]);
  await calm();
  await pose('open');
  lab.view('eyes');
  await wait(900);
  window.__op15 = {
    lab,
    wait,
    calm,
    clear,
    pose,
    world,
    dense,
    segment,
    mm,
    product: product.id,
    busy: () => [...busy].join('+'),
    wanted,
    scale: points => {
      const a = lab.screenPoint(points[0], 'skin'),
        b = lab.screenPoint(points.at(-1), 'skin');
      return +(Math.hypot(a.x - b.x, a.y - b.y) / mm(world(points[0]), world(points.at(-1)))).toFixed(2);
    },
    /** Étude vidée, options tenues ; rend le trajet à l'écran à `speed` px/s, un point toutes les 1/60 s. */
    begin: async (points, brushStabilization, speed = 160) => {
      await clear();
      Object.assign(wanted, { brushStabilization, brushSymmetry: false });
      lab.setOptions({ ...lab.options, ...wanted });
      busy.clear();
      const screen = dense(points).map(uv => lab.screenPoint(uv, 'skin')),
        length = [0];
      for (let i = 1; i < screen.length; i++)
        length.push(length[i - 1] + Math.hypot(screen[i].x - screen[i - 1].x, screen[i].y - screen[i - 1].y));
      const count = Math.max(12, Math.round((length.at(-1) / speed) * 60)),
        track = [];
      for (let k = 0, i = 1; k <= count; k++) {
        const at = (length.at(-1) * k) / count;
        while (i < length.length - 1 && length[i] < at) i++;
        const t = (at - length[i - 1]) / Math.max(1e-9, length[i] - length[i - 1]);
        track.push({
          x: screen[i - 1].x + (screen[i].x - screen[i - 1].x) * t,
          y: screen[i - 1].y + (screen[i].y - screen[i - 1].y) * t,
        });
      }
      return track;
    },
    deviation: async points => {
      await calm();
      const line = dense(points).map(world),
        samples = lab.exportLook().strokes.flatMap(stroke => stroke.samples.map(sample => world(sample.uv))),
        far = samples
          .map(p => {
            let best = Infinity;
            for (let i = 1; i < line.length; i++) best = Math.min(best, segment(p, line[i - 1], line[i]));
            return best;
          })
          .sort((a, b) => a - b);
      return {
        samples: far.length,
        busy: [...busy].join('+'),
        mean: far.reduce((sum, v) => sum + v, 0) / far.length,
        p95: far[Math.min(far.length - 1, Math.floor(far.length * 0.95))],
        tip: mm(samples.at(-1), line.at(-1)),
        missed: Math.max(
          ...line.map(p => Math.min(...samples.slice(1).map((sample, i) => segment(p, samples[i], sample)))),
        ),
      };
    },
  };
}
