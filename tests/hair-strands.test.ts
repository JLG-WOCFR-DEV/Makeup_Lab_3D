import { sameBits } from './same-bits';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import '../apps/web-studio/src/hair-scalp-radii';
import {
  HAIR_BACK_FIT,
  HAIR_STRANDS,
  fitStrandsToBack,
  HairStrands,
  loadStrandSet,
  parseEpicStrands,
  strandIndices,
  type StrandSet,
} from '../apps/web-studio/src/hair-strands';
import {
  HAIR_RENDERS,
  HAIR_STYLES,
  STRAND_COUNTS,
  isDrawnHair,
  isHairRender,
} from '../apps/web-studio/src/avatar-hair';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import type { HairSkullSurface } from '../apps/web-studio/src/hair-skull-fit';

/** Mèches verticales sur le côté de la tête, de 4 à 6 points, racine en haut. */
function strands(count = 12): StrandSet {
  const starts = [0],
    points: number[] = [];
  for (let s = 0; s < count; s++) {
    const size = 4 + (s % 3),
      angle = (s / count) * Math.PI * 2;
    for (let i = 0; i < size; i++)
      points.push(
        HEAD_CENTRE.x + Math.sin(angle) * (0.13 + 0.01 * i),
        HEAD_CENTRE.y - 0.06 * i,
        HEAD_CENTRE.z + Math.cos(angle) * (0.13 + 0.01 * i),
      );
    starts.push(starts.at(-1)! + size);
  }
  return { count, starts: Uint32Array.from(starts), points: Float32Array.from(points), width: 0.0005 };
}
/** Fichier MTS1 de la même coupe, écrit comme prepare-epic-strands.mjs. */
function encode({ count, starts, points, width }: StrandSet, step = 1e-5) {
  const total = starts[count]!,
    at = 32 + count + (count % 2),
    bytes = new ArrayBuffer(at + total * 6),
    head = new DataView(bytes),
    delta = new Uint16Array(bytes, at, total * 3),
    origin = [0, 1, 2].map(c => Math.fround(Math.min(...points.filter((_, i) => i % 3 === c))));
  head.setUint32(0, 0x3153544d, true);
  head.setUint32(4, count, true);
  head.setUint32(8, total, true);
  origin.forEach((v, c) => head.setFloat32(12 + c * 4, v, true));
  head.setFloat32(24, step, true);
  head.setFloat32(28, width, true);
  for (let s = 0; s < count; s++) {
    new Uint8Array(bytes, 32, count)[s] = starts[s + 1]! - starts[s]!;
    const last = [0, 0, 0];
    for (let i = starts[s]!; i < starts[s + 1]!; i++)
      for (let c = 0; c < 3; c++) {
        const q = Math.round((points[i * 3 + c]! - origin[c]!) / step);
        delta[i * 3 + c] = q - last[c]!;
        last[c] = q;
      }
  }
  return bytes;
}
/** Crâne sphérique de 9 cm, déplacé d'un bloc. */
function skull(shift: [number, number, number]): HairSkullSurface {
  const columns = 48,
    rows = 24,
    nodes = columns * (rows + 1);
  return {
    guard: () => ({
      centre: HEAD_CENTRE.toArray(),
      columns,
      rows,
      maxPolar: 1.85,
      envelope: new Float64Array(nodes).fill(0.09),
      offsets: Float64Array.from({ length: nodes * 3 }, (_, i) => shift[i % 3]!),
    }),
  } as unknown as HairSkullSurface;
}
const farthest = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let far = 0;
  for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i]! - b[i]!));
  return far;
};
const make = (set = strands(), amplitude = 0) => new HairStrands(set, new THREE.MeshBasicNodeMaterial(), { amplitude });

