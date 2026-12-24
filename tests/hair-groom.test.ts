import { sameBits } from './same-bits';
import { describe, expect, it } from 'vitest';
import { HAIR_STRANDS } from '../apps/web-studio/src/hair-strands';

type Drawn = { path: number[][]; width?: number; card?: boolean; fine?: boolean }[];
const flat = (strands: Drawn) => Float64Array.from(strands.flatMap(({ path }) => path.flat()));

/** Racines, peau, yeux, pointes : relevés en une passe, sans allocation par point (jusqu'à 700 000 points par coupe). */
async function survey(drawn: Drawn) {
  // @ts-expect-error script de préparation, sans types
  const { CENTRE, scalp } = await import('../scripts/hair-groom/head.mjs');
  const [cx, cy, cz] = CENTRE as number[],
    way = [0, 0, 0],
    crown: number[] = [];
  let rooted = 0,
    deepest = Infinity,
    eyes = Infinity,
    lowest = Infinity,
    finite = true;
  for (const { path } of drawn) {
    let size = 0;
    for (let i = 0; i < path.length; i++) {
      const point = path[i]!,
        x = point[0]! - cx!,
        y = point[1]! - cy!,
        z = point[2]! - cz!,
        r = Math.hypot(x, y, z);
      way[0] = x / r;
      way[1] = y / r;
      way[2] = z / r;
      const gap = r - scalp(way);
      finite &&= Number.isFinite(r);
      if (!i) rooted = Math.max(rooted, Math.abs(gap));
      else {
        // Sous le buste modélisé, `scalp` n'a pas de valeur finie.
        if (Number.isFinite(gap)) deepest = Math.min(deepest, gap);
        const last = path[i - 1]!;
        size += Math.hypot(point[0]! - last[0]!, point[1]! - last[1]!, point[2]! - last[2]!);
      }
      // Devant le milieu du visage : le point le plus bas de la frange.
      if (z > 0.07 && Math.abs(x) < 0.03) eyes = Math.min(eyes, point[1]!);
      lowest = Math.min(lowest, point[1]!);
    }
    if (path[0]![1]! > cy! + 0.08) crown.push(size);
  }
  return { rooted, deepest, eyes, lowest, finite, top: crown.sort((a, b) => a - b)[crown.length >> 1]! };
}

/** Nombre de mèches, guides pour les cartes, racines sur le crâne, rien sous la peau ni devant les yeux. */
async function wearable(drawn: Drawn) {
  expect(drawn.length).toBeGreaterThan(18_000);
  expect(drawn.length).toBeLessThanOrEqual(HAIR_STRANDS.full);
  // Assez de guides pour les cartes du pinceau et des bijoux.
  expect(drawn.filter(({ card }) => card).length).toBeGreaterThan(1_100);
  const seen = await survey(drawn);
  expect(seen.finite).toBe(true);
  expect(seen.rooted).toBeLessThan(0.0006);
  expect(seen.deepest).toBeGreaterThan(-0.0001);
  // Haut des globes oculaires de la tête neutre, en mètres : la frange ne couvre pas les yeux à maquiller.
  expect(seen.eyes).toBeGreaterThan(1.6231);
  return seen;
}

