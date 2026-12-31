// OP-25 · teinte du guide du creux : la teinte doit ombrer la peau, pas l'éclaircir. Le même fondu est tracé avec chaque
// fard ; clarté L* et saturation de l'image avant et après, sur les seuls points que le fard change. Nombres seulement.
// FACES=zuri,ada,asha,makeup-neutral  SHADES=fard-chocolat,fard-espresso,fard-prune
import { openStudio } from './op15-studio.mjs';

const faces = (process.env.FACES ?? 'zuri,ada').split(','),
  shades = (process.env.SHADES ?? 'fard-chocolat,fard-espresso,fard-prune').split(',');
let failed = 0;
const n = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}`;
for (const face of faces) {
  const { page, errors, close } = await openStudio({ product: shades[0], face });
  try {
    const rows = await page.evaluate(
      async ([shades, root]) => {
        const guide = await import('/src/crease-guide.ts'),
          { CreaseOverlay } = await import('/src/crease-overlay.ts'),
          { faceCarnation } = await import('/src/carnation-advice.ts'),
          domain = await import(`/@fs${root}/packages/domain/src/index.ts`),
          { lab, calm, clear, pose, wait, wanted } = window.__op15,
          canvas = lab.renderer.domElement,
          flat = document.createElement('canvas'),
          overlay = new CreaseOverlay(lab),
          grab = () =>
            new Promise(done =>
              requestAnimationFrame(now => {
                flat.width = canvas.width;
                flat.height = canvas.height;
                const context = flat.getContext('2d', { willReadFrequently: true });
                lab.renderRequested = true;
                lab.frame(now);
                context.drawImage(canvas, 0, 0);
                done(context.getImageData(0, 0, flat.width, flat.height).data);
              }),
            ),
          still = async () => {
            let last = await grab();
            for (let i = 0; i < 20; i++) {
              const next = await grab();
              if (next.every((v, k) => v === last[k])) return next;
              last = next;
            }
            throw new Error('Image jamais posée.');
          },
          line = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
          f = t => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116),
          lab76 = (r, g, b) => {
            const [R, G, B] = [r, g, b].map(v => line(v / 255)),
              x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047),
              y = f(0.2126 * R + 0.7152 * G + 0.0722 * B),
              z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
            return [116 * y - 16, Math.hypot(500 * (x - y), 200 * (y - z))];
          },
          read = (before, after) => {
            const sums = [0, 0, 0, 0];
            let count = 0,
              darker = 0;
            for (let i = 0; i < before.length; i += 4) {
              if (Math.max(...[0, 1, 2].map(k => Math.abs(before[i + k] - after[i + k]))) < 2) continue;
              const a = lab76(before[i], before[i + 1], before[i + 2]),
                b = lab76(after[i], after[i + 1], after[i + 2]);
              [a[0], b[0], a[1], b[1]].forEach((v, k) => (sums[k] += v));
              if (b[0] < a[0]) darker++;
              count++;
            }
            return {
              count,
              darker: darker / count,
              skin: sums[0] / count,
              light: (sums[1] - sums[0]) / count,
              chroma: [sums[2] / count, sums[3] / count],
            };
          };
        if (!overlay.refresh()) throw new Error('Repli introuvable.');
        lab.setOptions({ ...lab.options, eyeContact: false, hairMotion: false });
        const products = shades.map(id => domain.skinApplicationProduct(domain.catalogEntry(id).product));
        await clear();
        await lab.setKit(products);
        await calm();
        const bare = {};
        for (const eyes of ['open', 'closed']) {
          await pose(eyes);
          bare[eyes] = await still();
        }
        const rows = [];
        for (const product of products) {
          await clear();
          Object.assign(wanted, { productId: product.id });
          await pose('open');
          const { shape } = guide.CREASE_PRESETS.classic,
            press = await lab.traceGuide(overlay.strokes(shape), guide.creaseSettings(shape));
          if (typeof press === 'string') throw new Error(press);
          await calm();
          await wait(200);
          const row = { id: product.id };
          for (const eyes of ['open', 'closed']) {
            await pose(eyes);
            row[eyes] = read(bare[eyes], await still());
          }
          rows.push(row);
        }
        const carnation = faceCarnation(lab.surface.metahumanFace);
        return {
          rows,
          offered: guide.creaseShades(carnation),
        };
      },
      [shades, process.cwd()],
    );
    for (const { id, open, closed } of rows.rows) {
      const source = id.replace(/-free$/, ''),
        offered = rows.offered[0] === source,
        text = `${face} · ${source}${offered ? ', proposé en tête' : ''} : yeux ouverts ΔL* ${n(open.light)} (peau ${open.skin.toFixed(0)}), ${Math.round(open.darker * 100)} % plus foncé · fermés ${n(closed.light)}, ${Math.round(closed.darker * 100)} % · saturation ${open.chroma.map(v => v.toFixed(0)).join(' → ')}`;
      // La teinte proposée en tête doit ombrer ; la prune, elle, colore.
      if (offered && !(open.light < -0.5 && closed.light < -0.5)) failed++;
      console.log(offered ? (open.light < -0.5 && closed.light < -0.5 ? '✓' : '✗') : ' ', text);
    }
    if (errors.length) {
      failed++;
      console.log('✗', face, errors.slice(0, 3).join(' | '));
    }
  } finally {
    await close();
  }
}
console.log(failed ? `${failed} échec(s)` : 'teintes du creux : OK');
process.exitCode = failed ? 1 : 0;
