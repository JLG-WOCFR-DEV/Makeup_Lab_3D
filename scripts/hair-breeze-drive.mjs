// Courant d'air dans les cheveux (hair-breeze-v1), comparé à la brise d'origine sur les mêmes guides, en nombres.
// Chrome sans fenêtre, aucune image écrite ni montrée. 40 secondes simulées par cas, plus vite que le temps réel.
// STYLES=long-straight,bob  MODES=cards,strands
import { address, launchStudio } from './studio-ui.mjs';

const list = (name, fallback) => (process.env[name] ?? fallback).split(','),
  styles = list('STYLES', 'long-straight,bob'),
  modes = list('MODES', 'cards,strands');
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const browser = await launchStudio();
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } }),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(address(`/@fs${process.cwd()}/scripts/hair-strands-proof.html`));
  await page.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
  await page.evaluate(() => window.__strands.ready);
  for (const style of styles)
    for (const mode of modes) {
      const r = await page.evaluate(
        async ([id, mode]) => {
          const lab = window.__strands,
            { internal } = lab,
            { setHairBreeze } = await import('/src/hair-breeze.ts'),
            { HAIR_DYNAMICS } = await import('/src/hair-dynamics.ts'),
            P = HAIR_DYNAMICS.nodes;
          await lab.show({ mode, style: id });
          lab.view('three');
          lab.hold(true, [700, 700]);
          const hair = internal.surface.visibleHair,
            motion = hair.strandsShown ? hair.strandMotion : hair.cardMotion.motion,
            head = { angularVelocityY: 0, pitch: 0, roll: 0 },
            grab = async () => {
              await lab.pixels();
              return (await lab.pixels()).data.slice();
            },
            apart = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0),
            least = async before => {
              let best = Infinity;
              for (let i = 0; i < 5 && best; i++) {
                const now = await grab();
                for (const one of before) best = Math.min(best, apart(one, now));
              }
              return best;
            };
          setHairBreeze(false);
          hair.physics.breeze = 1;
          for (let i = 0; i < 400 && !motion.dynamics && !motion.stats.error; i++) {
            hair.stepPhysics(1 / 60, head, null);
            await new Promise(done => setTimeout(done, 25));
          }
          const { dynamics } = motion;
          if (!dynamics) return { error: motion.stats.error || 'guides absents' };
          const { rig } = dynamics,
            drive = { spin: [0, 0, 0], down: [0, -1, 0], pivot: [0, 1.54, 0.005], breeze: 1 },
            // Pointes assez libres pour bouger, et leurs voisines à moins de 3 cm ou à plus de 12.
            tips = Array.from({ length: rig.guides }, (_, g) => g * P + P - 1).filter(n => rig.free[n] > 0.03),
            gap = (a, b) => Math.hypot(...[0, 1, 2].map(c => rig.rest[a * 3 + c] - rig.rest[b * 3 + c])),
            pairs = keep => {
              const out = [];
              for (let i = 0; i < tips.length && out.length < 150; i += 2)
                for (let j = i + 1; j < tips.length; j += 3)
                  if (keep(gap(tips[i], tips[j]))) {
                    out.push([i, j]);
                    break;
                  }
              return out;
            },
            near = pairs(d => d < 0.03),
            far = pairs(d => d > 0.12);
          const run = on => {
            setHairBreeze(on);
            dynamics.reset();
            const rows = [];
            let peak = 0,
              cost = 0,
              sum = 0,
              up = 0,
              deepest = 0;
            for (let f = 0; f < 2400; f++) {
              dynamics.step(1 / 60, drive);
              cost += dynamics.stats.stepMs / 2400;
              if (f < 120 || f % 6) continue;
              peak = Math.max(peak, dynamics.stats.maximum);
              const row = new Float32Array(tips.length * 3);
              tips.forEach((n, i) => row.set(dynamics.shift.subarray(n * 3, n * 3 + 3), i * 3));
              rows.push(row);
              for (let i = 0; i < row.length; i++) {
                sum += row[i] ** 2;
                if (i % 3 === 1) up += row[i] ** 2;
              }
              // Profondeur sous la garde de chaque nœud libre : la mèche entrerait dans la peau.
              if (f % 60 === 0)
                for (let n = 0; n < rig.free.length; n++) {
                  if (!rig.free[n]) continue;
                  const at = [0, 1, 2].map(c => rig.rest[n * 3 + c] + dynamics.shift[n * 3 + c]);
                  deepest = Math.max(deepest, rig.gap[n] - rig.slack[n] - dynamics.field.distance(...at));
                }
            }
            const like = ([a, b]) => {
                let ab = 0,
                  aa = 0,
                  bb = 0;
                for (const row of rows)
                  for (let c = 0; c < 3; c++) {
                    ab += row[a * 3 + c] * row[b * 3 + c];
                    aa += row[a * 3 + c] ** 2;
                    bb += row[b * 3 + c] ** 2;
                  }
                return ab / Math.sqrt(aa * bb || 1);
              },
              mean = list => list.reduce((s, pair) => s + like(pair), 0) / (list.length || 1);
            // Répétition : ressemblance du mouvement avec lui-même 2 à 12 s plus tard, au décalage le plus favorable.
            let again = 0;
            for (let lag = 20; lag <= 120; lag += 2) {
              let ab = 0,
                aa = 0,
                bb = 0;
              for (let i = 0; i + lag < rows.length; i++)
                for (let k = 0; k < rows[i].length; k += 5) {
                  const u = rows[i][k],
                    v = rows[i + lag][k];
                  ab += u * v;
                  aa += u * u;
                  bb += v * v;
                }
              again = Math.max(again, ab / Math.sqrt(aa * bb || 1));
            }
            // Pour information : mouvement des instants vifs, rapporté à celui des instants calmes.
            const force = rows
                .map(row => Math.sqrt(row.reduce((n, v) => n + v * v, 0) / tips.length))
                .toSorted((a, b) => a - b),
              gusts = force[Math.floor(force.length * 0.9)] / force[Math.floor(force.length * 0.1)];
            return {
              peak: peak * 1000,
              level: Math.sqrt(sum / rows.length / tips.length) * 1000,
              up: Math.sqrt(up / (sum || 1)),
              near: mean(near),
              far: mean(far),
              again,
              gusts,
              deepest: deepest * 1000,
              cost,
            };
          };
          const old = run(false),
            air = run(true),
            shownBefore = (hair.resetMotion(), setHairBreeze(false), await grab()),
            rest = [shownBefore, await grab(), await grab()];
          // À l'image : même mouvement d'origine avant et après un passage du courant d'air, puis repos exact.
          const play = async on => {
            hair.resetMotion();
            setHairBreeze(on);
            for (let f = 0; f < 200; f++) hair.stepPhysics(1 / 60, head, null);
            return [await grab(), await grab(), await grab()];
          };
          const before = await play(false),
            moved = await play(true),
            effect = Math.min(...before.map(one => apart(one, moved[0])));
          await play(false);
          const after = await least(before);
          hair.resetMotion();
          const back = await least(rest);
          lab.hold(false);
          return {
            old,
            air,
            effect,
            after,
            back,
            guides: rig.guides,
            tips: tips.length,
            near: near.length,
            far: far.length,
          };
        },
        [style, mode],
      );
      if (r.error) {
        say(false, `${style} (${mode}) · ${r.error}`);
        continue;
      }
      console.log(`— ${style} (${mode}) · ${r.tips} pointes libres sur ${r.guides} · paires ${r.near} et ${r.far}`);
      for (const [name, v] of [
        ['origine', r.old],
        ['courant d’air', r.air],
      ])
        console.log(
          `  ${name.padEnd(14)} moyen ${v.level.toFixed(2)} mm · pointe ${v.peak.toFixed(1)} mm · part verticale ${(v.up * 100).toFixed(0)} % · voisines ${v.near.toFixed(2)} · éloignées ${v.far.toFixed(2)} · répétition ${v.again.toFixed(2)} · vif/calme ${v.gusts.toFixed(1)} · sous la peau ${v.deepest.toFixed(2)} mm · ${v.cost.toFixed(2)} ms par image`,
        );
      say(r.air.near > 0.8, `${style} (${mode}) · les mèches voisines restent groupées`);
      say(r.air.again < r.old.again - 0.1, `${style} (${mode}) · le mouvement se répète moins`);
      say(
        r.air.level < r.old.level * 2 && r.air.peak < 30,
        `${style} (${mode}) · reste une brise : au plus deux fois le mouvement moyen d'origine`,
      );
      say(
        r.air.deepest <= Math.max(0.1, r.old.deepest + 0.1),
        `${style} (${mode}) · aucune mèche n'entre davantage dans la peau`,
      );
      say(r.effect > 500, `${style} (${mode}) · l'image change (${r.effect} valeurs)`);
      say(
        r.after === 0 && r.back === 0,
        `${style} (${mode}) · éteint : mouvement d'origine et repos au bit près (${r.after} et ${r.back})`,
      );
    }
  say(!errors.length, `aucune erreur ${errors.join(' | ')}`);
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
