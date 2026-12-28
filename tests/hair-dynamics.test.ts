import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { HAIR_DYNAMICS, HairDynamics, buildHairRig, type HairDrive } from '../apps/web-studio/src/hair-dynamics';
import { SkinField, measureSkin } from '../apps/web-studio/src/hair-salon-skin';
import { HAIR_BODIES, HairMotionBuffer, bodyBox } from '../apps/web-studio/src/hair-strand-motion';
import { CardMotion } from '../apps/web-studio/src/hair-card-motion';
import type { AvatarHair } from '../apps/web-studio/src/avatar-hair';

const C = HEAD_CENTRE,
  P = HAIR_DYNAMICS.nodes,
  RADIUS = 0.09,
  ball = new THREE.SphereGeometry(RADIUS, 48, 32).translate(C.x, C.y, C.z),
  skin = Float32Array.from(ball.getAttribute('position').array),
  index = Uint32Array.from(ball.getIndex()!.array),
  grid = measureSkin(skin, index, undefined, HAIR_DYNAMICS.cell, HAIR_DYNAMICS.margin),
  field = new SkinField(grid);
/** Rideau de cheveux autour de la tête : racine sur le crâne, puis chute à la verticale à `gap` de la peau. */
function curtain(gap = 0.006, count = 300, size = 14, length = 0.22) {
  const points: number[] = [];
  for (let s = 0; s < count; s++) {
    const azimuth = s * 2.399963;
    let angle = 0.9;
    for (let i = 0; i < size; i++) {
      const run = (i / (size - 1)) * length;
      angle = Math.min(Math.PI / 2, 0.9 + run / RADIUS);
      const radius = (RADIUS + (i ? gap : 0)) * Math.sin(angle),
        fall = Math.max(0, run - (Math.PI / 2 - 0.9) * RADIUS);
      points.push(
        C.x + Math.sin(azimuth) * radius,
        C.y + Math.cos(angle) * (RADIUS + (i ? gap : 0)) - fall,
        C.z + Math.cos(azimuth) * radius,
      );
    }
  }
  return {
    points: Float32Array.from(points),
    starts: Uint32Array.from({ length: count + 1 }, (_, s) => s * size),
    count,
  };
}
const rigOf = (chains = curtain()) => buildHairRig({ ...chains, skin, index, cloth: false }, grid),
  drive = (patch: Partial<HairDrive> = {}): HairDrive => ({
    spin: [0, 0, 0],
    down: [0, -1, 0],
    pivot: [0, 1.54, 0.005],
    breeze: 0,
    ...patch,
  }),
  run = (motion: HairDynamics, seconds: number, at: (t: number) => HairDrive) => {
    for (let f = 0; f < seconds * 60; f++) motion.step(1 / 60, at(f / 60));
  },
  largest = (values: Float32Array) => values.reduce((most, v) => Math.max(most, Math.abs(v)), 0),
  place = ({ rig, shift }: HairDynamics, n: number) =>
    [0, 1, 2].map(c => rig.rest[n * 3 + c]! + shift[n * 3 + c]!) as [number, number, number];

