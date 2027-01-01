import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { ROUNDED, STRAND_CURVE, roundStrands, shownPoints } from '../apps/web-studio/src/hair-strand-curve';
import { parseEpicStrands, type StrandSet } from '../apps/web-studio/src/hair-strands';
import { sameBits } from './same-bits';

const build = (strands: number[][][], width = 1e-4): StrandSet => {
  const starts = [0];
  for (const strand of strands) starts.push(starts.at(-1)! + strand.length);
  return {
    count: strands.length,
    starts: Uint32Array.from(starts),
    points: Float32Array.from(strands.flat(2)),
    width,
    widths: Uint8Array.from(strands, (_, s) => 200 + (s % 50)),
  };
};
/** Mèche à `far` mètres de l'axe du cou, ondulée de `sway` mètres, un point tous les 8 mm. */
const wave = (far: number, sway: number, around = 0) =>
  Array.from({ length: 20 }, (_, i) => [
    HEAD_CENTRE.x + Math.sin(around) * far + sway * Math.sin(i * 0.9),
    HEAD_CENTRE.y - 0.02 - i * 0.008,
    HEAD_CENTRE.z + Math.cos(around) * far,
  ]);
const at = (set: StrandSet, i: number) => [...set.points.subarray(i * 3, i * 3 + 3)];
/** Virages d'une mèche, en degrés. */
function turns(set: StrandSet, s: number) {
  const out: number[] = [];
  for (let i = set.starts[s]! + 1; i < set.starts[s + 1]! - 1; i++) {
    const [a, b, c] = [at(set, i - 1), at(set, i), at(set, i + 1)],
      u = b.map((v, k) => v - a[k]!),
      v = c.map((w, k) => w - b[k]!),
      dot = u.reduce((sum, w, k) => sum + w * v[k]!, 0);
    out.push((Math.acos(Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v)))) * 180) / Math.PI);
  }
  return out;
}
/** Chaque point de `set` se retrouve, dans l'ordre et au bit près, dans la même mèche de `round`. */
function keepsPoints(set: StrandSet, round: StrandSet) {
  for (let s = 0; s < set.count; s++) {
    let j = round.starts[s]!;
    for (let i = set.starts[s]!; i < set.starts[s + 1]!; i++, j++) {
      const same = () =>
        set.points[i * 3] === round.points[j * 3] &&
        set.points[i * 3 + 1] === round.points[j * 3 + 1] &&
        set.points[i * 3 + 2] === round.points[j * 3 + 2];
      if (i === set.starts[s] && !same()) return false;
      while (j < round.starts[s + 1]! && !same()) j++;
      if (j >= round.starts[s + 1]!) return false;
    }
    if (j !== round.starts[s + 1]!) return false;
  }
  return true;
}

describe('strand-curve-v1', () => {
  it('garde ses constantes : en changer une demande un nouveau modèle', () => {
    expect(STRAND_CURVE).toEqual({
      model: 'strand-curve-v1',
      turn: (12 * Math.PI) / 180,
      most: 4,
      short: 0.004,
      hidden: 1,
      around: Math.PI / 30,
      rise: 0.01,
      thick: 0.003,
    });
    expect([...ROUNDED]).toEqual(['atelier-hollywood', 'atelier-ponytail']);
  });
  it('adoucit les angles sans déplacer un seul point', () => {
    const set = build([wave(0.1, 0.006)]),
      round = roundStrands(set),
      before = Math.max(...turns(set, 0)),
      after = Math.max(...turns(round, 0));
    expect(before).toBeGreaterThan(30);
    // Le virage visé est une moyenne sur le segment : le sommet d'une ondulation peut le dépasser de moitié.
    expect(after).toBeLessThan(18);
    expect(keepsPoints(set, round)).toBe(true);
    expect(round.widths).toBe(set.widths);
    expect(round.width).toBe(set.width);
  });
  it('laisse intactes les mèches droites et celles de deux points', () => {
    const set = build([wave(0.1, 0), wave(0.1, 0, 1).slice(0, 2)]),
      round = roundStrands(set);
    expect([...round.starts]).toEqual([...set.starts]);
    expect(sameBits(round.points, set.points)).toBe(true);
  });
  it("n'ajoute rien aux mèches cachées sous les autres", () => {
    // Trois cents mèches larges à l'extérieur, une seule en dessous, au même endroit.
    const over = Array.from({ length: 300 }, (_, i) => wave(0.13, 0.006, (i % 30) * 0.01 - 0.15)),
      set = build([wave(0.09, 0.006), ...over], 5e-4),
      shown = shownPoints(set),
      round = roundStrands(set);
    expect([...shown.subarray(2, 18)].some(Boolean)).toBe(false);
    expect(round.starts[1]).toBe(set.starts[1]);
    expect(round.starts.at(-1)!).toBeGreaterThan(set.starts.at(-1)!);
    expect(roundStrands(build([wave(0.09, 0.006)], 5e-4)).starts[1]).toBeGreaterThan(20);
  });
  it.each([...ROUNDED])('arrondit %s : points gardés, même résultat à chaque fois, poids tenu', style => {
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/strands/',
      file = directory + JSON.parse(readFileSync(`${directory}atelier.json`, 'utf8')).styles[style].file,
      set = parseEpicStrands(new Uint8Array(readFileSync(file)).buffer),
      round = roundStrands(set),
      again = roundStrands(set);
    expect(keepsPoints(set, round)).toBe(true);
    expect(sameBits(round.points, again.points)).toBe(true);
    expect(round.points.every(Number.isFinite)).toBe(true);
    const grown = round.points.length / set.points.length;
    expect(grown).toBeGreaterThan(1.05);
    expect(grown).toBeLessThan(1.2);
  });
});
