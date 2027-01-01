// Creux entre les vraies mèches (hair-depth-v1), en nombres. Chrome sans fenêtre, aucune image écrite ni montrée.
// PART=image (STYLES=, TINTS=) : retour exact une fois éteint, luminosité moyenne, contraste entre mèches, scintillement.
// PART=base BASE=http://127.0.0.1:5199 BASE_DIR=/chemin : contre une version sans l'option, servie à part : même image
// éteinte, coût d'une image 1080p allumée en blocs alternés (valable sous une charge de 4).
// PART=app : vrai studio, allumé d'origine, réglage éteint puis rallumé, salon et implantation remesurés.
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const list = (name, fallback) => (process.env[name] ?? fallback).split(','),
  parts = list('PART', 'image,app'),
  styles = list('STYLES', 'atelier-long-layers,atelier-hollywood,atelier-bob-micro,atelier-ponytail,atelier-afro'),
  tints = list('TINTS', 'brown,blond');
/** Coupes sans creux à montrer, tirées ou aérées : l'option n'y gagne presque rien, mais ne doit rien y perdre. */
const EVEN = ['atelier-ponytail', 'atelier-afro', 'atelier-textured-crop'];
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
  if (parts.includes('image') || parts.includes('base')) {
    await page.goto(address(`/@fs${process.cwd()}/scripts/hair-strands-proof.html`));
    await page.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
    await page.evaluate(async () => {
      const lab = window.__strands;
      await lab.ready;
      window.__depth = async on => {
        lab.override({ hairDepth: on ? 'hair-depth-v1' : 'off' });
        const { surface } = lab.internal;
        await surface.hairDepthPending;
        if (surface.lastHairDepth?.error) throw Error(surface.lastHairDepth.error);
        lab.internal.renderRequested = true;
      };
    });
  }
  if (parts.includes('image'))
    for (const style of styles) {
      for (const tint of tints) {
        const r = await page.evaluate(
          async ([id, hairTint]) => {
            const lab = window.__strands,
              takes = async count => {
                const out = [];
                for (let k = 0; k < 4; k++) await lab.pixels();
                for (let k = 0; k < count; k++) out.push((await lab.pixels()).data.slice());
                return out;
              },
              apart = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0),
              least = (many, others) => Math.min(...many.flatMap(a => others.map(b => apart(a, b))));
            lab.override({ hairTint });
            await lab.show({ mode: 'strands', style: id });
            await window.__depth(false);
            lab.hold(true, [700, 700]);
            lab.view('rear');
            const before = await takes(4);
            await window.__depth(true);
            const on = await takes(2);
            await window.__depth(false);
            const after = await takes(4);
            lab.hold(false);
            // Chevelure : ce que l'option change, lu sur l'image d'origine.
            const [a] = before,
              [b] = on;
            let count = 0,
              was = 0,
              now = 0,
              edgeWas = 0,
              edgeNow = 0;
            for (let i = 0; i < a.length - 12; i += 4) {
              if (a[i] === b[i] && a[i + 1] === b[i + 1]) continue;
              count++;
              was += a[i + 1];
              now += b[i + 1];
              edgeWas += Math.abs(a[i + 1] - a[i + 13]);
              edgeNow += Math.abs(b[i + 1] - b[i + 13]);
            }
            return {
              count,
              was: was / count,
              now: now / count,
              contrast: edgeNow / edgeWas - 1,
              back: least(before, after),
              ms: lab.internal.surface.lastHairDepth.ms,
            };
          },
          [style, tint],
        );
        const shift = r.now / r.was - 1;
        say(r.back === 0, `${style} ${tint} : éteinte, l'image d'origine revient au bit près (${r.back} écart)`);
        say(
          r.count > 5_000 && Math.abs(shift) < 0.05 && r.contrast > (EVEN.includes(style) ? -0.01 : 0.02),
          `${style} ${tint} : luminosité ${(shift * 100).toFixed(1)} %, contraste entre mèches +${(r.contrast * 100).toFixed(0)} %, ${r.count} pixels, mesure ${Math.round(r.ms)} ms`,
        );
      }
      const flicker = await page.evaluate(async () => {
        const out = {};
        for (const on of [false, true]) {
          await window.__depth(on);
          for (const view of ['three', 'close']) {
            const { strands, strandsLuma } = await window.__strands.flicker(view, ['strands']);
            (out[view] ??= []).push(strands, strandsLuma);
          }
        }
        return out;
      });
      for (const [view, [off, , on]] of Object.entries(flicker))
        console.log(`  ${style} ${view} : scintillement ${off.toFixed(2)} → ${on.toFixed(2)}`);
    }
  if (parts.includes('base')) {
    // Même banc servi depuis une version sans l'option : images comparées au bit près, puis coûts en blocs alternés.
    const { BASE, BASE_DIR } = process.env;
    if (!BASE || !BASE_DIR) throw Error('BASE= (adresse) et BASE_DIR= (dossier) à donner.');
    const old = await browser.newPage({ viewport: { width: 1100, height: 900 } }),
      pages = [old, page];
    await old.goto(new URL(`/@fs${BASE_DIR}/scripts/hair-strands-proof.html`, BASE).href);
    await old.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
    for (const one of pages)
      await one.evaluate(async style => {
        const lab = window.__strands;
        await lab.ready;
        lab.override({ hairTint: 'brown', hairDepth: 'off' });
        await lab.show({ mode: 'strands', style });
      }, styles[0]);
    // Empreinte de chaque prise : deux images figées peuvent différer de quelques valeurs, d'où plusieurs prises.
    const prints = one =>
      one.evaluate(async () => {
        const lab = window.__strands,
          out = [];
        lab.hold(true, [700, 700]);
        lab.view('rear');
        for (let k = 0; k < 10; k++) {
          const { data } = await lab.pixels();
          const hash = await crypto.subtle.digest('SHA-256', data);
          if (k > 3) out.push([...new Uint8Array(hash)].map(v => v.toString(16).padStart(2, '0')).join(''));
        }
        lab.hold(false);
        return out;
      });
    const [was, now] = [await prints(old), await prints(page)];
    say(
      was.some(print => now.includes(print)),
      `${styles[0]} : option éteinte, même image que la version de référence au bit près`,
    );
    await page.evaluate(() => window.__depth(true));
    const load = loadavg()[0],
      times = { three: [[], []], close: [[], []] };
    for (let block = 0; block < 20; block++)
      for (const view of ['three', 'close'])
        for (const i of block % 2 ? [1, 0] : [0, 1])
          times[view][i].push(
            await pages[i].evaluate(async view => {
              const lab = window.__strands;
              lab.view(view);
              return (await lab.timing([0], { blocks: 1, frames: 15 }, async () => {}))[0].medianMs;
            }, view),
          );
    // Le GPU change de palier d'un bloc à l'autre : l'écart se lit entre blocs voisins, pas entre deux moyennes.
    const at = (list, part) => list.toSorted((a, b) => a - b)[Math.floor(list.length * part)].toFixed(1);
    for (const [view, [a, b]] of Object.entries(times)) {
      const gaps = a.map((ms, k) => b[k] - ms);
      console.log(
        `  ${view} 1080p : ${at(a, 0.5)} → ${at(b, 0.5)} ms ; écart par paires ${at(gaps, 0.5)} ms (quartiles ${at(gaps, 0.25)} à ${at(gaps, 0.75)})`,
      );
    }
    console.log(`  charge ${load.toFixed(1)} → ${loadavg()[0].toFixed(1)}${load < 4 ? '' : ' : indicatif seulement'}`);
  }
  if (parts.includes('app')) {
    await page.goto(address());
    await interactive(page);
    const wear = async style => {
      await set({ hairStyle: style });
      await page.waitForFunction(id => window.__makeupLab.surface.visibleHair?.style === id, style, {
        timeout: 60_000,
      });
    };
    const read = () =>
      page.evaluate(async () => {
        const { surface } = window.__makeupLab;
        await surface.hairDepthPending;
        const strands = surface.visibleHair?.tailoring?.strands,
          bytes = strands?.mesh.geometry.getAttribute('hairDepth').array;
        let dark = 0;
        if (bytes) for (let i = 0; i < bytes.length; i += 8) if (bytes[i] < 255) dark++;
        return { style: surface.visibleHair?.style, dark, total: bytes?.length / 8, last: surface.lastHairDepth };
      });
    const set = patch =>
      page.evaluate(patch => {
        const studio = window.__makeupLab;
        studio.setOptions({ ...studio.options, ...patch });
      }, patch);
    say(
      await page.evaluate(() => window.__makeupLab.options.hairDepth === 'hair-depth-v1'),
      "studio : allumé d'origine",
    );
    await wear('atelier-long-layers');
    const first = await read();
    say(
      first.dark > 1000 && first.last && !first.last.error,
      `studio : ${first.dark} points sur ${first.total} ombrés (${first.style}), ${Math.round(first.last?.ms)} ms`,
    );
    await set({ hairDepth: 'off' });
    say((await read()).dark === 0, 'studio : éteint, aucun point ombré');
    await set({ hairDepth: 'hair-depth-v1' });
    say((await read()).dark === first.dark, 'studio : rallumé, mêmes points ombrés');
    await set({ hairline: { density: 50 } });
    const thin = await read();
    say(thin.dark !== first.dark, `studio : implantation moins dense, remesurée (${thin.dark} points ombrés)`);
    await wear('atelier-pixie');
    const next = await read();
    say(next.dark > 1000, `studio : autre coupe, mesurée à son tour (${next.dark} points ombrés, ${next.style})`);
  }
  say(errors.length === 0, `aucune erreur de page ${errors.slice(0, 2).join(' | ').slice(0, 300)}`);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