describe('hair-strands-v1', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('relit les positions du fichier à un pas près et refuse un fichier abîmé', () => {
    const set = strands(),
      read = parseEpicStrands(encode(set));
    expect(read.count).toBe(set.count);
    expect([...read.starts]).toEqual([...set.starts]);
    expect(farthest(read.points, set.points)).toBeLessThan(1e-5);
    expect(read.width).toBeCloseTo(0.0005, 8);
    expect(() => parseEpicStrands(encode(set).slice(0, -2))).toThrow('incomplet');
    expect(() => parseEpicStrands(new ArrayBuffer(40))).toThrow('MTS1');
  });

  it('garde les cartes quand les mèches manquent, même si le serveur répond une page', async () => {
    const reply = (body: string, type: string, status = 200) =>
      Promise.resolve(new Response(body, { status, headers: { 'content-type': type } }));
    vi.stubGlobal('fetch', () => reply('<!doctype html>', 'text/html'));
    expect(await loadStrandSet('bob', '/x/')).toBeNull();
    vi.stubGlobal('fetch', () => reply('', 'text/plain', 404));
    expect(await loadStrandSet('bob', '/x/')).toBeNull();
    vi.stubGlobal('fetch', () => reply('{"model":"epic-strands-v1","styles":{}}', 'application/json'));
    expect(await loadStrandSet('long-side-waves', '/x/')).toBeNull();
    vi.stubGlobal('fetch', () =>
      reply('{"model":"epic-strands-v1","styles":{"bob":{"file":"../secret.bin"}}}', 'application/json'),
    );
    expect(await loadStrandSet('bob', '/x/')).toBeNull();
  });

  it('fixe les racines et libère progressivement les pointes', () => {
    const set = strands(),
      { mesh } = make(set),
      strand = mesh.geometry.getAttribute('hairStrand');
    for (let s = 0; s < set.count; s++) {
      const first = set.starts[s]! * 2,
        last = set.starts[s + 1]! * 2 - 1;
      expect(strand.getX(first)).toBe(1);
      expect(strand.getX(last)).toBeGreaterThan(1.5);
      expect(strand.getX(last)).toBeLessThanOrEqual(2);
    }
  });

  it('élargit les mèches quand il y en a moins, et rend la plage après les ombres', () => {
    const set = strands(),
      hair = make(set),
      surface = () => hair.shown * hair.uniforms.width.value;
    const full = surface();
    expect(hair.show(4)).toBe(true);
    expect(hair.show(4)).toBe(false);
    expect(surface()).toBeCloseTo(full, 10);
    expect(hair.mesh.geometry.drawRange.count).toBe(strandIndices(set, 4));
    const pass = hair.beginShadow();
    expect(pass.weight).toBe(1);
    pass.restore();
    expect(hair.mesh.geometry.drawRange.count).toBe(strandIndices(set, 4));
    expect(hair.triangles).toBe(strandIndices(set, 4) / 3);
  });

  it('suit le crâne puis revient exactement au repos', () => {
    const set = strands(),
      hair = make(set),
      rest = hair.set.points.slice();
    hair.place(new THREE.Matrix4(), skull([0, 0, 0]));
    expect(farthest(hair.set.points, rest)).toBe(0);
    hair.place(new THREE.Matrix4(), skull([0, 0.005, 0]));
    // La racine suit le crâne ; les pointes sous la nuque ne bougent pas.
    expect(hair.set.points[1]! - rest[1]!).toBeCloseTo(0.005, 4);
    const tip = (set.starts[1]! - 1) * 3 + 1;
    expect(hair.set.points[tip]).toBe(rest[tip]);
    hair.place(new THREE.Matrix4(), skull([0, 0, 0]));
    expect(farthest(hair.set.points, rest)).toBe(0);
    const drawn = hair.mesh.geometry.getAttribute('position');
    expect(drawn.getY(3)).toBe(hair.set.points[4]);
  });

  it('sort de la peau un point qui y entre, sans déplacer une mèche passée derrière l’oreille', () => {
    const at = (radius: number) => [HEAD_CENTRE.x, HEAD_CENTRE.y + radius, HEAD_CENTRE.z];
    const set: StrandSet = {
      count: 1,
      starts: Uint32Array.of(0, 4),
      points: Float32Array.from([...at(0.0896), ...at(0.0895), ...at(0.08), ...at(0.12)]),
      width: 0.0005,
    };
    const hair = make(set);
    hair.place(new THREE.Matrix4(), skull([0, 0, 0]));
    const height = (i: number) => hair.set.points[i * 3 + 1]! - HEAD_CENTRE.y - 0.09;
    expect(height(0)).toBeCloseTo(-HAIR_STRANDS.rootDepth, 5);
    expect(height(1)).toBeCloseTo(HAIR_STRANDS.clearance, 5);
    expect(height(2)).toBeCloseTo(-0.01, 5);
    expect(height(3)).toBeCloseTo(0.03, 5);
  });

  it('MTS2 : relit la largeur de chaque mèche et la garde dans tangente.w, pleine largeur sans elle', async () => {
    const set = strands(3),
      out = [...set.points],
      counts = [4, 5, 6];
    // @ts-expect-error script de préparation, sans types
    const { encode: write } = await import('../scripts/hair-strands/mts1.mjs');
    const varied = write(counts, out, 0.0005, [255, 128, 51]) as Buffer,
      read = parseEpicStrands(new Uint8Array(varied).buffer);
    expect([...read.starts]).toEqual([0, 4, 9, 15]);
    expect([...read.widths!]).toEqual([255, 128, 51]);
    expect(farthest(read.points, set.points)).toBeLessThan(1e-5);
    const wide = (source: StrandSet) => {
      const tangent = make(source).mesh.geometry.getAttribute('tangent');
      return counts.map((_, s) => Math.abs(tangent.getW(source.starts[s]! * 2)));
    };
    expect(wide(set)).toEqual([1, 1, 1]);
    const [full, half, thin] = wide(read);
    expect(full).toBe(1);
    expect(half).toBeCloseTo(128 / 255, 3);
    expect(thin).toBeCloseTo(0.2, 3);
    const plain = write(counts, out, 0.0005) as Buffer;
    expect(parseEpicStrands(new Uint8Array(plain).buffer).widths).toBeUndefined();
  });

  it('lit les coupes dessinées ici dans leur propre manifeste', async () => {
    const asked: string[] = [],
      file = encode(strands());
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      return Promise.resolve(
        url.endsWith('.bin')
          ? new Response(file)
          : Response.json({ model: 'atelier-strands-v1', styles: { 'atelier-ponytail': { file: 'a.bin', bytes: 1 } } }),
      );
    });
    expect((await loadStrandSet('atelier-ponytail', '/x/'))?.count).toBe(12);
    expect(asked).toEqual(['/x/atelier.json', '/x/a.bin']);
    expect(await loadStrandSet('bob', '/x/')).toBeNull();
    expect(HAIR_STYLES.filter(({ id }) => isDrawnHair(id)).map(({ id }) => id)).toEqual([
      'atelier-pixie',
      'atelier-bixie',
      'atelier-textured-crop',
      'atelier-curly-crop',
      'atelier-ponytail',
    ]);
  });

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

  it.each([
    ['pixie', 0.02],
    ['bixie', 0.045],
    ['textured-crop', 0.02],
  ])('dessine la même coupe étagée : %s', async (cut, top) => {
    // @ts-expect-error script de préparation, sans types
    const { CENTRE, scalp } = await import('../scripts/hair-groom/head.mjs');
    const module = await import(`../scripts/hair-groom/${cut}.mjs`),
      make = module.build as (options?: object) => { path: number[][]; card?: boolean }[],
      full = Object.values(module).find(value => (value as { model?: string }).model) as {
        fade?: object;
        count: number;
      },
      sparse = {
        ...full,
        count: 900,
        locks: 160,
        under: 200,
        crown: 60,
        baby: 60,
        ...(full.fade && { fade: { ...full.fade, strands: 300 } }),
      },
      flat = (strands: ReturnType<typeof make>) => Float64Array.from(strands.flatMap(({ path }) => path.flat()));
    expect(sameBits(flat(make(sparse)), flat(make(sparse)))).toBe(true);
    const drawn = make();
    expect(drawn.length).toBeGreaterThan(18_000);
    expect(drawn.length).toBeLessThanOrEqual(HAIR_STRANDS.full);
    // Assez de guides pour les cartes du pinceau et des bijoux.
    expect(drawn.filter(({ card }) => card).length).toBeGreaterThan(1_100);
    let rooted = 0,
      deepest = Infinity,
      eyes = Infinity,
      finite = true;
    const sizes: number[] = [];
    for (const { path } of drawn) {
      let size = 0;
      path.forEach((point, i) => {
        const d = point.map((v, c) => v - CENTRE[c]),
          r = Math.hypot(...d),
          gap = r - scalp(d.map(v => v / r));
        finite &&= Number.isFinite(r);
        if (i) {
          deepest = Math.min(deepest, gap);
          size += Math.hypot(...point.map((v, c) => v - path[i - 1]![c]!));
        } else rooted = Math.max(rooted, Math.abs(gap));
        // Devant le milieu du visage : le point le plus bas de la frange.
        if (d[2]! > 0.07 && Math.abs(d[0]!) < 0.03) eyes = Math.min(eyes, point[1]!);
      });
      if (path[0]![1]! > CENTRE[1] + 0.08) sizes.push(size);
    }
    expect(finite).toBe(true);
    expect(rooted).toBeLessThan(0.0006);
    expect(deepest).toBeGreaterThan(-0.0001);
    // Haut des globes oculaires de la tête neutre, en mètres : la frange ne couvre pas les yeux à maquiller.
    expect(eyes).toBeGreaterThan(1.6231);
    expect(sizes.sort((a, b) => a - b)[sizes.length >> 1]!).toBeGreaterThan(top);
  });

  it('fait reculer les longueurs qui entreraient dans un dos plus fort, et elles seules', () => {
    // Dos plat à 60 mm derrière le centre de la tête ; une longueur le traverse, une autre passe loin devant.
    const back = HEAD_CENTRE.z - 0.06,
      skin = new THREE.PlaneGeometry(0.4, 0.5).translate(0, 1.4, back),
      line = (z: number, tip: number) =>
        Array.from({ length: 12 }, (_, i) => [0.01, 1.62 - ((1.62 - tip) * i) / 11, z]),
      paths = [line(back + 0.004, 1.32), line(HEAD_CENTRE.z + 0.09, 1.32), line(back + 0.003, 1.5)],
      points = Float32Array.from(paths.flat(2)),
      before = points.slice(),
      set = { count: 3, starts: Uint32Array.of(0, 12, 24, 36), points, width: 0.001 };
    const lean = fitStrandsToBack(set, points, skin);
    expect(lean).toBeGreaterThan(0.0149);
    expect(lean).toBeLessThan(HAIR_BACK_FIT.maximum);
    // Racine immobile, pointe dégagée du tissu, mèche de devant intacte, mèche courte posée sur la peau.
    expect(Math.abs(points[2]! - before[2]!)).toBeLessThan(0.001);
    expect(points[35]).toBeLessThanOrEqual(back - HAIR_BACK_FIT.clearance + 1e-6);
    expect(points.slice(36, 72)).toEqual(before.slice(36, 72));
    expect(points[107]).toBeCloseTo(back - HAIR_BACK_FIT.neck, 5);
    // Un dos déjà dégagé ne change rien.
    const again = points.slice();
    expect(fitStrandsToBack(set, points, skin)).toBeLessThan(1e-5);
    expect(Math.max(...points.map((v, i) => Math.abs(v - again[i]!)))).toBeLessThan(1e-5);
  });

  it('tient ses copies du démarrage à jour', () => {
    expect(STRAND_COUNTS).toEqual({ full: HAIR_STRANDS.full, least: HAIR_STRANDS.least });
    expect(HAIR_RENDERS.map(({ id }) => id)).toEqual(['cards', 'strands']);
    expect(isHairRender('strands')).toBe(true);
    expect(isHairRender('autre')).toBe(false);
  });
});