/** Coupes dessinées par `scripts/hair-groom/` : calculs lourds, joués après le reste (voir `vitest.config.ts`). */
describe('coupes dessinées', () => {
  it('dessine la même queue de cheval à chaque préparation, hors de la peau et attachée au crâne', async () => {
    // @ts-expect-error script de préparation, sans types
    const { build, PONYTAIL } = await import('../scripts/hair-groom/ponytail.mjs');
    const make = build as (options?: object) => { path: number[][]; width?: number; card?: boolean }[];
    // Le même tirage deux fois sur une version clairsemée ; la version complète une seule fois.
    const sparse = { ...PONYTAIL, main: 900, fill: 400, baby: 90 },
      once = make(sparse),
      again = make(sparse),
      drawn = make();
    expect(drawn.length).toBeGreaterThan(17_000);
    expect(drawn.length).toBeLessThanOrEqual(HAIR_STRANDS.full);
    const same =
      once.length === again.length &&
      once.every(({ path }, s) => path.every((point, i) => point.every((v, c) => v === again[s]!.path[i]![c])));
    let finite = true,
      lowest = Infinity;
    drawn.forEach(({ path }) =>
      path.forEach(point =>
        point.forEach((v, c) => {
          finite &&= Number.isFinite(v);
          if (c === 1) lowest = Math.min(lowest, v);
        }),
      ),
    );
    expect(same).toBe(true);
    expect(finite).toBe(true);
    // La queue descend sous les épaules sans dépasser le buste de plus de quelques centimètres.
    expect(lowest).toBeGreaterThan(1.25);
    expect(lowest).toBeLessThan(1.35);
  });

  it('dessine le même chignon bas : serré sur la nuque, centré, bout rentré, oreilles dégagées', async () => {
    // @ts-expect-error script de préparation, sans types
    const { build, LOW_BUN } = await import('../scripts/hair-groom/low-bun.mjs');
    // @ts-expect-error script de préparation, sans types
    const { CENTRE, scalp, outer } = await import('../scripts/hair-groom/head.mjs');
    const make = build as (options?: object) => Drawn,
      sparse = { ...LOW_BUN, main: 900, fill: 400, baby: 90 };
    expect(sameBits(flat(make(sparse)), flat(make(sparse)))).toBe(true);
    const drawn = make(),
      seen = await wearable(drawn);
    // Rien ne pend : la mèche de nuque la plus basse s'arrête sur le cou.
    expect(seen.lowest).toBeGreaterThan(1.5);
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    let farthest = 0,
      onEar = 0,
      points = 0;
    for (const { path, card, fine } of drawn) {
      for (const [x, y, z] of path as [number, number, number][]) {
        // Pavillon : là où la peau la plus lointaine dépasse le crâne de plus d'un centimètre.
        const d = [x - CENTRE[0], y - CENTRE[1], z - CENTRE[2]],
          r = Math.hypot(...d),
          way = d.map(v => v / r);
        points++;
        if (way[1]! > -0.75 && outer(way) - scalp(way) > 0.01 && Math.abs(way[0]!) > 0.6) onEar++;
      }
      if (!card) continue;
      const [x, y] = path.at(-1) as [number, number, number];
      // Les cheveux libres du chignon (`fine`) finissent n'importe où sur la torsade.
      if (!fine) farthest = Math.max(farthest, Math.hypot(x, y - 1.6));
      for (const [px, py] of path.slice(-40) as [number, number, number][]) {
        box[0] = Math.min(box[0]!, px);
        box[1] = Math.max(box[1]!, px);
        box[2] = Math.min(box[2]!, py);
        box[3] = Math.max(box[3]!, py);
      }
    }
    const [left, right, low, high] = box as [number, number, number, number];
    expect(right - left).toBeGreaterThan(0.065);
    expect(right - left).toBeLessThan(0.09);
    expect(Math.abs(left + right) / 2).toBeLessThan(0.003);
    expect(high - low).toBeLessThan(0.09);
    // Les pointes finissent sous le chignon, jamais dehors.
    expect(farthest).toBeLessThan(0.042);
    expect(onEar / points).toBeLessThan(0.01);
  });

  it("dessine le même chignon banane : rouleau vertical fermé, pli d'un seul côté, oreilles dégagées", async () => {
    // @ts-expect-error script de préparation, sans types
    const { build, FRENCH_TWIST } = await import('../scripts/hair-groom/french-twist.mjs');
    // @ts-expect-error script de préparation, sans types
    const { CENTRE, scalp, outer } = await import('../scripts/hair-groom/head.mjs');
    const make = build as (options?: object) => Drawn,
      sparse = { ...FRENCH_TWIST, main: 900, fill: 400, baby: 90 };
    expect(sameBits(flat(make(sparse)), flat(make(sparse)))).toBe(true);
    const drawn = make(),
      seen = await wearable(drawn);
    expect(seen.lowest).toBeGreaterThan(1.5);
    // Relief à l'arrière, par tranche de hauteur : le point le plus loin de la peau et le côté où il se trouve.
    const relief = new Float64Array(12);
    let onEar = 0,
      points = 0,
      over = 0,
      tucked = 0,
      exposed = 0;
    for (const { path, card, fine } of drawn) {
      let farthest = 0,
        last = 0;
      for (const [x, y, z] of path as [number, number, number][]) {
        const d = [x - CENTRE[0], y - CENTRE[1], z - CENTRE[2]],
          r = Math.hypot(...d),
          way = d.map(v => v / r),
          gap = r - scalp(way);
        points++;
        if (way[1]! > -0.75 && outer(way) - scalp(way) > 0.01 && Math.abs(way[0]!) > 0.6) onEar++;
        if (!card || fine) continue;
        farthest = Math.max(farthest, gap);
        last = gap;
        const slot = Math.floor((y - 1.56) / 0.0125);
        if (slot >= 0 && slot < 12 && way[2]! < -0.3) relief[slot] = Math.max(relief[slot]!, gap);
      }
      if (!card || fine) continue;
      // Au-delà de 24 mm, on est sur le rouleau : seules les longueurs de +X en font le tour, les autres filent dessous.
      if (farthest > 0.024) {
        over++;
        if (path[0]![0]! < -0.02) exposed++;
      }
      // Pointe rentrée : plus près de la peau que le dessus du rouleau.
      if (last < 0.03) tucked++;
    }
    const guides = drawn.filter(({ card, fine }) => card && !fine).length;
    expect(over).toBeGreaterThan(3_000);
    expect(exposed).toBe(0);
    expect(tucked).toBe(guides);
    // Rouleau d'un bout à l'autre de l'arrière du crâne, plus gros en haut qu'à la nuque.
    expect(Math.max(...relief)).toBeGreaterThan(0.033);
    expect(Math.max(...relief)).toBeLessThan(0.05);
    expect(relief[1]!).toBeLessThan(0.75 * Math.max(...relief));
    expect(onEar / points).toBeLessThan(0.01);
  });

  it('dessine la même coupe courte bouclée, racines sur le crâne, nuque plus courte que le dessus', async () => {
    // @ts-expect-error script de préparation, sans types
    const { build, CURLY_CROP } = await import('../scripts/hair-groom/curly-crop.mjs');
    // @ts-expect-error script de préparation, sans types
    const { CENTRE, scalp } = await import('../scripts/hair-groom/head.mjs');
    const make = build as (options?: object) => { path: number[][] }[],
      radius = (point: number[]) => {
        const d = point.map((v, c) => v - CENTRE[c]),
          r = Math.hypot(...d);
        return { above: r - scalp(d.map(v => v / r)), y: point[1]! };
      },
      size = (path: number[][]) =>
        path.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, c) => v - path[i]![c]!)), 0);
    const sparse = {
        ...CURLY_CROP,
        curls: { ...CURLY_CROP.curls, count: 60 },
        under: 200,
        fade: { ...CURLY_CROP.fade, strands: 600 },
      },
      once = make(sparse),
      again = make(sparse);
    const flat = (strands: typeof once) => Float64Array.from(strands.flatMap(({ path }) => path.flat()));
    expect(sameBits(flat(once), flat(again))).toBe(true);
    let deepest = Infinity,
      rooted = 0;
    const nape: number[] = [],
      top: number[] = [];
    for (const { path } of once) {
      rooted = Math.max(rooted, Math.abs(radius(path[0]!).above));
      path.slice(1).forEach(point => (deepest = Math.min(deepest, radius(point).above)));
      const { y } = radius(path[0]!);
      if (y < CENTRE[1] - 0.05) nape.push(size(path));
      else if (y > CENTRE[1] + 0.06) top.push(size(path));
    }
    const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
    expect(rooted).toBeLessThan(0.0006);
    expect(deepest).toBeGreaterThan(-0.0001);
    expect(nape.length).toBeGreaterThan(30);
    expect(median(nape)).toBeLessThan(0.008);
    expect(median(top)).toBeGreaterThan(0.04);
  });
  describe.each([
    ['pixie', 0.02],
    ['bixie', 0.045],
    ['textured-crop', 0.02],
  ])('coupe étagée : %s', (cut, top) => {
    const load = async () => {
      const module = await import(`../scripts/hair-groom/${cut}.mjs`);
      return {
        make: module.build as (options?: object) => Drawn,
        full: Object.values(module).find(value => (value as { model?: string }).model) as {
          fade?: object;
          count: number;
        },
      };
    };
    it('se dessine deux fois à l’identique', async () => {
      const { make, full } = await load(),
        sparse = {
          ...full,
          count: 900,
          locks: 160,
          under: 200,
          crown: 60,
          baby: 60,
          ...(full.fade && { fade: { ...full.fade, strands: 300 } }),
        };
      expect(sameBits(flat(make(sparse)), flat(make(sparse)))).toBe(true);
    });
    it('se porte, avec un dessus assez long', async () => {
      const { make } = await load();
      expect((await wearable(make())).top).toBeGreaterThan(top);
    });
  });

  describe.each([
    ['bob', 1.522],
    ['bob-french', 1.542],
    ['bob-angled', 1.496],
    ['bob-italian', 1.508],
    ['bob-micro', 1.561],
    ['lob', 1.45],
  ])('carré : %s', (name, hem) => {
    const load = async () => {
      // @ts-expect-error script de préparation, sans types
      const { cut } = await import('../scripts/hair-groom/bob.mjs');
      return cut(name).build as (sparse?: object) => Drawn;
    };
    it('se dessine deux fois à l’identique', async () => {
      const make = await load(),
        sparse = { count: 1_600, locks: 90, fill: 200, baby: 60 };
      expect(sameBits(flat(make(sparse)), flat(make(sparse)))).toBe(true);
    });
    it('se porte, coupé à sa hauteur', async () => {
      const make = await load();
      expect(Math.abs((await wearable(make())).lowest - hem)).toBeLessThan(0.02);
    });
  });
  it.each(['lob', 'shag', 'wolf-cut', 'rachel', 'mullet', 'long-layers', 'butterfly', 'hime'])(
    '%s : aucun cheveu ne se plie en arrière au contact du cou',
    async name => {
      const module = await import(`../scripts/hair-groom/${name === 'lob' ? 'bob' : name}.mjs`),
        make = (module.cut?.(name).build ?? module.build) as () => Drawn;
      let worst = 1;
      for (const { path } of make())
        for (let i = 1; i < path.length - 1; i++) {
          const [a, b] = [i, i + 1].map(k => path[k]!.map((v, c) => v - path[k - 1]![c]!)),
            [la, lb] = [Math.hypot(...a!), Math.hypot(...b!)];
          if (la > 0.002 && lb > 0.002)
            worst = Math.min(worst, a!.reduce((sum, v, c) => sum + v * b![c]!, 0) / la / lb);
        }
      expect(worst).toBeGreaterThan(-0.2);
    },
  );
  describe('shag', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/shag.mjs' as string)) as {
        build: (options?: object) => Drawn;
        SHAG: { layers: { top: number }; fringe: object };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, SHAG } = await load(),
        sparse = { ...SHAG, count: 1_800, locks: 90, fill: 200, baby: 60, fringe: { ...SHAG.fringe, extra: 200 } };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : longueur aux épaules, sommet court, étages qui s’allongent en descendant', async () => {
      const { build, SHAG } = await load(),
        drawn = build(),
        seen = await wearable(drawn);
      expect(Math.abs(seen.lowest - 1.43)).toBeLessThan(0.03);
      expect(seen.top).toBeLessThan(SHAG.layers.top * 1.45);
      // Médiane des longueurs, à l'arrière, par hauteur de racine.
      const size = (path: number[][]) =>
          path.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, c) => v - path[i]![c]!)), 0),
        median = (from: number, to: number) => {
          const sizes = drawn
            .filter(({ path, card }) => card && path[0]![2]! < 0 && path[0]![1]! > from && path[0]![1]! <= to)
            .map(({ path }) => size(path))
            .sort((a, b) => a - b);
          return sizes[sizes.length >> 1]!;
        };
      expect(median(1.64, 1.68)).toBeGreaterThan(median(1.7, 2) * 1.1);
    });
  });
  describe('wolf cut', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/wolf-cut.mjs' as string)) as {
        build: (options?: object) => Drawn;
        WOLF_CUT: { fringe: object };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, WOLF_CUT } = await load(),
        sparse = {
          ...WOLF_CUT,
          count: 1_800,
          locks: 90,
          fill: 200,
          baby: 60,
          fringe: { ...WOLF_CUT.fringe, extra: 200 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : calotte courte, étage qui décroche, nuque plus longue que les côtés', async () => {
      const drawn = (await load()).build(),
        seen = await wearable(drawn),
        size = (path: number[][]) =>
          path.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, c) => v - path[i]![c]!)), 0),
        middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!,
        long = drawn.filter(({ card }) => card).map(({ path }) => path),
        behind = long.filter(path => path[0]![2]! < 0);
      expect(Math.abs(seen.lowest - 1.415)).toBeLessThan(0.03);
      // Calotte contre longueurs, à l'arrière : le décrochage est plus franc que celui du shag.
      expect(middle(behind.filter(([root]) => root![1]! > 1.64).map(size))).toBeLessThan(0.15);
      // Les pointes les plus basses : nuque contre côtés du visage.
      const low = (paths: number[][][]) => {
        const ends = paths.map(path => path.at(-1)![1]!).sort((a, b) => a - b);
        return ends[Math.floor(ends.length * 0.05)]!;
      };
      expect(low(long.filter(path => path.at(-1)![2]! > 0.03)) - low(behind)).toBeGreaterThan(0.03);
    });
  });
  describe('rachel', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/rachel.mjs' as string)) as {
        build: (options?: object) => Drawn;
        RACHEL: { fringe: object };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, RACHEL } = await load(),
        sparse = { ...RACHEL, count: 1_800, locks: 90, fill: 200, baby: 60, fringe: { ...RACHEL.fringe, extra: 200 } };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : aux épaules, mèches de visage de la pommette au menton, tournées vers la joue', async () => {
      const drawn = (await load()).build(),
        seen = await wearable(drawn),
        // Mèches de visage : longues, nées au-dessus du front, finies devant l'oreille au-dessus de la mâchoire.
        face = drawn
          .map(({ path }) => path)
          .filter(path => {
            const [root, tip] = [path[0]!, path.at(-1)!];
            return path.length > 9 && root[2]! > 0.04 && tip[2]! > 0.05 && tip[1]! < 1.62 && tip[1]! > 1.51;
          });
      expect(Math.abs(seen.lowest - 1.43)).toBeLessThan(0.03);
      for (const side of [-1, 1]) {
        const lock = face.filter(path => path.at(-1)![0]! * side > 0),
          // Écart au milieu du visage : il diminue vers la pointe.
          inward = lock.filter(
            path => Math.abs(path.at(-1)![0]!) < Math.max(...path.map(([x]) => Math.abs(x!))) - 0.002,
          );
        expect(lock.length).toBeGreaterThan(300);
        expect(inward.length / lock.length).toBeGreaterThan(0.6);
      }
    });
  });
  describe('mulet', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/mullet.mjs' as string)) as {
        build: (options?: object) => Drawn;
        MULLET: { fringe: object; ears: object };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, MULLET } = await load(),
        sparse = {
          ...MULLET,
          count: 1_800,
          locks: 90,
          fill: 200,
          baby: 60,
          ears: { ...MULLET.ears, extra: 100 },
          fringe: { ...MULLET.fringe, extra: 200 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : court devant et sur les côtés, lobe dégagé, long sur la nuque', async () => {
      const drawn = (await load()).build(),
        seen = await wearable(drawn),
        paths = drawn.map(({ path }) => path),
        ends = (keep: (tip: number[]) => boolean) =>
          paths
            .map(path => path.at(-1)!)
            .filter(keep)
            .map(([, y]) => y!)
            .sort((a, b) => a - b),
        low = (values: number[]) => values[Math.floor(values.length * 0.05)]!;
      expect(Math.abs(seen.lowest - 1.415)).toBeLessThan(0.03);
      // Devant l'oreille contre nuque : au moins dix centimètres d'écart.
      const sides = ends(([x, , z]) => z! > 0.03 && Math.abs(x!) > 0.05),
        nape = ends(([, , z]) => z! < -0.03);
      expect(low(sides) - low(nape)).toBeGreaterThan(0.1);
      // Le bas de l'oreille reste visible pour les bijoux, des deux côtés.
      expect(low(sides)).toBeGreaterThan(1.54);
      // Autour de l'oreille, aucune trouée où l'on verrait le crâne : cheveux qui passent à 1,61 m, par tranche de 8°.
      const { CENTRE } = await import('../scripts/hair-groom/head.mjs' as string),
        passing = new Map<number, number>();
      for (const path of paths) {
        const k = path.findIndex((q, i) => i > 0 && path[i - 1]![1]! >= 1.61 && q[1]! < 1.61);
        if (k < 0) continue;
        const [x, , z] = path[k]!,
          slice = Math.round((Math.atan2(x! - CENTRE[0], z! - CENTRE[2]) * 180) / Math.PI / 8) * 8;
        passing.set(slice, (passing.get(slice) ?? 0) + 1);
      }
      for (const slice of [88, 96, 104, 112, 120])
        for (const side of [-1, 1]) expect(passing.get(side * slice) ?? 0).toBeGreaterThan(150);
    });
  });
  describe('long dégradé', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/long-layers.mjs' as string)) as {
        build: (options?: object) => Drawn;
        LONG_LAYERS: {
          fringe: object;
          ears: object;
          drape: { field: { distance(x: number, y: number, z: number): number } };
        };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, LONG_LAYERS } = await load(),
        sparse = {
          ...LONG_LAYERS,
          count: 1_800,
          locks: 90,
          fill: 200,
          baby: 60,
          ears: { ...LONG_LAYERS.ears, extra: 100 },
          fringe: { ...LONG_LAYERS.fringe, extra: 200 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : longueurs sous les épaules devant comme derrière, posées sur le buste, étagées', async () => {
      const { build, LONG_LAYERS } = await load(),
        drawn = build(),
        seen = await wearable(drawn),
        { field } = LONG_LAYERS.drape,
        paths = drawn.map(({ path }) => path),
        size = (path: number[][]) =>
          path.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, c) => v - path[i]![c]!)), 0),
        middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
      expect(Math.abs(seen.lowest - 1.24)).toBeLessThan(0.04);
      // Des deux côtés, une vraie part des longueurs passe devant l'épaule, le reste derrière.
      const low = paths.map(path => path.at(-1)!).filter(tip => tip[1]! < 1.4);
      for (const side of [-1, 1]) {
        const here = low.filter(([x]) => x! * side > 0.02),
          ahead = here.filter(([, , z]) => z! > 0.05).length / here.length;
        expect(ahead).toBeGreaterThan(0.1);
        expect(ahead).toBeLessThan(0.6);
      }
      // Aucun point dans le buste.
      let deepest = Infinity;
      for (const path of paths)
        for (const [x, y, z] of path) if (y! < 1.55) deepest = Math.min(deepest, field.distance(x!, y!, z!));
      expect(deepest).toBeGreaterThan(0);
      // Étages : à l'arrière, le sommet est plus court que les longueurs.
      const behind = drawn.filter(({ path, card }) => card && path[0]![2]! < 0).map(({ path }) => path);
      expect(middle(behind.filter(([root]) => root![1]! < 1.68).map(size))).toBeGreaterThan(0.3);
    });
    it('reste en place quand le studio la repose sur le buste d’origine', async () => {
      const { build, LONG_LAYERS } = await load(),
        { drapeStrands } = await import('../apps/web-studio/src/hair-drape'),
        paths = build().map(({ path }) => path),
        starts = [0];
      for (const path of paths) starts.push(starts.at(-1)! + path.length);
      const points = Float32Array.from(paths.flat(2)),
        before = points.slice(),
        moved: number[] = [];
      drapeStrands({ count: paths.length, starts }, points, LONG_LAYERS.drape.field as never);
      for (let i = 0; i < points.length; i += 3)
        moved.push(
          Math.hypot(points[i]! - before[i]!, points[i + 1]! - before[i + 1]!, points[i + 2]! - before[i + 2]!),
        );
      moved.sort((a, b) => a - b);
      expect(moved[Math.floor(moved.length * 0.99)]).toBeLessThan(0.002);
    });
  });
  describe('papillon', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/butterfly.mjs' as string)) as {
        build: (options?: object) => Drawn;
        BUTTERFLY: {
          fringe: object;
          ears: object;
          drape: { field: { distance(x: number, y: number, z: number): number } };
        };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, BUTTERFLY } = await load(),
        sparse = {
          ...BUTTERFLY,
          count: 1_800,
          locks: 90,
          fill: 200,
          baby: 60,
          ears: { ...BUTTERFLY.ears, extra: 100 },
          fringe: { ...BUTTERFLY.fringe, extra: 200 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : étage court qui rebique à la mâchoire, longueurs gardées, posées sur le buste', async () => {
      const { build, BUTTERFLY } = await load(),
        drawn = build(),
        seen = await wearable(drawn),
        { field } = BUTTERFLY.drape,
        paths = drawn.map(({ path }) => path).filter(path => path.length > 25);
      expect(Math.abs(seen.lowest - 1.24)).toBeLessThan(0.04);
      let deepest = Infinity;
      for (const path of paths)
        for (const [x, y, z] of path) if (y! < 1.55) deepest = Math.min(deepest, field.distance(x!, y!, z!));
      expect(deepest).toBeGreaterThan(0);
      // Deux longueurs franches : pointes autour de la mâchoire et pointes sous l'épaule, peu entre les deux.
      const share = (low: number, high: number) =>
        paths.filter(path => path.at(-1)![1]! >= low && path.at(-1)![1]! < high).length / paths.length;
      expect(share(1.46, 1.68)).toBeGreaterThan(0.25);
      expect(share(0, 1.4)).toBeGreaterThan(0.25);
      // Ailes : des deux côtés, les pointes de l'étage court s'écartent du visage au lieu de tomber d'aplomb.
      for (const side of [-1, 1]) {
        const lean = paths
          .filter(path => path.at(-1)![1]! > 1.52 && path.at(-1)![0]! * side > 0.05)
          .map(path => {
            const [tip, before] = [path.at(-1)!, path.at(-4)!],
              step = tip.map((v, c) => v - before[c]!);
            return (step[0]! * side) / Math.hypot(...step);
          })
          .sort((a, b) => a - b);
        expect(lean.length).toBeGreaterThan(500);
        expect(lean[lean.length >> 1]).toBeGreaterThan(0.25);
      }
    });
    it('ne tourne pas en rond au bout d’une mèche', async () => {
      let loops = 0;
      for (const { path } of (await load()).build()) {
        const at = [0];
        for (let i = 1; i < path.length; i++)
          at.push(at[i - 1]! + Math.hypot(...path[i]!.map((v, c) => v - path[i - 1]![c]!)));
        loops += +path.some((p, i) =>
          path.some((q, j) => {
            const along = at[j]! - at[i]!;
            return (
              along > 0.007 && along < 0.09 && Math.hypot(...p.map((v, c) => v - q[c]!)) < 0.5 * along && p[1]! > 1.55
            );
          }),
        );
      }
      expect(loops).toBe(0);
    });
    it('reste en place quand le studio la repose sur le buste d’origine', async () => {
      const { build, BUTTERFLY } = await load(),
        { drapeStrands } = await import('../apps/web-studio/src/hair-drape'),
        paths = build().map(({ path }) => path),
        starts = [0];
      for (const path of paths) starts.push(starts.at(-1)! + path.length);
      const points = Float32Array.from(paths.flat(2)),
        before = points.slice(),
        moved: number[] = [];
      drapeStrands({ count: paths.length, starts }, points, BUTTERFLY.drape.field as never);
      for (let i = 0; i < points.length; i += 3)
        moved.push(
          Math.hypot(points[i]! - before[i]!, points[i + 1]! - before[i + 1]!, points[i + 2]! - before[i + 2]!),
        );
      moved.sort((a, b) => a - b);
      expect(moved[Math.floor(moved.length * 0.99)]).toBeLessThan(0.002);
    });
  });
  describe('hime', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/hime.mjs' as string)) as {
        build: (options?: object) => Drawn;
        HIME: {
          fringe: object;
          sides: { y: number };
          drape: { field: { distance(x: number, y: number, z: number): number } };
        };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, HIME } = await load(),
        sparse = {
          ...HIME,
          count: 1_800,
          locks: 90,
          fill: 200,
          baby: 60,
          fringe: { ...HIME.fringe, extra: 200 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : frange droite, mèches latérales coupées net à la joue, longueurs au même trait', async () => {
      const { build, HIME } = await load(),
        drawn = build(),
        seen = await wearable(drawn),
        { field } = HIME.drape,
        paths = drawn.map(({ path }) => path).filter(path => path.length > 6),
        tips = paths.map(path => path.at(-1)!),
        // Part des pointes d'un groupe à moins de 6 mm de leur trait : une coupe nette, pas un dégradé.
        neat = (group: number[][], y: number) =>
          group.filter(tip => Math.abs(tip[1]! - y) < 0.006).length / group.length;
      expect(Math.abs(seen.lowest - 1.24)).toBeLessThan(0.03);
      const fringe = tips.filter(([x, y, z]) => Math.abs(x!) < 0.045 && y! > 1.62 && y! < 1.67 && z! > 0.09);
      expect(fringe.length).toBeGreaterThan(800);
      expect(neat(fringe, 1.645)).toBeGreaterThan(0.85);
      for (const side of [-1, 1]) {
        const lock = tips.filter(([x, y, z]) => x! * side > 0.05 && y! > 1.52 && y! < 1.6 && z! > 0.02);
        expect(lock.length).toBeGreaterThan(600);
        expect(neat(lock, HIME.sides.y)).toBeGreaterThan(0.85);
      }
      // Ni la frange ni les mèches latérales ne tombent devant les yeux.
      expect(
        paths.some(path => path.some(([x, y, z]) => y! < 1.63 && y! > 1.57 && z! > 0.06 && Math.abs(x!) < 0.055)),
      ).toBe(false);
      let deepest = Infinity;
      for (const path of paths)
        for (const [x, y, z] of path) if (y! < 1.55) deepest = Math.min(deepest, field.distance(x!, y!, z!));
      expect(deepest).toBeGreaterThan(0);
    });
    it('reste en place quand le studio la repose sur le buste d’origine', async () => {
      const { build, HIME } = await load(),
        { drapeStrands } = await import('../apps/web-studio/src/hair-drape'),
        paths = build().map(({ path }) => path),
        starts = [0];
      for (const path of paths) starts.push(starts.at(-1)! + path.length);
      const points = Float32Array.from(paths.flat(2)),
        before = points.slice(),
        moved: number[] = [];
      drapeStrands({ count: paths.length, starts }, points, HIME.drape.field as never);
      for (let i = 0; i < points.length; i += 3)
        moved.push(
          Math.hypot(points[i]! - before[i]!, points[i + 1]! - before[i + 1]!, points[i + 2]! - before[i + 2]!),
        );
      moved.sort((a, b) => a - b);
      expect(moved[Math.floor(moved.length * 0.99)]).toBeLessThan(0.002);
    });
  });
  describe('ondulations Hollywood', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/hollywood.mjs' as string)) as {
        build: (options?: object) => Drawn;
        HOLLYWOOD: {
          ears: object;
          crown: object;
          wave: { length: number };
          drape: { model: never; field: { distance(x: number, y: number, z: number): number } };
        };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, HOLLYWOOD } = await load(),
        sparse = {
          ...HOLLYWOOD,
          count: 2_400,
          locks: 90,
          fill: 200,
          baby: 60,
          ears: { ...HOLLYWOOD.ears, extra: 300 },
          crown: { ...HOLLYWOOD.crown, extra: 100 },
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : crans en phase d’un cheveu à l’autre, yeux dégagés, pointes sous l’épaule', async () => {
      const { build, HOLLYWOOD } = await load(),
        drawn = build(),
        seen = await wearable(drawn),
        { field } = HOLLYWOOD.drape,
        paths = drawn.map(({ path }) => path).filter(path => path.length > 6);
      expect(Math.abs(seen.lowest - 1.27)).toBeLessThan(0.03);
      expect(
        paths.some(path => path.some(([x, y, z]) => y! < 1.63 && y! > 1.57 && z! > 0.06 && Math.abs(x!) < 0.055)),
      ).toBe(false);
      let deepest = Infinity;
      for (const path of paths)
        for (const [x, y, z] of path) if (y! < 1.55) deepest = Math.min(deepest, field.distance(x!, y!, z!));
      expect(deepest).toBeGreaterThan(0);
      // Mèche du visage, de la tempe à la mâchoire : à une même hauteur, tous les cheveux tournent dans le même sens.
      const facing = (y: number) => {
        const turns: number[] = [];
        for (const path of paths) {
          const k = path.findIndex((q, i) => i > 0 && path[i - 1]![1]! >= y && q[1]! < y);
          if (k < 2 || path[k]![0]! > -0.06 || path[k]![2]! < 0.02) continue;
          turns.push(path[k]![2]! - path[k - 1]![2]!);
        }
        return { count: turns.length, ahead: turns.filter(v => v > 0).length / turns.length };
      };
      const half = HOLLYWOOD.wave.length / 2,
        rows = Array.from({ length: 12 }, (_, i) => facing(1.63 - (i * half) / 6)),
        ahead = rows.map(({ ahead }) => ahead);
      expect(Math.min(...rows.map(({ count }) => count))).toBeGreaterThan(400);
      // Sur un cran entier, la nappe part presque toute vers l'avant, puis presque toute vers l'arrière.
      expect(Math.max(...ahead)).toBeGreaterThan(0.85);
      expect(Math.min(...ahead)).toBeLessThan(0.15);
    });
    it('garde ses crans quand le studio la repose ; la pose v1 les redresserait', async () => {
      const { build, HOLLYWOOD } = await load(),
        { HAIR_DRAPE, drapeStrands } = await import('../apps/web-studio/src/hair-drape'),
        paths = build().map(({ path }) => path),
        starts = [0];
      for (const path of paths) starts.push(starts.at(-1)! + path.length);
      const before = Float32Array.from(paths.flat(2)),
        shift = (model: never) => {
          const points = before.slice(),
            moved: number[] = [];
          drapeStrands({ count: paths.length, starts }, points, HOLLYWOOD.drape.field as never, undefined, model);
          for (let i = 0; i < points.length; i += 3)
            moved.push(
              Math.hypot(points[i]! - before[i]!, points[i + 1]! - before[i + 1]!, points[i + 2]! - before[i + 2]!),
            );
          return moved.sort((a, b) => a - b)[Math.floor(moved.length * 0.99)]!;
        };
      expect(shift(HOLLYWOOD.drape.model)).toBeLessThan(0.002);
      expect(shift(HAIR_DRAPE as never)).toBeGreaterThan(0.01);
    });
  });
  describe('afro ronde', () => {
    const load = async () =>
      (await import('../scripts/hair-groom/afro.mjs' as string)) as {
        build: (options?: object) => Drawn;
        AFRO: { tufts: object; under: object; ball: { centre: number[]; radius: number } };
      };
    it('se dessine deux fois à l’identique', async () => {
      const { build, AFRO } = await load(),
        sparse = {
          ...AFRO,
          tufts: { ...AFRO.tufts, count: 120 },
          under: { ...AFRO.under, count: 30 },
          baby: 60,
        };
      expect(sameBits(flat(build(sparse)), flat(build(sparse)))).toBe(true);
    });
    it('se porte : une boule régulière, pleine partout, visage dégagé', async () => {
      const { build, AFRO } = await load(),
        drawn = build();
      await wearable(drawn);
      // Point le plus loin de chaque cheveu depuis le centre de la boule, rangé par secteur : trois étages de douze.
      const { centre, radius } = AFRO.ball,
        sectors = Array.from({ length: 36 }, (): number[] => []);
      let farthest = 0;
      for (const { path } of drawn) {
        let far = 0,
          way = [0, 0, 0];
        for (const point of path) {
          const d = point.map((v, c) => v - centre[c]!),
            r = Math.hypot(...d);
          if (r > far) [far, way] = [r, d];
        }
        farthest = Math.max(farthest, far);
        const [x, y, z] = way.map(v => v / far) as [number, number, number],
          row = Math.floor((1 - y) * 3);
        // Le bas de la boule est ouvert sur le visage et le cou.
        if (row < 3) sectors[row * 12 + Math.min(11, Math.floor((Math.atan2(x, z) / Math.PI + 1) * 6))]!.push(far);
      }
      const edges = sectors
        .filter((_, i) => i < 24)
        .map(far => far.sort((a, b) => a - b)[Math.floor(far.length * 0.9)]!);
      expect(farthest).toBeLessThan(radius + 0.012);
      expect(Math.min(...edges)).toBeGreaterThan(radius - 0.012);
      expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(0.012);
      // Sur les côtés, devant la nuque, les cheveux s'arrêtent plus haut que le lobe, qui porte les boucles.
      let beside = Infinity;
      for (const { path } of drawn)
        for (const [x, y, z] of path as [number, number, number][])
          if (z > 0.01 && Math.abs(x) > 0.05) beside = Math.min(beside, y);
      expect(beside).toBeGreaterThan(1.6);
      // Aucun secteur clairsemé : au moins 150 cheveux dans chacun.
      expect(Math.min(...sectors.slice(0, 24).map(({ length }) => length))).toBeGreaterThan(150);
    });
  });
});
