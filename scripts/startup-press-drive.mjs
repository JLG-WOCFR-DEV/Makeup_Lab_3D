// Appui posé pendant le démarrage (OP-17) : visage déjà visible, pinceau tout juste prêt, préparation du produit.
// Chaque passage ouvre un profil vierge ; un trait doit rester entier, du premier au dernier point, là où il a été
// tracé. Écarts en mm sur la peau. Chrome sans fenêtre, nombres seulement, aucune image.
// PROFILE=desktop|mobile  CPU=1  REPEAT=1  STEP=makeup|sculpt|…  MOMENTS= (séparés par des virgules)
//   charge         trait fini avant que le pinceau soit prêt     charge-longue  trait à cheval sur la fin du chargement
//   double         deux traits pendant le chargement             etude          chargement avec une étude enregistrée
//   pret           dès que le pinceau est prêt                   produit(-debut|-apres)  préparation du produit
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const cpu = process.env.CPU === '1',
  mobile = process.env.PROFILE === 'mobile',
  base = process.env.PROOF_URL ?? 'http://localhost:5194/',
  step = process.env.STEP ?? 'makeup',
  repeat = Number(process.env.REPEAT ?? 1);
/** Sur le repli CPU, réserver une zone ne passe par aucune tâche : les moments « produit » n'existent pas. */
const MOMENTS = (
  process.env.MOMENTS ?? `charge,charge-longue,double,etude,pret${cpu ? '' : ',produit-debut,produit,produit-apres'}`
).split(',');
/** Au doigt, moins de points : dix pixels en plus d'une demi-seconde seraient un appui long, donc la pipette. */
const STEPS = mobile ? 8 : 24;
const LINE = [
  { u: 0.71, v: 0.47 },
  { u: 0.78, v: 0.45 },
];
/** Sur l'autre joue : le trait enregistré de « etude », le premier trait de « double ». */
const OTHER = [
  { u: 0.29, v: 0.47 },
  { u: 0.22, v: 0.45 },
];
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const rows = [];