describe('hair-dynamics-v1', () => {
  it('garde le repos exact sans mouvement, puis après une remise à zéro', () => {
    const motion = new HairDynamics(rigOf());
    run(motion, 1, () => drive());
    // Arrondis du calcul seulement ; HairStrandMotion coupe alors le déplacement et rend l'image exacte.
    expect(largest(motion.shift)).toBeLessThan(1e-7);
    run(motion, 0.5, () => drive({ breeze: 1, down: [0.3, -0.95, 0] }));
    expect(largest(motion.shift)).toBeGreaterThan(0.004);
    motion.reset();
    expect(largest(motion.shift)).toBe(0);
    expect(largest(motion.speed)).toBe(0);
  });

  it('reste en arrière quand la tête tourne, puis revient', () => {
    const motion = new HairDynamics(rigOf());
    run(motion, 0.15, () => drive({ spin: [0, 3, 0] }));
    // Tête vers +y : une mèche libre recule autour du cou, moment négatif autour de la verticale.
    let moment = 0;
    for (let g = 0; g < motion.rig.guides; g++) {
      const o = (g * P + P - 1) * 3;
      moment += (motion.rig.rest[o + 2]! - 0.005) * motion.shift[o]! - motion.rig.rest[o]! * motion.shift[o + 2]!;
    }
    expect(moment).toBeLessThan(0);
    expect(largest(motion.shift)).toBeGreaterThan(0.005);
    run(motion, 5, () => drive());
    expect(largest(motion.shift)).toBeLessThan(5e-4);
  });

  it('tombe du côté où la tête penche, sans entrer dans la peau ni s’étirer', () => {
    const motion = new HairDynamics(rigOf()),
      { rig } = motion;
    let under = 0,
      stretch = 0;
    for (let f = 0; f < 180; f++) {
      motion.step(1 / 60, drive({ down: [Math.sin(0.4), -Math.cos(0.4), 0] }));
      for (let n = 0; n < rig.guides * P; n++) {
        if (!rig.free[n]) continue;
        const p = place(motion, n);
        under = Math.max(under, Math.min(rig.gap[n]!, HAIR_DYNAMICS.clearance) - field.distance(...p));
        const q = place(motion, n - 1),
          size = Math.hypot(...[0, 1, 2].map(c => rig.rest[n * 3 + c]! - rig.rest[n * 3 - 3 + c]!));
        stretch = Math.max(stretch, Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / size - 1));
      }
    }
    let side = 0;
    for (let g = 0; g < rig.guides; g++) side += motion.shift[(g * P + P - 1) * 3]! / rig.guides;
    expect(side).toBeGreaterThan(0.01);
    expect(motion.stats.contacts).toBeGreaterThan(0);
    // Un dixième de case de la grille de distance.
    expect(under).toBeLessThan(5e-4);
    expect(stretch).toBeLessThan(0.25);
  });

  it('suit la joue qui se soulève et contourne la sphère', () => {
    const motion = new HairDynamics(rigOf()),
      { rig } = motion,
      free = Array.from({ length: rig.guides * P }, (_, n) => n).filter(n => rig.free[n]! > 0.05);
    const low = free.reduce((a, b) => (rig.gap[a]! < rig.gap[b]! ? a : b));
    motion.lift[low] = rig.slack[low]! + 0.004;
    motion.step(1 / 60, drive());
    expect(field.distance(...place(motion, low))).toBeGreaterThan(rig.gap[low]! + 0.001);
    motion.reset();
    const centre = place(motion, free.at(-1)!);
    motion.ball = [centre[0], centre[1], centre[2] + 0.002, 0.02];
    run(motion, 0.5, () => drive());
    for (const n of free) {
      const p = place(motion, n),
        d = Math.hypot(p[0] - motion.ball[0], p[1] - motion.ball[1], p[2] - motion.ball[2]);
      expect(d).toBeGreaterThan(0.0195);
    }
  });

  it('reste stable sous des secousses et des pas de temps irréguliers', () => {
    const motion = new HairDynamics(rigOf());
    for (let f = 0; f < 400; f++)
      motion.step(f % 7 ? 0.016 : 0.4, drive({ spin: [f % 2 ? 9 : -9, f % 3 ? -9 : 9, 5], breeze: 1 }));
    expect(motion.shift.every(Number.isFinite)).toBe(true);
    expect(largest(motion.shift)).toBeLessThanOrEqual(HAIR_DYNAMICS.reach + 0.011);
  });

  it('attache un fragment de carte au guide qu’il longe, à sa hauteur', () => {
    const { points, starts, count } = curtain(),
      size = starts[1]!,
      half = 6,
      from = (starts[20]! + size - half) * 3,
      joined = {
        points: Float32Array.from([...points, ...points.slice(from, from + half * 3)]),
        starts: Uint32Array.from([...starts, starts[count]! + half]),
        count: count + 1,
        lead: Float32Array.from({ length: count + 1 }, (_, s) => (s === count ? 0.12 : 0)),
      },
      rig = rigOf(joined);
    for (let i = 0; i < half; i++) {
      const part = (starts[count]! + i) * 4,
        host = (starts[20]! + size - half + i) * 4;
      expect(rig.bind[part + 2]).toBe(65535);
      expect(Math.abs(rig.bind[part + 3]! - rig.bind[host + 3]!) / 65535).toBeLessThan(0.06);
    }
  });
});

