// Géométries de bijoux livrées en entiers (jewelry-pack-v1), sans perte : node scripts/jewelry/pack-geometry.mjs
// Les fichiers de apps/web-studio/src/data restent la source ; relancer après toute modification de l'un d'eux.
// tests/jewelry-import.test.ts exige l'égalité au bit près entre les deux.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const from = new URL('../../apps/web-studio/src/data/', import.meta.url),
  to = new URL('packed/', from);
const delta = (values, step) => values.map((v, i) => v - (i >= step ? values[i - step] : 0));
/** Décimales de la source, en entiers ; les zéros négatifs sont notés à part. */
function integers(values, scale) {
  const minus = [];
  const out = values.map((v, i) => {
    if (Object.is(v, -0)) minus.push(i);
    const n = Math.round(v * scale);
    if (n / scale !== v) throw new Error(`Valeur non représentable : ${v}`);
    return n;
  });
  return [out, delta(minus, 1)];
}
function part({ position, normal, uv, index, ...rest }) {
  const [p, minusPosition] = integers(position, 1e9),
    [n, minusNormal] = integers(normal, 1e6),
    [t, minusUV] = integers(uv, 1e6),
    xy = [],
    z = [];
  // Une normale est unitaire : z se déduit de x et y, seul l'écart d'arrondi et le signe sont écrits.
  for (let i = 0; i < n.length; i += 3) {
    const guess = Math.round(Math.sqrt(Math.max(0, 1e12 - n[i] ** 2 - n[i + 1] ** 2)));
    xy.push(n[i], n[i + 1]);
    z.push(n[i + 2] < 0 ? -(-n[i + 2] - guess) * 2 - 1 : (n[i + 2] - guess) * 2);
  }
  return {
    position: delta(p, 3),
    normal: [...delta(xy, 2), ...z],
    uv: delta(t, 2),
    index: delta(index, 3),
    minus: [minusPosition, minusNormal, minusUV],
    ...rest,
  };
}
mkdirSync(to, { recursive: true });
for (const name of readdirSync(from).filter(file => /^(atelier|grab3d)-.*\.json$/.test(file))) {
  const source = JSON.parse(readFileSync(new URL(name, from), 'utf8'));
  writeFileSync(
    new URL(name, to),
    JSON.stringify({ ...source, attachment: part(source.attachment), pendant: part(source.pendant) }) + '\n',
  );
  console.log(name);
}
