// Peindre avant l'arrivée des cheveux (OP-21, startup-early-brush-v1) : des traits courts s'enchaînent dès que le
// visage se voit, jusqu'à ce que coiffure et sourcils soient là. Chaque trait doit rester entier, aucune pièce ne
// doit paraître pendant un trait, et les images ne doivent pas se figer sous la main.
// Chrome sans fenêtre, nombres seulement, aucune image.
// PROOF_URL  PROFILE=desktop|mobile  CACHE=fresh|cold (shaders inconnus du système)  MBPS=20  REPEAT=1
// GAP_MS=200  plus long trou entre deux images pendant un trait ; sans valeur imposée, il est affiché sans juger.
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { DESKTOP, MOBILE, address, launchStudio } from './studio-ui.mjs';

const mobile = process.env.PROFILE === 'mobile',
  cold = process.env.CACHE === 'cold',
  limit = Number(process.env.GAP_MS ?? 0),
  STEPS = 12;
/** Une ligne de joue par trait, à hauteur différente ; les deux joues alternent. */
const line = i => {
  const v = 0.44 + (i % 5) * 0.012,
    left = i % 2;
  return left
    ? [
        { u: 0.29, v },
        { u: 0.23, v: v - 0.015 },
      ]
    : [
        { u: 0.71, v },
        { u: 0.77, v: v - 0.015 },
      ];
};
const browser = await launchStudio(),
  rows = [];

