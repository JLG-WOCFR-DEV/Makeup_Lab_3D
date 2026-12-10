// Carte d'ambiance du style « Éclats de verre » (864 × 648, WebP), sans visage : dégradé argent → rose → ambre de
// fx-mood-v1, bokeh, reflet irisé, paillettes, arc de strass cristal et constellation dorée. Dessinée dans un Chrome
// sans écran (Canvas 2D, graine fixe), écrite dans apps/web-studio/src/assets/styles/eclats-de-verre.webp.
// Lancer via Portly : portly temp 'node scripts/generate-eclats-card.mjs' --path <dépôt>.
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const chrome =
  process.env.CHROME_PATH ??
  `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const target = 'apps/web-studio/src/assets/styles/eclats-de-verre.webp';

const browser = await chromium.launch({ headless: true, executablePath: chrome });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(() => {
    const W = 864,
      H = 648;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    let seed = 505;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    // Teintes des trois arrêts de fx-mood-v1 (fond, bokeh, éclats).
    const moods = [
      { stop: '#2b303a', bokeh: ['#e3e9f4', '#b8c2d6', '#ffffff'], glint: [237, 255, 255] },
      { stop: '#3c2031', bokeh: ['#ffc4d8', '#ff9fc0', '#ffe4ee'], glint: [255, 219, 255] },
      { stop: '#3d2914', bokeh: ['#ffd69c', '#ffb768', '#fff1d2'], glint: [255, 245, 140] },
    ];
    const moodAt = x => moods[Math.max(0, Math.min(2, Math.floor((x / W) * 3)))];
    const background = ctx.createLinearGradient(0, 0, W, 0);
    moods.forEach((mood, index) => background.addColorStop(index / 2, mood.stop));
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,0.25)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    // Bokeh flou.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = 12 + rand() * 54;
      const color = moodAt(x).bokeh[Math.floor(rand() * 3)];
      const disc = ctx.createRadialGradient(x, y, 0, x, y, r);
      disc.addColorStop(0, `${color}40`);
      disc.addColorStop(0.75, `${color}26`);
      disc.addColorStop(1, `${color}00`);
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Reflet irisé mouillé : bande courbe violet → bleu → rose.
    ctx.filter = 'blur(10px)';
    const sheen = ctx.createLinearGradient(80, 470, 800, 300);
    sheen.addColorStop(0, 'rgba(150,110,255,0.55)');
    sheen.addColorStop(0.5, 'rgba(110,170,255,0.55)');
    sheen.addColorStop(1, 'rgba(255,150,210,0.5)');
    ctx.strokeStyle = sheen;
    ctx.lineWidth = 46;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(90, 500);
    ctx.bezierCurveTo(300, 380, 560, 420, 790, 300);
    ctx.stroke();
    ctx.filter = 'none';
    // Paillettes : fines poussières et quelques éclats en croix.
    for (let i = 0; i < 2600; i++) {
      const t = rand();
      const x = 60 + t * 760 + (rand() - 0.5) * 140,
        y = 500 - 190 * t + Math.sin(t * 5) * 40 + (rand() - 0.5) * 150;
      const [r, g, b] = moodAt(x).glint;
      const level = rand() ** 3;
      ctx.fillStyle = `rgba(${r},${g},${b},${0.15 + 0.85 * level})`;
      const size = 0.8 + rand() * 1.6;
      ctx.fillRect(x, y, size, size);
      if (level > 0.93) {
        ctx.strokeStyle = `rgba(${r},${g},${b},0.8)`;
        ctx.lineWidth = 1;
        const arm = 5 + rand() * 9;
        ctx.beginPath();
        ctx.moveTo(x - arm, y);
        ctx.lineTo(x + arm, y);
        ctx.moveTo(x, y - arm);
        ctx.lineTo(x, y + arm);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    // Arc de strass cristal taillés.
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = 180 + t * 500,
        y = 205 + Math.cos((t - 0.5) * Math.PI) * -70;
      const s = i % 3 === 1 ? 19 : 13;
      const gem = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
      gem.addColorStop(0, '#ffffff');
      gem.addColorStop(0.45, '#c9d6ff');
      gem.addColorStop(0.55, '#f3d6ff');
      gem.addColorStop(1, '#8fa2c8');
      ctx.fillStyle = gem;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        ctx.moveTo(x + Math.cos(a) * s * 0.45, y + Math.sin(a) * s * 0.45);
        ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      }
      ctx.stroke();
    }
    // Constellation dorée (points de brush-stencil-v1).
    const dots = [
      [-0.55, 0.35, 0.13],
      [-0.12, 0.62, 0.09],
      [0.3, 0.42, 0.12],
      [0.62, 0.05, 0.1],
      [0.18, -0.12, 0.08],
      [-0.32, -0.3, 0.11],
      [0.32, -0.58, 0.09],
      [-0.7, -0.18, 0.07],
    ];
    for (const [dx, dy, dr] of dots) {
      const x = 735 + dx * 80,
        y = 120 - dy * 80,
        r = dr * 80;
      const dot = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      dot.addColorStop(0, '#fff3c4');
      dot.addColorStop(0.6, '#e0b24a');
      dot.addColorStop(1, '#a8741c');
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const pixels = ctx.getImageData(0, 0, W, H).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4)
      sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    return { url: canvas.toDataURL('image/webp', 0.84), meanLuminance: sum / (W * H) };
  });
  const bytes = Buffer.from(result.url.split(',')[1], 'base64');
  if (!result.url.startsWith('data:image/webp')) throw new Error('WebP non pris en charge');
  await writeFile(target, bytes);
  console.log(JSON.stringify({ target, bytes: bytes.length, meanLuminance: Number(result.meanLuminance.toFixed(1)) }));
} finally {
  await browser.close();
}
