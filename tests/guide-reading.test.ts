import { describe, expect, it } from 'vitest';
import { gripSpot, unfoldRail } from '../apps/web-studio/src/guide-overlay';
import { bareStudio } from './bare-studio';

describe('skinAt, lecture des points de guide', () => {
  const studio = () =>
    bareStudio({
      snapshot: { ready: true, error: null },
      hit: () => ({}),
      surface: { paintUV: () => ({ u: 0.3, v: 0.6 }) },
    });
  it('lit la peau pendant l’enregistrement du brouillon, une opération ou un tracé', () => {
    const lab = studio(),
      { gate } = lab.intake;
    gate.draft = true;
    gate.operations = 1;
    expect(lab.canMutate()).toBe(false);
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
    gate.draft = false;
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
    gate.operations = 0;
    gate.guide = true;
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
  });
  it('ne lit rien sans visage affiché, ni après une erreur', () => {
    const lab = studio();
    lab.snapshot.ready = false;
    expect(lab.skinAt(10, 10)).toBeNull();
    lab.snapshot = { ready: true, error: 'perdu' };
    expect(lab.skinAt(10, 10)).toBeNull();
  });
});

const at = (x: number, front: boolean, y = 0) => ({ x, y, front });
describe('gripSpot, point de réglage sur un pli', () => {
  const folded = at(5, false),
    line = (hidden: number) => Array.from({ length: 30 }, (_, x) => at(x, x >= hidden));
  it('montre un point au fond d’un pli tant que l’œil se voit, sans le déplacer', () => {
    expect(gripSpot(folded, line(14))).toEqual({ ...folded, front: true });
  });
  it('le cache quand l’œil se détourne, ou sans contour', () => {
    expect(gripSpot(folded, line(15))!.front).toBe(false);
    expect(gripSpot(folded, [])!.front).toBe(false);
    expect(gripSpot(folded, [null, null, at(1, true)])!.front).toBe(false);
  });
  it('laisse un point visible tel quel, et l’absence de peau aussi', () => {
    const seen = at(5, true);
    expect(gripSpot(seen, line(30))).toBe(seen);
    expect(gripSpot(null, line(0))).toBeNull();
  });
});

describe('unfoldRail, course d’un réglage dans un pli', () => {
  it('prolonge tout droit après le pli : la course avance toujours', () => {
    // Aoi, œil gauche : le bord monte, puis redescend dans le pli.
    const y = [191.7, 191.2, 190.2, 189.5, 190.8, 191.5, 192.2, 192.8],
      rail = y.map((value, i) => at(344 + i / 2, i < 3 || i === 7, value)),
      line = unfoldRail(rail);
    expect(line.slice(0, 3)).toEqual(rail.slice(0, 3));
    for (let i = 1; i < line.length; i++) expect(line[i]!.y).toBeLessThan(line[i - 1]!.y);
    expect(line.at(-1)!.y).toBeCloseTo(190.2 - 5 * 0.75, 6);
  });
  it('ne change rien sans pli, ni quand la direction manque', () => {
    const plain = [0, 1, 2, 3].map(x => at(x, true)),
      turned = [0, 1, 2, 3].map(x => at(x, x === 0));
    expect(unfoldRail(plain)).toEqual(plain);
    expect(unfoldRail(turned)).toEqual(turned);
  });
});