async function pass() {
  const context = await browser.newContext({ ...(mobile ? MOBILE : DESKTOP), reducedMotion: 'reduce' }),
    page = await context.newPage(),
    errors = [];
  page.on('pageerror', error => errors.push(String(error.message).slice(0, 200)));
  try {
    await page.addInitScript(
      salt => {
        localStorage.setItem('makeup-lab.welcome.v1', 'closed');
        const S = (window.__early = { marks: {}, frames: [], long: [], downs: [], ups: [], cut: [], first: null });
        if (salt && globalThis.GPUDevice) {
          // Même sel que `load-shaders-drive.mjs` : le cache Metal du système ne connaît plus aucun shader.
          const create = GPUDevice.prototype.createShaderModule;
          GPUDevice.prototype.createShaderModule = function (d) {
            const code = d.code.replace(
              /(@(?:vertex|fragment|compute)[^{]*?fn\s+\w+\s*\([^{]*?\{)/s,
              `var<private> lsSalt : u32 = ${salt}u;\n$1\n\tlsSalt = lsSalt * 1664525u + ${salt}u;\n`,
            );
            return create.call(this, { ...d, code });
          };
        }
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) S.long.push([Math.round(e.startTime), Math.round(e.duration)]);
        }).observe({ type: 'longtask', buffered: true });
        let hair = 'none',
          brows = false;
        const watch = now => {
          S.frames.push(now);
          const lab = window.__makeupLab;
          if (lab) {
            const s = lab.snapshot;
            if (s.ready) S.marks.face ??= now;
            if (lab.surface && !S.watched) {
              // Lu à l'instant où la pièce est posée : à l'image suivante, un nouvel appui a pu commencer.
              S.watched = true;
              const watchPiece = (owner, field, name) => {
                let piece = owner[field];
                Object.defineProperty(owner, field, {
                  configurable: true,
                  enumerable: true,
                  get: () => piece,
                  set: next => {
                    if (next && next !== piece && S.downs.length > S.ups.length) S.cut.push(name);
                    piece = next;
                  },
                });
              };
              watchPiece(lab.surface, 'hair', 'coiffure');
              watchPiece(lab.surface.brows, 'shown', 'sourcils');
            }
            if (lab.canMutate()) S.marks.brush ??= now;
            if (s.hairShown !== hair) {
              hair = s.hairShown;
              S.marks.hair ??= now;
            }
            if (S.marks.brush && !!lab.surface.brows.shown !== brows) {
              brows = !!lab.surface.brows.shown;
              if (brows) S.marks.brows ??= now;
            }
            if (S.marks.brush && !s.completingStartup) S.marks.dressed ??= now;
            // Une image complète après le premier point posé : la couleur est à l'écran.
            if (S.first === null && S.inked) S.first = now;
            S.inked ||= S.downs.length > 0 && lab.look.strokes.length > 0;
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
        // Mac surchargé : un doigt vraiment resté 520 ms sur place ouvre la pipette, à raison (`TOUCH_GESTURES`). Lu sur
        // l'heure des événements, cet appui n'est pas un trait : il est compté à part, et annoncé.
        S.held = [];
        let contact = null;
        const settled = (e, end) => {
          if (!contact || (!end && Math.hypot(e.clientX - contact.x, e.clientY - contact.y) <= 10)) return;
          if (e.pointerType === 'touch' && e.timeStamp - contact.t >= 500) S.held.push(contact.i);
          contact = null;
        };
        addEventListener(
          'pointerdown',
          e => {
            contact = { x: e.clientX, y: e.clientY, t: e.timeStamp, i: S.downs.length };
            S.downs.push(e.timeStamp);
          },
          true,
        );
        addEventListener('pointermove', e => settled(e, false), true);
        addEventListener('pointerup', e => settled(e, true), true);
        for (const type of ['pointerup', 'pointercancel'])
          addEventListener(type, () => S.ups.push(performance.now()), true);
        addEventListener('pointercancel', () => S.cut.push('appui interrompu'), true);
      },
      cold ? 1 + Math.floor(Math.random() * 1e6) : 0,
    );
    const client = await context.newCDPSession(page);
    if (process.env.MBPS) {
      await client.send('Network.enable');
      await client.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 20,
        downloadThroughput: Number(process.env.MBPS) * 125_000,
        uploadThroughput: 1_250_000,
      });
    }
    await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
    // L'appui part dès que le visage se voit, sans attendre que le studio se dise prêt.
    await page.waitForFunction(() => window.__early.marks.face, null, { timeout: 180_000, polling: 'raf' });
    const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    let strokes = 0;
    const until = Date.now() + 40_000;
    for (let after = 0; after < 2 && Date.now() < until;) {
      const track = await page.evaluate(
        ([[a, b], steps]) =>
          Array.from({ length: steps + 1 }, (_, i) => {
            const t = i / steps,
              at = window.__makeupLab.screenPoint({ u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t }, 'skin');
            return { x: at.x, y: at.y };
          }),
        [line(strokes), STEPS],
      );
      // Une vraie main n'attend pas la page : les points partent à cadence fixe, même si une image tarde.
      const sent = [],
        send = (type, at) =>
          sent.push(
            mobile
              ? touch({ down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], at ? [at] : [])
              : type === 'move'
                ? page.mouse.move(at.x, at.y)
                : page.mouse[type](),
          );
      if (!mobile) send('move', track[0]);
      send('down', track[0]);
      for (const at of track.slice(1)) {
        await sleep(35);
        send('move', at);
      }
      // Lancés ensemble, Chrome fond le dernier déplacement dans le lever : un vrai pointeur s'arrête avant.
      await Promise.all(sent);
      send('up');
      await Promise.all(sent);
      strokes++;
      await sleep(140);
      if (await page.evaluate(() => window.__early.marks.dressed)) after++;
    }
    await page.waitForFunction(() => window.__makeupLab.canMutate(), null, { timeout: 60_000, polling: 100 });
    await sleep(400);
    const row = await page.evaluate(
      lines => {
        const lab = window.__makeupLab,
          S = window.__early,
          world = uv => lab.surface.paintWorldPoint(uv, 'skin'),
          mm = (a, b) => world(a).distanceTo(world(b)) * 10;
        const samples = lab.exportLook().strokes.flatMap(stroke => stroke.samples.map(sample => sample.uv));
        // Chaque trait se reconnaît à ses deux bouts : le point posé le plus proche de chacun.
        const near = uv => Math.min(...samples.map(at => mm(at, uv)));
        const drawn = lines.filter((_, i) => !S.held.includes(i)),
          starts = drawn.map(([a]) => near(a)),
          ends = drawn.map(([, b]) => near(b));
        let worst = 0,
          at = 0;
        for (let i = 1; i < S.frames.length; i++) {
          const from = S.frames[i - 1],
            to = S.frames[i];
          if (S.downs.some((down, k) => from < (S.ups[k] ?? Infinity) && to > down) && to - from > worst) {
            worst = to - from;
            at = from;
          }
        }
        const after = S.long.filter(([start]) => start > S.marks.brush);
        return {
          marks: Object.fromEntries(Object.entries(S.marks).map(([k, v]) => [k, Math.round(v)])),
          firstInkMs: S.first === null ? null : Math.round(S.first - S.marks.face),
          presses: lab.snapshot.presses,
          held: S.held.length,
          startMm: +Math.max(...starts).toFixed(1),
          endMm: +Math.max(...ends).toFixed(1),
          worstGapMs: Math.round(worst),
          worstAt: Math.round(at),
          longestTaskMs: Math.max(0, ...after.map(([, ms]) => ms)),
          hair: lab.snapshot.hairShown,
          hairError: lab.snapshot.hairError,
          brows: lab.snapshot.browStyle,
          cut: S.cut,
          error: lab.snapshot.error,
        };
      },
      Array.from({ length: strokes }, (_, i) => line(i)),
    );
    const ok =
      row.presses >= strokes - row.held &&
      row.presses <= strokes &&
      strokes - row.held >= 3 &&
      row.startMm <= 1 &&
      row.endMm <= 1 &&
      !row.cut.length &&
      !row.error &&
      !row.hairError &&
      row.hair !== 'none' &&
      !errors.length &&
      (!limit || row.worstGapMs <= limit);
    rows.push({ ok, strokes, load: +loadavg()[0].toFixed(1), ...row, errors });
    console.log(
      `${ok ? '✓' : '✗'} ${mobile ? 'mobile' : 'bureau'} ${cold ? 'à froid' : 'profil vierge'}${process.env.MBPS ? ` ${process.env.MBPS} Mbit/s` : ''} · visage ${row.marks.face}, pinceau ${row.marks.brush}, sourcils ${row.marks.brows}, coiffure ${row.marks.hair} ms · première couleur ${row.firstInkMs} ms après le visage · ${row.presses}/${strokes} traits${row.held ? ` (${row.held} appui(s) resté(s) sur place, Mac chargé)` : ''}, départ à ${row.startMm} mm, fin à ${row.endMm} mm · plus long trou sous la main ${row.worstGapMs} ms (à ${row.worstAt}) · tâche ${row.longestTaskMs} ms${row.cut.length ? ` · coupé : ${row.cut}` : ''}${row.error ?? ''}${row.hairError ?? ''} ${errors.join(' | ')} · charge ${loadavg()[0].toFixed(1)}`,
    );
  } catch (error) {
    rows.push({ ok: false, error: String(error.message).slice(0, 300), errors });
    console.log(`✗ ${String(error.message).slice(0, 300)} ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}
try {
  for (let i = 0; i < Number(process.env.REPEAT ?? 1); i++) await pass();
} finally {
  await browser.close();
}
await mkdir('output/early-brush', { recursive: true });
await writeFile(
  `output/early-brush/${mobile ? 'mobile' : 'desktop'}-${cold ? 'cold' : 'fresh'}${process.env.MBPS ? `-${process.env.MBPS}` : ''}.json`,
  JSON.stringify(rows, null, 2),
);
process.exitCode = rows.every(row => row.ok) ? 0 : 1;
