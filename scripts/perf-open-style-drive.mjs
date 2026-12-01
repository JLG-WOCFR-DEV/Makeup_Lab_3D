// Ouverture d'un exemple de style : jalons, tâches longues, et profil CPU facultatif (PROFILE=1, bundle PERF_MINIFY=0).
// Profil vierge, aucun accès à l'étude. Usage : EXAMPLE=soft-glam ROUNDS=2 node scripts/perf-open-style-drive.mjs nom=url …
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { writeFile, mkdir } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const example = process.env.EXAMPLE ?? 'soft-glam',
  out = process.env.OUT ?? 'output/perf-open';
await mkdir(out, { recursive: true });
const variants = process.argv.slice(2).map(t => {
  const i = t.indexOf('=');
  return { name: t.slice(0, i), url: t.slice(i + 1) };
});
for (let round = 1; round <= +(process.env.ROUNDS ?? 1); round++)
  for (const variant of round % 2 ? variants : [...variants].reverse()) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
      args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
    });
    try {
      const page = await (
        await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })
      ).newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
      const bytes = [];
      page.on('response', async r => {
        try {
          bytes.push([+(r.headers()['content-length'] ?? 0), new URL(r.url()).pathname]);
        } catch {}
      });
      await page.addInitScript(() => {
        window.__long = [];
        new PerformanceObserver(l => {
          for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]);
        }).observe({ type: 'longtask', buffered: true });
        window.__frames = [];
        const raf = t => {
          window.__frames.push(t);
          requestAnimationFrame(raf);
        };
        requestAnimationFrame(raf);
        window.__marks = {};
        window.__shaders = 0;
        window.__reads = { count: 0, bytes: 0 };
        const mark = k => {
          window.__marks[k] ??= Math.round(performance.now());
        };
        const poll = setInterval(() => {
          const s = window.__makeupLab?.snapshot;
          if (!s) return;
          mark('studio');
          if (s.preparingShaders) mark('shadersDebut');
          if (s.ready) mark('pret');
          if (s.ready && s.busy) mark('rejeuDebut');
          if (window.__marks.pret && window.__makeupLab.exportLook().strokes.length > 10) {
            mark('rejeuFin');
            if (s.preparingShaders) mark('shaders2');
            if (s.interactive && !s.preparingShaders) {
              mark('interactif');
              clearInterval(poll);
            }
          }
        }, 20);
        const G = globalThis.GPUDevice?.prototype;
        if (G) {
          const o = G.createShaderModule;
          G.createShaderModule = function (d) {
            window.__shaders++;
            return o.call(this, d);
          };
        }
        const B = globalThis.GPUBuffer?.prototype;
        if (B) {
          const m = B.mapAsync;
          B.mapAsync = function (...a) {
            window.__reads.count++;
            window.__reads.bytes += a[2] ?? this.size;
            return m.apply(this, a);
          };
        }
        performance.setResourceTimingBufferSize(2000);
      });
      const cdp = await page.context().newCDPSession(page);
      if (process.env.MBPS) {
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 20,
          downloadThroughput: +process.env.MBPS * 125000,
          uploadThroughput: 1250000,
        });
      }
      let wire = 0;
      if (process.env.WIRE) {
        await cdp.send('Network.enable');
        cdp.on('Network.responseReceived', e => {
          if (e.response.url.startsWith('http')) cdp.net?.add(e.requestId) ?? (cdp.net = new Set([e.requestId]));
        });
        cdp.on('Network.loadingFinished', e => {
          if (cdp.net?.has(e.requestId)) wire += e.encodedDataLength;
        });
      }
      if (process.env.PROFILE) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
        await cdp.send('Profiler.start');
      }
      await page.goto(variant.url + `?example=${example}&step=makeup`);
      await page.waitForFunction(() => window.__marks.interactif, null, { timeout: 240000 });
      let profile;
      if (process.env.PROFILE) ({ profile } = await cdp.send('Profiler.stop'));
      await page.waitForTimeout(1500);
      const r = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          look = lab.exportLook(),
          c = await lab.gpu.checkpoint(look);
        const h = async a =>
          Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(a.buffer, a.byteOffset, a.byteLength))),
          )
            .slice(0, 6)
            .map(v => v.toString(16).padStart(2, '0'))
            .join('');
        return {
          frames: window.__frames,
          marks: window.__marks,
          long: window.__long,
          shaders: window.__shaders,
          reads: window.__reads,
          replay: lab.lastReplay,
          error: lab.snapshot.error,
          cells: c.scalar.length,
          hash: [await h(c.scalar), await h(c.material), c.brush ? await h(c.brush.values) : ''],
          res: performance
            .getEntriesByType('resource')
            .map(e => [
              Math.round(e.startTime),
              Math.round(e.responseEnd),
              Math.round(e.decodedBodySize / 1024),
              e.name.replace(/^.*?\/\/[^/]+/, '').slice(-60),
            ])
            .sort((a, b) => b[2] - a[2])
            .slice(0, 14),
        };
      });
      const m = r.marks,
        end = m.interactif,
        long = r.long.filter(l => l[0] < end);
      const gaps = r.frames
        .filter(t => t > m.rejeuDebut + 300 && t < m.rejeuFin)
        .map((t, i, a) => (i ? t - a[i - 1] : 0))
        .slice(1)
        .sort((a, b) => a - b);
      const frames = {
        n: gaps.length,
        p95: gaps[Math.floor(gaps.length * 0.95)]?.toFixed(0),
        max: gaps.at(-1)?.toFixed(0),
      };
      console.log(
        JSON.stringify({
          v: variant.name,
          round,
          load: loadavg()[0].toFixed(1),
          marks: m,
          longTotal: long.reduce((s, l) => s + l[1], 0),
          longMax: Math.max(...long.map(l => l[1])),
          shaders: r.shaders,
          reads: r.reads,
          frames,
          replay: r.replay,
          hash: r.hash,
          cells: r.cells,
          errors,
          error: r.error,
          wireMiB: +(wire / 2 ** 20).toFixed(1),
        }),
      );
      if (round === 1 && process.env.DETAIL) {
        console.log('longues', JSON.stringify(long));
        console.log('ressources', r.res.map(x => x.join(' ')).join('\n'));
      }
      if (profile) {
        await writeFile(`${out}/${variant.name}.cpuprofile`, JSON.stringify(profile));
        const nodes = new Map(profile.nodes.map(n => [n.id, n])),
          parent = new Map();
        for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
        const base = profile.startTime;
        const name = n => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`;
        const self = new Map(),
          total = new Map();
        profile.samples.forEach((id, i) => {
          const dt = (profile.timeDeltas[i] ?? 0) / 1000;
          const n = nodes.get(id);
          self.set(name(n), (self.get(name(n)) ?? 0) + dt);
          const seen = new Set();
          for (let k = id; k; k = parent.get(k)) {
            const s = name(nodes.get(k));
            if (!seen.has(s)) {
              seen.add(s);
              total.set(s, (total.get(s) ?? 0) + dt);
            }
          }
        });
        const top = (map, n) =>
          [...map]
            .sort((a, b) => b[1] - a[1])
            .slice(0, n)
            .map(([k, v]) => `${v.toFixed(0)} ${k}`)
            .join('\n');
        console.log('--- SELF\n' + top(self, 30) + '\n--- TOTAL\n' + top(total, 75));
      }
    } catch (e) {
      console.log('échec', variant.name, String(e).slice(0, 500));
    } finally {
      await browser.close();
    }
  }