describe('hair-bodies-v1', () => {
  it('enveloppe un bijou et signale son déplacement', () => {
    const buffer = new HairMotionBuffer(),
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.01, 16, 12), new THREE.MeshBasicMaterial());
    mesh.position.set(0.08, 1.6, 0);
    mesh.updateMatrixWorld();
    const box = bodyBox(mesh, new THREE.Matrix4()),
      size = new THREE.Vector3().setFromMatrixScale(box);
    // Au moins le corps et son jeu, jamais le double.
    for (const half of size.toArray()) {
      expect(half).toBeGreaterThan(0.01 + HAIR_BODIES.gap);
      expect(half).toBeLessThan(0.016);
    }
    expect(buffer.setBodies([box])).toBe(true);
    expect(buffer.setBodies([box])).toBe(false);
    expect(buffer.setBodies([])).toBe(true);
    expect(buffer.bodyCount.value).toBe(0);
  });
});

describe('hair-card-motion-v1', () => {
  it('tient la racine des cartes et de leurs fibres, et convertit les mètres du guide en unités de la carte', () => {
    const { points, starts, count } = curtain(0.006, 60),
      size = starts[1]!,
      positions: number[] = [],
      seeds: number[] = [],
      distances: number[] = [];
    // Deux bords par rangée, en centimètres, comme les cartes livrées.
    for (let s = 0; s < count; s++)
      for (let i = 0; i < size; i++)
        for (const edge of [-0.4, 0.4]) {
          const o = (s * size + i) * 3;
          positions.push(points[o]! * 100 + edge, points[o + 1]! * 100, points[o + 2]! * 100);
          seeds.push((s + 0.5) / count);
          distances.push((i / (size - 1)) * 0.22);
        }
    const geometry = new THREE.BufferGeometry()
        .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        .setAttribute('hairCoverageSeed', new THREE.Float32BufferAttribute(seeds, 1)),
      card = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()),
      fibre = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3)),
        card.material,
      ),
      root = new THREE.Group();
    card.scale.setScalar(0.01);
    root.position.set(3, 2, 1);
    root.scale.setScalar(90);
    root.add(card, fibre);
    root.updateMatrixWorld(true);
    const last = size * 2 - 1,
      hair = {
        root,
        style: 'long-straight',
        cards: [card],
        rootDistances: [Float32Array.from(distances)],
        cardFibres: [
          {
            mesh: fibre,
            source: card,
            // Une section à la racine, une à la pointe.
            data: {
              binding: {
                indices: Uint32Array.of(0, 1, 2, last - 2, last - 1, last),
                weights: Float32Array.of(1, 0, 0, 0, 0, 1),
              },
            },
          },
        ],
      } as unknown as AvatarHair,
      motion = new CardMotion(hair);
    [card, fibre].forEach(mesh => motion.adopt(mesh));
    expect((card.userData.hairToCard as THREE.Matrix3).elements[0]).toBeCloseTo(100, 6);
    const guides = geometry.getAttribute('hairGuide'),
      chains = motion.chains();
    expect(Math.max(...(guides.array as Uint16Array))).toBe(0);
    expect(chains.count).toBe(count);
    expect(chains.points[1]).toBeCloseTo(points[1]!, 5);
    motion.bind(rigOf(chains));
    for (let s = 0; s < count; s++) {
      expect(guides.getZ(s * size * 2)).toBe(0);
      expect(guides.getZ(s * size * 2 + last)).toBe(1);
    }
    const held = fibre.geometry.getAttribute('hairGuide');
    expect([held.getZ(0), held.getZ(5)]).toEqual([0, 1]);
    motion.dispose();
  });

  it('tourne la fibre du matériau de cartes animées sans toucher au matériau statique', async () => {
    const { createHairMaterial } = await import('../apps/web-studio/src/hair-shading');
    const a = new THREE.Texture(),
      t = new THREE.Texture(),
      still = createHairMaterial(a, t, false, true, true, false, false),
      moving = createHairMaterial(a, t, false, true, true, false, true);
    expect(moving.fibreNode).not.toBe(still.fibreNode);
    still.dispose();
    moving.dispose();
  });
});
