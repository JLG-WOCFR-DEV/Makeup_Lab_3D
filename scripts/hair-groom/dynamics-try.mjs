// Essai de hair-dynamics-v1 hors navigateur : coupes installées sur MakeupNeutral, mouvements types, mèches sous la peau.
// node scripts/hair-groom/dynamics-try.mjs <coupe> [<coupe>…]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { mesh } from './head.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url)),
  source = `${root}apps/web-studio/src/`,
  strands = `${root}apps/web-studio/public/assets/avatars/makeup-neutral/hair/strands/`,
  load = async name => (await runnerImport(source + name)).module;
const { buildHairRig, HairDynamics, HAIR_DYNAMICS } = await load('hair-dynamics.ts'),
  { measureSkin, SkinField, shirtThickness } = await load('hair-salon-skin.ts'),
  { parseEpicStrands } = await load('hair-strands.ts'),
  P = HAIR_DYNAMICS.nodes,
  mm = value => +(value * 1000).toFixed(1);
let at = performance.now();
const skin = Float32Array.from(mesh.positions),
  index = Uint32Array.from(mesh.index),
  grid = measureSkin(skin, index, shirtThickness, HAIR_DYNAMICS.cell, HAIR_DYNAMICS.margin),
  field = new SkinField(grid);
console.log('peau', Math.round(performance.now() - at), 'ms', grid.size.join('×'));
/** Déplacement de chaque point, comme dans le shader : deux guides interpolés entre leurs nœuds. */
function shifted(points, rig, shift) {
  const out = Float32Array.from(points);
  for (let i = 0; i < points.length / 3; i++) {
    const packed = rig.bind[i * 4],
      weight = rig.bind[i * 4 + 1] / 65535,
      move = rig.bind[i * 4 + 2] / 65535,
      along = (rig.bind[i * 4 + 3] / 65535) * (P - 1),
      node = Math.min(P - 2, Math.floor(along)),
      t = along - node;
    for (const [guide, w] of [
      [packed & 255, weight],
      [packed >> 8, 1 - weight],
    ])
      for (let c = 0; c < 3; c++) {
        const o = (guide * P + node) * 3 + c;
        out[i * 3 + c] += move * w * (shift[o] * (1 - t) + shift[o + 3] * t);
      }
  }
  return out;
}
/** Points passés sous la peau, ou plus bas qu'au repos quand ils y étaient déjà. */
function sunk(points, rest) {
  let under = 0,
    deep = 0,
    worst = 0;
  for (let i = 0; i < points.length; i += 3) {
    const now = field.distance(points[i], points[i + 1], points[i + 2]);
    if (now > 0) continue;
    const loss = Math.min(0, rest[i / 3]) - now;
    if (loss > 0.0005) under++;
    if (loss > 0.002) deep++;
    worst = Math.max(worst, loss);
  }
  return `>0,5 mm ${((under * 300) / points.length).toFixed(2)} %, >2 mm ${((deep * 300) / points.length).toFixed(2)} %, au pire ${mm(worst)} mm`;
}
const down = [0, -1, 0],
  pivot = [0, 1.54, 0.005],
  turn = (angle, seconds) => t =>
    t < seconds ? (angle / seconds) * (Math.PI / 2) * Math.sin((Math.PI * t) / seconds) : 0;
const scenes = {
  repos: [1, () => ({ spin: [0, 0, 0], down })],
  brise: [6, () => ({ spin: [0, 0, 0], down, breeze: 1 })],
  tourne: [2.5, t => ({ spin: [0, turn(0.7, 0.35)(t), 0], down })],
  hoche: [2.5, t => ({ spin: [turn(0.4, 0.3)(t), 0, 0], down: [0, -Math.cos(0.4), Math.sin(0.4)] })],
  penche: [3, () => ({ spin: [0, 0, 0], down: [Math.sin(0.35), -Math.cos(0.35), 0] })],
  sphere: [1.5, () => ({ spin: [0, 0, 0], down }), [0.075, 1.56, 0.05, 0.03]],
};
for (const style of process.argv.slice(2)) {
  const manifest = JSON.parse(
      readFileSync(`${strands}${style.startsWith('atelier-') ? 'atelier' : 'manifest'}.json`, 'utf8'),
    ),
    file = readFileSync(strands + manifest.styles[style].file),
    set = parseEpicStrands(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)),
    count = set.starts.length - 1;
  at = performance.now();
  const rig = buildHairRig({ points: set.points, starts: set.starts, count, skin, index, cloth: true }, grid),
    built = Math.round(performance.now() - at),
    moving = rig.free.filter(value => value > 0).length;
  console.log(
    `\n${style} : ${count} mèches, ${rig.guides} guides, ${built} ms, nœuds libres ${moving}/${rig.free.length}, en appui ${rig.skinVertex.filter(v => v >= 0).length}`,
  );
  const rest = Float32Array.from({ length: set.points.length / 3 }, (_, i) =>
    field.distance(...set.points.subarray(i * 3, i * 3 + 3)),
  );
  for (const [name, [seconds, drive, ball]] of Object.entries(scenes)) {
    const sim = new HairDynamics(rig);
    sim.ball = ball ?? null;
    let peak = 0,
      cost = 0,
      contacts = 0,
      frame = sim.shift;
    const frames = Math.round(seconds * 60);
    for (let f = 0; f < frames; f++) {
      sim.step(1 / 60, { pivot, breeze: 0, ...drive(f / 60) });
      cost += sim.stats.stepMs;
      contacts = Math.max(contacts, sim.stats.contacts);
      if (sim.stats.maximum >= peak) {
        peak = sim.stats.maximum;
        frame = Float32Array.from(sim.shift);
      }
    }
    // Agitation de la dernière seconde : le mouvement s'éteint-il ?
    console.log(
      `  ${name.padEnd(7)} max ${mm(peak)} mm, fin ${mm(sim.stats.maximum)} mm, contacts ${contacts}, ${(cost / frames).toFixed(2)} ms/image | pic : ${sunk(shifted(set.points, rig, frame), rest)}`,
    );
  }
}
process.exit(0);
