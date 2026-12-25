// Pose d'une pendante dans le vrai studio, profil vierge : part de la lecture, des contacts (peau, métal, mèches), images suivantes,
// et empreinte exacte du résultat (poses, balancement, mèches) pour comparer deux versions.
// Usage : node scripts/jewelry-fit-drive.mjs <url> [sortie.json] ; PROFILE=1 écrit les fonctions les plus coûteuses ; HAIR=a,b.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const b = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
const context = await b.newContext({ viewport: { width: 1440, height: 900 } }),
  page = await context.newPage(),
  errors = [],
  rows = [],
  prints = {};
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
await page.addInitScript(() => localStorage.setItem('makeup-lab.face-motion.v1', JSON.stringify({ enabled: false })));
await page.goto(process.argv[2] + '/?step=jewelry');
await page.waitForFunction(
  () =>
    window.__makeupLab?.snapshot?.interactive &&
    !window.__makeupLab.arriving &&
    !window.__makeupLab.snapshot.preparingShaders,
  null,
  { timeout: 120000 },
);
await page.waitForTimeout(3000);
await page.evaluate(() => {
  const lab = window.__makeupLab,
    j = lab.surface.jewelry,
    c = j.collision;
  window.__t = {};
  window.__on = true;
  const wrap = (o, n, label = n) => {
    const f = o[n].bind(o);
    o[n] = (...a) => {
      const t = performance.now();
      try {
        return f(...a);
      } finally {
        window.__t[label] = (window.__t[label] ?? 0) + performance.now() - t;
      }
    };
  };
  wrap(c, 'rebuild');
  wrap(c, 'fit');
  wrap(c, 'hangFit');
  wrap(j, 'fitPendents');
  wrap(j, 'set');
  window.__wrapHair = () => {
    const h = j.hair;
    if (h && !h.__w) {
      h.__w = true;
      wrap(h, 'setJewelryContact');
    }
  };
  window.__hash = values => {
    let h = 2166136261;
    const u = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    return (h >>> 0).toString(16);
  };
});
const set = async (slots, size = 1) =>
  page.evaluate(
    async ({ slots, size }) => {
      window.__wrapHair();
      const lab = window.__makeupLab,
        j = lab.surface.jewelry;
      window.__t = {};
      const frames = [];
      let last = performance.now(),
        on = true;
      const tick = () => {
        const n = performance.now();
        frames.push(n - last);
        last = n;
        if (on) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const t0 = performance.now();
      lab.setOptions({
        ...lab.options,
        jewelryMotion: false,
        hairMotion: false,
        jewelry: { model: 'face-jewelry-v2', slots, metal: 'gold', size, individual: {} },
      });
      while (performance.now() - t0 < 8000 && !Object.entries(slots).every(([k, v]) => j.settings.slots[k] === v))
        await new Promise(r => setTimeout(r, 5));
      const shown = performance.now() - t0;
      await new Promise(r => setTimeout(r, 700));
      on = false;
      const fits = [...j.pieces].map(([id, p]) => [
        id,
        p.mesh.quaternion.toArray(),
        p.mesh.position.toArray(),
        p.fit ?? null,
        p.pearl?.fit ?? null,
        p.pendant?.quaternion.toArray(),
      ]);
      // Correction des mèches elle-même : la position affichée y ajoute un vent dont l'horloge varie d'un essai à l'autre.
      const hair = [...(j.hair?.jewelryContact?.states.values() ?? [])]
        .map(s =>
          [s.delta, s.normalDelta, s.attenuation, s.owners, s.force, s.rest, Int32Array.from(s.active)]
            .map(window.__hash)
            .join('/'),
        )
        .join(',');
      const S = { ...j.hair?.jewelryContactStats, solveMs: 0 };
      const T = window.__t,
        r = v => Math.round(v ?? 0);
      return {
        row: {
          vu: r(shown),
          set: r(T.set),
          fitPendents: r(T.fitPendents),
          rebuild: r(T.rebuild),
          fit: r((T.fit ?? 0) + (T.hangFit ?? 0)),
          meches: r(T.setJewelryContact),
          pireImage: r(Math.max(...frames)),
          solve: r(j.hair?.jewelryContactStats?.solveMs),
        },
        print: JSON.stringify([fits, S]) + '|' + hair,
      };
    },
    { slots, size },
  );
const cdp = process.env.PROFILE ? await context.newCDPSession(page) : null;
if (cdp) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
}
for (const hair of (process.env.HAIR ?? '').split(',')) {
  if (hair) {
    await page.evaluate(h => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, hairStyle: h });
    }, hair);
    await page.waitForTimeout(4000);
  }
  for (const style of [
    'drop',
    'atelier-pear',
    'atelier-crossover',
    'atelier-links',
    'atelier-twist',
    'atelier-pearl-chain',
    'grab3d-drop',
    'atelier-fan',
    'atelier-blossom',
  ])
    for (const both of [0, 1]) {
      await set({});
      const { row, print } = await set(both ? { leftLobe1: style, rightLobe1: style } : { leftLobe1: style });
      const key = [hair || 'défaut', style, both ? 2 : 1].join(' ');
      rows.push({ cas: key, ...row });
      prints[key] = print;
    }
}
if (cdp) {
  const { profile } = await cdp.send('Profiler.stop'),
    self = new Map(),
    dt = profile.timeDeltas,
    byId = new Map(profile.nodes.map(n => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame,
      k = f.functionName + ':' + f.lineNumber;
    self.set(k, (self.get(k) ?? 0) + dt[i] / 1000);
  });
  console.log(
    [...self]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, v]) => v.toFixed(0).padStart(7) + ' ' + k)
      .join('\n'),
  );
}
console.table(rows);
console.log('erreurs', errors);
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(prints));
await b.close();
