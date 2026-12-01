// Netteté des bords de maquillage (`makeup-edges-v1`, lot 5.2) : mesure sur les captures du pilote de styles, sans
// dépendance. ΔE76 entre la peau nue et le visage maquillé au même cadrage, puis largeur des transitions du maquillage.
// Un fondu doux étale le passage de 25 % à 75 % de l'amplitude sur plusieurs pixels ; un bord dur le fait en un ou deux.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** PNG 8 bits RGB ou RGBA, non entrelacé (captures de Chrome). */
export function readPNG(file) {
  const buffer = readFileSync(file);
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error(`${file} : pas un PNG.`);
  let offset = 8,
    width = 0,
    height = 0,
    type = 0;
  const chunks = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset),
      name = buffer.toString('ascii', offset + 4, offset + 8),
      data = buffer.subarray(offset + 8, offset + 8 + length);
    if (name === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      type = data[9];
      if (data[8] !== 8 || data[12] !== 0 || (type !== 2 && type !== 6))
        throw new Error(`${file} : format PNG non pris en charge.`);
    }
    if (name === 'IDAT') chunks.push(data);
    if (name === 'IEND') break;
    offset += 12 + length;
  }
  const channels = type === 6 ? 4 : 3,
    stride = width * channels,
    raw = inflateSync(Buffer.concat(chunks)),
    out = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)],
      line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)),
      row = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0,
        b = previous[i],
        c = i >= channels ? previous[i - channels] : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      const predictor =
        filter === 0
          ? 0
          : filter === 1
            ? a
            : filter === 2
              ? b
              : filter === 3
                ? (a + b) >> 1
                : pa <= pb && pa <= pc
                  ? a
                  : pb <= pc
                    ? b
                    : c;
      row[i] = (line[i] + predictor) & 255;
    }
    for (let x = 0; x < width; x++) {
      out.set(row.subarray(x * channels, x * channels + 3), (y * width + x) * 4);
      out[(y * width + x) * 4 + 3] = 255;
    }
    previous = row;
  }
  return { width, height, data: out };
}

const lin = c => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const f = t => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
function lab(image) {
  const { width, height, data } = image,
    out = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const r = lin(data[i * 4]),
      g = lin(data[i * 4 + 1]),
      b = lin(data[i * 4 + 2]);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
      y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    out[i * 3] = 116 * y - 16;
    out[i * 3 + 1] = 500 * (x - y);
    out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}
/** Moyenne 3 × 3, pour que le grain des pores et des fibres ne compte pas comme un bord. */
function blur(values, width, height, channels) {
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < channels; c++) {
        let sum = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            sum += values[(yy * width + xx) * channels + c];
            n++;
          }
        out[(y * width + x) * channels + c] = sum / n;
      }
  return out;
}
const percentile = (values, q) => {
  if (!values.length) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

/**
 * Compare deux captures du même cadrage. `amplitude` : 99e centile de ΔE (intensité du maquillage) ; `band` : pixels
 * entre 25 % et 75 % de cette amplitude (transitions) ; `widthPx` : largeur médiane d'un passage de 50 % de l'amplitude ;
 * `hard` : part de la bande dont la largeur locale est inférieure à `hardPx` pixels.
 */
export function edgeSharpness(beforeFile, afterFile, { hardPx = 2 } = {}) {
  const before = readPNG(beforeFile),
    after = readPNG(afterFile);
  if (before.width !== after.width || before.height !== after.height) throw new Error('Cadrages différents.');
  const { width, height } = after,
    a = blur(lab(before), width, height, 3),
    b = blur(lab(after), width, height, 3);
  const delta = new Float32Array(width * height);
  for (let i = 0; i < delta.length; i++)
    delta[i] = Math.hypot(b[i * 3] - a[i * 3], b[i * 3 + 1] - a[i * 3 + 1], b[i * 3 + 2] - a[i * 3 + 2]);
  const amplitude = percentile(delta, 0.99);
  if (amplitude < 3) return { amplitude: +amplitude.toFixed(1), band: 0, widthPx: null, hard: 0 };
  const widths = [];
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x,
        value = delta[i];
      if (value < 0.25 * amplitude || value > 0.75 * amplitude) continue;
      const gradient = Math.hypot((delta[i + 1] - delta[i - 1]) / 2, (delta[i + width] - delta[i - width]) / 2);
      widths.push(gradient > 1e-6 ? (0.5 * amplitude) / gradient : 1e3);
    }
  const hard = widths.filter(w => w < hardPx).length / Math.max(1, widths.length);
  return {
    amplitude: +amplitude.toFixed(1),
    band: widths.length,
    widthPx: +percentile(widths, 0.5).toFixed(1),
    hard: +hard.toFixed(3),
  };
}