async function pass(moment) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
  try {
    await page.addInitScript(() => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      const marks = (window.__marks = {}),
        seen = (window.__seen = []);
      const watch = () => {
        const lab = window.__makeupLab;
        if (lab?.snapshot.ready) marks.face ??= performance.now();
        if (lab && !seen.hooked) {
          seen.hooked = true;
          const cancel = lab.cancelPress;
          lab.cancelPress = function () {
            seen.push('pipette (appui long)');
            return cancel.call(this);
          };
        }
        if (lab?.canMutate()) marks.brush ??= performance.now();
        if (marks.brush && lab.layerJob) marks.job ??= performance.now();
        // Une préparation plus courte qu'une image ne se voit pas passer : ses calques réservés la prouvent.
        if ((marks.job || (marks.brush && lab.getLayers().length)) && !lab.layerJob) marks.jobEnd ??= performance.now();
        requestAnimationFrame(watch);
      };
      watch();
      const note = event => {
        const lab = window.__makeupLab;
        if (!lab) return;
        const state = [
          lab.startupPending && 'chargement',
          lab.openingStudy && 'étude',
          lab.snapshot.preparingShaders && 'shaders',
          lab.layerJob && 'produit',
          lab.ioLocks > (lab.layerJob ? 1 : 0) && 'verrou',
        ].filter(Boolean);
        seen.push(`${event.type.slice(7)} ${Math.round(performance.now())} ${state.join('+')}`.trim());
      };
      for (const type of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(type, note, true);
    });
    await page.goto(`${base}?step=${step}${cpu ? '&paint=cpu' : ''}`, { waitUntil: 'domcontentloaded' });
    const reach = (test, timeout = 120_000) => page.waitForFunction(test, null, { timeout, polling: 'raf' });
    await reach(() => window.__marks.face);
    const client = mobile ? await context.newCDPSession(page) : null;
    const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
    /** Trace la ligne là où elle est à l'écran au moment de l'appui. */
    const press = async (line, middle) => {
      const aim = () =>
        page.evaluate(
          ([a, b, steps]) =>
            Array.from({ length: steps + 1 }, (_, i) => {
              const uv = { u: a.u + ((b.u - a.u) * i) / steps, v: a.v + ((b.v - a.v) * i) / steps },
                at = window.__makeupLab.screenPoint(uv, 'skin');
              return { x: at.x, y: at.y };
            }),
          [...line, STEPS],
        );
      // Le tiroir se replie après le premier trait et le visage se recentre : viser là où il est au moment d'appuyer.
      // Pendant l'appui, le studio ne bouge plus la vue.
      let track = await aim();
      for (let i = 0, last; i < 20 && JSON.stringify(last) !== JSON.stringify(track); i++) {
        last = track;
        await page.waitForTimeout(60);
        track = await aim();
      }
      // Un vrai doigt n'attend pas la page : ses points partent à cadence fixe, même si elle est figée.
      const sent = [];
      if (mobile) sent.push(touch('touchStart', [track[0]]));
      else {
        await page.mouse.move(track[0].x, track[0].y);
        await page.mouse.down();
      }
      for (const [i, at] of track.slice(1).entries()) {
        if (i === STEPS / 2) await middle?.();
        if (mobile) {
          await new Promise(resolve => setTimeout(resolve, 24));
          sent.push(touch('touchMove', [at]));
        } else await page.mouse.move(at.x, at.y);
      }
      if (mobile) await Promise.all([...sent, touch('touchEnd', [])]);
      else await page.mouse.up();
    };
    const settled = async () => {
      await page.waitForTimeout(500);
      await reach(() => window.__makeupLab.canMutate() && !window.__makeupLab.layerJob);
      await page.waitForTimeout(300);
    };
    let before = 0;
    if (moment === 'etude') {
      await reach(() => window.__makeupLab.canMutate());
      await press(OTHER);
      await settled();
      before = await page.evaluate(() => window.__makeupLab.snapshot.presses);
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).first().click();
      await page
        .getByText(/enregistré/i)
        .first()
        .waitFor({ timeout: 20_000 });
      await settled();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await reach(() => window.__marks?.face);
    }
    if (moment === 'pret') await reach(() => window.__makeupLab.canMutate());
    if (moment === 'produit-debut' || moment === 'produit') await reach(() => window.__makeupLab.layerJob);
    if (moment === 'produit-apres') await reach(() => window.__marks.jobEnd);
    if (moment === 'double') await press(OTHER);
    // Un appui « long » chevauche la fin de l'attente : la seconde moitié du trait arrive pinceau prêt.
    await press(LINE, async () => {
      if (moment === 'charge-longue') await reach(() => window.__makeupLab.canMutate(), 60_000);
      if (moment === 'produit') await reach(() => !window.__makeupLab.layerJob, 60_000);
    });
    await settled();
    const row = await page.evaluate(line => {
      const lab = window.__makeupLab,
        world = uv => lab.surface.paintWorldPoint(uv, 'skin'),
        mm = (a, b) => +(world(a).distanceTo(world(b)) * 10).toFixed(1);
      // Seul le trait mesuré : celui de l'autre joue compte par son appui.
      const samples = lab
        .exportLook()
        .strokes.flatMap(stroke => stroke.samples.map(sample => sample.uv))
        .filter(uv => uv.u > 0.5);
      return {
        presses: lab.snapshot.presses,
        samples: samples.length,
        startMm: samples.length ? mm(samples[0], line[0]) : null,
        endMm: samples.length ? mm(samples.at(-1), line[1]) : null,
        // Le plus grand vide entre deux points posés, à comparer à la longueur du trait.
        holeMm: Math.max(0, ...samples.slice(1).map((uv, i) => mm(uv, samples[i]))),
        lengthMm: mm(line[0], line[1]),
        product: lab.options.productId,
        region: lab.snapshot.region,
        error: lab.snapshot.error,
        marks: Object.fromEntries(Object.entries(window.__marks).map(([key, at]) => [key, Math.round(at)])),
        seen: window.__seen,
      };
    }, LINE);
    const wanted = moment === 'double' ? 2 : before + 1;
    // Au-delà de dix secondes d'attente, le studio annule l'appui et le dit : résultat voulu, compté à part.
    const expired = row.region.includes('trop longtemps');
    const whole =
      row.samples > 0 &&
      row.presses === wanted &&
      row.startMm <= 1 &&
      row.endMm <= 1 &&
      row.holeMm <= (row.lengthMm / STEPS) * 4 &&
      (moment !== 'etude' || before === 1);
    const ok = (whole || expired) && !row.error && !errors.length;
    rows.push({ moment, ok, expired, wanted, load: Math.round(loadavg()[0]), ...row, errors });
    console.log(
      `${expired ? '·' : ok ? '✓' : '✗'} ${moment} · ${row.product} · ${row.samples} pts, ${row.presses}/${wanted} appui(s) · départ ${row.startMm} mm, fin ${row.endMm} mm, vide ${row.holeMm} mm sur ${row.lengthMm} · ${row.seen.join(' → ')} · ${JSON.stringify(row.marks)}${ok && !expired ? '' : ` · ${row.region} ${row.error ?? ''} ${errors.join(' | ')}`}`,
    );
  } catch (error) {
    rows.push({ moment, ok: false, error: String(error.message).slice(0, 300), errors });
    console.log(`✗ ${moment} · ${String(error.message).slice(0, 200)} ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}

try {
  for (let i = 0; i < repeat; i++) for (const moment of MOMENTS) await pass(moment);
} finally {
  await browser.close();
}
await mkdir('output/startup-press', { recursive: true });
await writeFile(
  `output/startup-press/${mobile ? 'mobile' : 'desktop'}-${cpu ? 'cpu' : 'gpu'}-${step}-${MOMENTS.join('+')}.json`,
  JSON.stringify(rows, null, 2),
);
const failed = rows.filter(row => !row.ok).length,
  expired = rows.filter(row => row.expired).length;
console.log(`${rows.length} passages, ${failed} en échec, ${expired} annulé(s) après 10 s d'attente`);
process.exitCode = failed ? 1 : 0;
