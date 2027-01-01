import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import '../apps/web-studio/src/hair-scalp-radii';
import {
  HAIR_BACK_FIT,
  HAIR_NAPE_FIT,
  HAIR_SHOULDER_FIT,
  HAIR_STRANDS,
  fitStrandsToBack,
  fitStrandsToNape,
  fitStrandsToShoulders,
  hangingRibbons,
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
import { createHairMaterial } from '../apps/web-studio/src/hair-shading';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { buildHairRig } from '../apps/web-studio/src/hair-dynamics';
import { measureSkin } from '../apps/web-studio/src/hair-salon-skin';
import { sameBits } from './same-bits';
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
const make = (set = strands()) => new HairStrands(set, new THREE.MeshBasicNodeMaterial());

describe('hair-strands-v1', () => {
  it('lit l’ombre dans la partie couverte du pixel, jamais extrapolée à côté d’un ruban trop fin', () => {
    const material = createHairMaterial(new THREE.Texture(), new THREE.Texture(), true, false, true, true),
      shadow = material.opacityTowardLightNode as unknown as THREE.VaryingNode<'float'>;
    expect(shadow.isVaryingNode).toBe(true);
    expect(shadow.interpolationSampling).toBe(THREE.InterpolationSamplingMode.CENTROID);
    material.dispose();
  });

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
      hair = make(set),
      strand = hair.mesh.geometry.getAttribute('hairStrand'),
      guide = hair.mesh.geometry.getAttribute('hairGuide'),
      free = (i: number) => guide.getW(i * 2);
    // Avant ses guides, aucune mèche ne bouge ; la passe d'ombre teste hairStrand > 0,5.
    for (let i = 0; i < guide.count; i++) expect([free(i >> 1), strand.getX(i)]).toEqual([0, 1]);
    const ball = new THREE.SphereGeometry(0.09, 24, 16).translate(HEAD_CENTRE.x, HEAD_CENTRE.y, HEAD_CENTRE.z),
      skin = Float32Array.from(ball.getAttribute('position').array),
      index = Uint32Array.from(ball.getIndex()!.array),
      rig = buildHairRig({ ...hair.chains(), skin, index, cloth: false }, measureSkin(skin, index));
    hair.bind(rig);
    for (let s = 0; s < set.count; s++) {
      let before = -1;
      for (let i = set.starts[s]!; i < set.starts[s + 1]!; i++) {
        expect(free(i)).toBeGreaterThanOrEqual(before);
        before = free(i);
        // Les deux bords du ruban suivent les mêmes guides.
        for (const k of [0, 1, 2, 3]) expect(guide.getComponent(i * 2, k)).toBe(guide.getComponent(i * 2 + 1, k));
      }
      expect(free(set.starts[s]!)).toBe(0);
      expect(free(set.starts[s + 1]! - 1)).toBe(1);
    }
  });

  it('ne compte pas comme racines une longueur qui pend sur la joue', () => {
    const set = strands(),
      hanging = hangingRibbons(set);
    expect(hanging.length).toBe(set.starts[set.count]! - set.count);
    let at = 0;
    for (let s = 0; s < set.count; s++) {
      const parts = Array.from(hanging.subarray(at, (at += set.starts[s + 1]! - set.starts[s]! - 1)));
      expect(parts.at(-1)).toBe(1);
      expect(parts).toEqual(parts.slice().sort());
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
      'atelier-bob-micro',
      'atelier-curly-crop',
      'atelier-bob',
      'atelier-bob-french',
      'atelier-bob-angled',
      'atelier-bob-italian',
      'atelier-lob',
      'atelier-shag',
      'atelier-wolf-cut',
      'atelier-rachel',
      'atelier-mullet',
      'atelier-afro',
      'atelier-long-layers',
      'atelier-butterfly',
      'atelier-hime',
      'atelier-hollywood',
      'atelier-ponytail',
      'atelier-low-bun',
      'atelier-french-twist',
    ]);
  });

  it("suit une nuque plus pleine ou plus fine en gardant l'épaisseur des cheveux, et rien d'autre", () => {
    // Nuque cylindrique autour de l'axe du modèle ; mèches de trois points enracinées dessus, plus une queue qui passe loin.
    const { axis } = HAIR_NAPE_FIT,
      neck = (radius: number) =>
        new THREE.CylinderGeometry(radius, radius, 0.3, 180, 60, true).translate(0, 1.58, axis),
      at = (angle: number, y: number, radius: number) => [radius * Math.sin(angle), y, axis - radius * Math.cos(angle)],
      paths: number[][][] = [];
    for (let a = -10; a <= 10; a++)
      for (let y = 1.55; y < 1.595; y += 0.005)
        paths.push([at(a * 0.09, y, 0.0596), at(a * 0.09, y - 0.002, 0.062), at(a * 0.09, y - 0.004, 0.066)]);
    paths.push([at(0, 1.64, 0.16), at(0, 1.58, 0.16), at(0, 1.5, 0.16)]);
    const starts = Uint32Array.from({ length: paths.length + 1 }, (_, s) => s * 3),
      before = Float32Array.from(paths.flat(2)),
      set = { count: paths.length, starts, points: before, width: 0.001 },
      radius = (points: Float32Array, i: number) => Math.hypot(points[i * 3]!, points[i * 3 + 2]! - axis),
      fitted = (size: number) => {
        const points = before.slice(),
          moved = fitStrandsToNape(set, points, neck(size));
        return { points, moved };
      };
    // La nuque du dessin : rien ne bouge, au bit près.
    const same = fitted(0.06);
    expect(same.moved).toBe(0);
    expect(sameBits(same.points, before)).toBe(true);
    for (const size of [0.066, 0.056]) {
      const { points } = fitted(size),
        middle = 10 * 9 + 2;
      const [root, body, tip] = [0, 1, 2].map(k => radius(points, middle * 3 + k)) as [number, number, number];
      // Même profondeur de racine et même épaisseur, à l'écart ignoré près ; la queue lointaine reste en place.
      expect(Math.abs(root - (size - 0.0004))).toBeLessThan(HAIR_NAPE_FIT.slack + 0.0002);
      expect(Math.abs(body - root - 0.0024)).toBeLessThan(0.0002);
      expect(Math.abs(tip - root - 0.0064)).toBeLessThan(0.0004);
      expect(sameBits(points.slice(-9), before.slice(-9))).toBe(true);
    }
  });

  it.each([false, true, 'waves'] as const)('pose aussi sur la nuque une coupe à buste « %s »', drape => {
    // Racines et longueurs dessinées sur un cou de 60 mm ; un cou plus plein les avalerait.
    const { axis } = HAIR_NAPE_FIT,
      at = (angle: number, y: number, radius: number) => [radius * Math.sin(angle), y, axis - radius * Math.cos(angle)],
      paths: number[][][] = [];
    for (let a = -10; a <= 10; a++)
      for (let y = 1.555; y < 1.595; y += 0.005)
        paths.push([at(a * 0.09, y, 0.0596), at(a * 0.09, y - 0.002, 0.061), at(a * 0.09, y - 0.004, 0.062)]);
    const set: StrandSet = {
        count: paths.length,
        starts: Uint32Array.from({ length: paths.length + 1 }, (_, s) => s * 3),
        points: Float32Array.from(paths.flat(2)),
        width: 0.0005,
      },
      worn = (size: number) => {
        const hair = new HairStrands(set, new THREE.MeshBasicNodeMaterial(), { back: true, drape }),
          neutralSkin = new THREE.CylinderGeometry(size, size, 0.5, 90, 80).translate(0, 1.5, axis);
        hair.place(new THREE.Matrix4(), { ...skull([0, 0, 0]), neutralSkin } as unknown as HairSkullSurface);
        return { moved: hair.stats.nape, points: hair.set.points };
      };
    expect(worn(0.06).moved).toBe(0);
    const { moved, points } = worn(0.066);
    expect(moved).toBeGreaterThan(0.005);
    for (let i = 0; i < points.length / 3; i++)
      if (i % 3) expect(Math.hypot(points[i * 3]!, points[i * 3 + 2]! - axis)).toBeGreaterThan(0.066 - 0.0003);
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

  it('pose sur une épaule plus haute les pointes qui y entreraient, et elles seules', () => {
    // Épaule plate à 1,46 m d'un seul côté ; une longueur la traverse, l'autre tombe à côté.
    const shoulder = new THREE.PlaneGeometry(0.1, 0.2).rotateX(-Math.PI / 2).translate(0.09, 1.46, HEAD_CENTRE.z),
      line = (x: number) => Array.from({ length: 24 }, (_, i) => [x, 1.68 - (0.23 * i) / 23, HEAD_CENTRE.z]),
      points = Float32Array.from([line(0.08), line(-0.08)].flat(2)),
      before = points.slice(),
      set = { count: 2, starts: Uint32Array.of(0, 24, 48), points, width: 0.001 };
    expect(fitStrandsToShoulders(set, points, shoulder)).toBeCloseTo(0.01 + HAIR_SHOULDER_FIT.clearance, 5);
    const heights = Array.from({ length: 24 }, (_, i) => points[i * 3 + 1]!);
    expect(heights.at(-1)).toBeCloseTo(1.46 + HAIR_SHOULDER_FIT.clearance, 5);
    // Ni pli ni marche : la mèche descend toujours, et le haut ne bouge pas.
    expect(heights.every((y, i) => !i || y < heights[i - 1]!)).toBe(true);
    expect(points.slice(0, 24)).toEqual(before.slice(0, 24));
    expect(points.slice(72)).toEqual(before.slice(72));
    const again = points.slice();
    expect(fitStrandsToShoulders(set, points, shoulder)).toBeLessThan(1e-6);
    expect(Math.max(...points.map((v, i) => Math.abs(v - again[i]!)))).toBeLessThan(1e-6);
  });

  it('active le recul du dos sur une coupe Epic dès qu’elle est retouchée au salon', () => {
    const back = HEAD_CENTRE.z - 0.06,
      skin = new THREE.PlaneGeometry(0.4, 0.5).translate(0, 1.4, back),
      line = (z: number, tip: number) =>
        Array.from({ length: 12 }, (_, i) => [0.01, 1.62 - ((1.62 - tip) * i) / 11, z]),
      set: StrandSet = {
        count: 2,
        starts: Uint32Array.of(0, 12, 24),
        points: Float32Array.from([line(back + 0.004, 1.32), line(HEAD_CENTRE.z + 0.09, 1.32)].flat(2)),
        width: 0.001,
      },
      edited: StrandSet = { ...set, points: set.points.slice() },
      surface = { ...skull([0, 0, 0]), neutralSkin: skin } as unknown as HairSkullSurface,
      hair = new HairStrands(set, new THREE.MeshBasicNodeMaterial(), { back: false });
    // Coupe Epic intacte : aucun recul du dos tant qu'elle n'est pas retouchée.
    hair.place(new THREE.Matrix4(), surface);
    expect(hair.stats.lean).toBe(0);
    expect(hair.set.points[35]).toBeCloseTo(back + 0.004, 5);
    // Retouche partielle au salon : le recul s'active et dégage la pointe du dos.
    hair.enableBackFit();
    hair.retouch(edited, [0]);
    expect(hair.stats.lean).toBeGreaterThan(0.0149);
    expect(hair.set.points[35]).toBeLessThanOrEqual(back - HAIR_BACK_FIT.clearance + 1e-6);
    // Refonte complète au salon (`adopt`) : le recul reste actif et mesuré dans `stats.lean`.
    hair.adopt(edited);
    expect(hair.stats.lean).toBeGreaterThan(0.0149);
    expect(hair.set.points[35]).toBeLessThanOrEqual(back - HAIR_BACK_FIT.clearance + 1e-6);
    skin.dispose();
    hair.dispose();
  });

  it('tient ses copies du démarrage à jour', () => {
    expect(STRAND_COUNTS).toEqual({ full: HAIR_STRANDS.full, least: HAIR_STRANDS.least });
    expect(HAIR_RENDERS.map(({ id }) => id)).toEqual(['cards', 'strands']);
    expect(isHairRender('strands')).toBe(true);
    expect(isHairRender('autre')).toBe(false);
  });
});
