// Symétrie et zones à préparer, dans le vrai studio : tout ce qui est au journal doit être peint. Chrome sans fenêtre,
// nombres seulement, aucune image.
// node scripts/mirror-zone-drive.mjs   (PROOF_URL : serveur Vite via Portly)
import { openStudio } from './op15-studio.mjs';

const { page, close, errors } = await openStudio({ product: 'blush-rose' });
let failed = 0;
const check = (name, ok, value = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}`, value);
};
// De la joue au front, par la paupière et le sourcil.
const UP = [
    { u: 0.3, v: 0.42 },
    { u: 0.34, v: 0.76 },
  ],
  DOWN = [...UP].reverse();
try {
  page.on('pageerror', e => process.env.VERBOSE && console.log(e.stack));
  await page.evaluate(() => {
    const { lab, wanted } = window.__op15;
    Object.assign(wanted, { brush: 'kabuki', radius: 0.02, flow: 1, pressure: 0.8, brushUnlimited: true });
    lab.simulationPlaying = false;
    lab.prewarmZones = () => {};
    const swap = lab.swapPaintEngine;
    window.__swaps = { now: 0, most: 0, count: 0, painted: 0 };
    const seen = new WeakSet();
    const watch = () => {
      if (seen.has(lab.gpu)) return;
      const { gpu } = lab,
        { apply } = gpu;
      seen.add(gpu);
      gpu.apply = function (...args) {
        if (window.__swaps.now) window.__swaps.painted++;
        return apply.apply(this, args);
      };
    };
    watch();
    lab.swapPaintEngine = async function (...args) {
      const s = window.__swaps;
      s.count++;
      s.most = Math.max(s.most, ++s.now);
      try {
        return await swap.apply(this, args);
      } finally {
        s.now--;
        watch();
      }
    };
  });
  for (const [name, points, speed] of [
    ['montée lente', UP, 300],
    ['montée rapide', UP, 1200],
    ['descente', DOWN, 700],
  ]) {
    await page.evaluate(async () => {
      const { lab, calm, clear } = window.__op15;
      await clear();
      await lab.setKit([lab.exportLook().products[0]]);
      await calm();
      Object.assign(window.__swaps, { most: 0, count: 0, painted: 0 });
      lab.view('front');
    });
    await page.waitForTimeout(600);
    // Trajet droit à l'écran : il franchit l'œil, où la peau s'arrête.
    const track = await page.evaluate(
      ([[from, to], pace]) => {
        const { lab, wanted } = window.__op15;
        Object.assign(wanted, { brushSymmetry: true, brushStabilization: 'off' });
        lab.setOptions({ ...lab.options, ...wanted });
        lab.simulationPlaying = false;
        const a = lab.screenPoint(from, 'skin'),
          b = lab.screenPoint(to, 'skin'),
          count = Math.max(6, Math.round((Math.hypot(b.x - a.x, b.y - a.y) / pace) * 60));
        return Array.from({ length: count + 1 }, (_, i) => ({
          x: a.x + ((b.x - a.x) * i) / count,
          y: a.y + ((b.y - a.y) * i) / count,
        }));
      },
      [points, speed],
    );
    await page.mouse.move(track[0].x, track[0].y);
    await page.mouse.down();
    for (const at of track.slice(1)) {
      await page.mouse.move(at.x, at.y);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    const result = await page.evaluate(async () => {
      const { lab, calm, wait } = window.__op15;
      await wait(500);
      await calm();
      lab.simulationPlaying = false;
      const look = lab.exportLook();
      const amounts = async () => {
        const { layout, material } = await lab.gpu.checkpoint(lab.exportLook()),
          sums = {};
        for (const tile of layout.tiles) {
          let sum = 0;
          for (let i = tile.offset * 4; i < (tile.offset + tile.width * tile.height) * 4; i++) sum += material[i];
          sums[tile.id] = (sums[tile.id] ?? 0) + sum;
        }
        return sums;
      };
      const shown = await amounts();
      await lab.load(look);
      await calm();
      const replayed = await amounts();
      const left = look.strokes.filter(stroke => stroke.samples[0]?.uv.u < 0.5).length;
      return {
        ...window.__swaps,
        shown,
        replayed,
        strokes: look.strokes.length,
        left,
        presses: new Set(look.strokes.map(stroke => lab.pressOf.get(stroke.id))).size,
        regions: Object.fromEntries(look.layers.map(layer => [layer.id, layer.region])),
        shape: Object.keys((await lab.gpu.checkpoint(lab.exportLook())).layout.tiles[0] ?? {}),
      };
    });
    if (process.env.VERBOSE) console.log(JSON.stringify(result));
    const total = Object.values(result.replayed).reduce((sum, v) => sum + v, 0),
      off = Math.max(
        ...Object.keys(result.replayed).map(id => Math.abs((result.shown[id] ?? 0) - result.replayed[id])),
      );
    check(
      `${name} : le visage montre tout le journal`,
      total > 0 && off / total < 1e-4,
      `${((off / total) * 100).toFixed(3)} % d’écart`,
    );
    check(
      `${name} : un moteur à la fois`,
      result.count > 0 && result.most === 1 && result.painted === 0,
      `${result.count} préparations, ${result.most} ensemble, ${result.painted} dépôts perdus`,
    );
    check(
      `${name} : un miroir par geste`,
      result.left > 0 && result.left * 2 === result.strokes,
      `${result.left} sur ${result.strokes}`,
    );
  }
  check('aucune erreur', !errors.length, errors.slice(0, 4).join(' | '));
} finally {
  await close();
}
process.exit(failed ? 1 : 0);
