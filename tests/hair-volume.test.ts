import { Texture3DNode } from 'three/webgpu';
import { bindHairVolume, hairVolumeLayers } from '../apps/web-studio/src/hair-volume';
import { describe, expect, it } from 'vitest';
import { HAIR_VOLUME, computeHairVolume, decodeLayers, encodeLayers } from '../apps/web-studio/src/hair-volume-map';
import { sameBits } from './same-bits';

const coverage = { width: 8, height: 8, red: new Uint8Array(64).fill(255) };
/** Carte carrée dans le plan z, en quads d'une unité comme les vraies cartes, UV pleins. */
const plane = (z: number, half = 8) => {
  const side = half * 2 + 1,
    positions = new Float32Array(side * side * 3),
    uv = new Float32Array(side * side * 2),
    index: number[] = [];
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const at = i + j * side;
      positions.set([i - half, j - half, z], at * 3);
      uv.set([i / (side - 1), j / (side - 1)], at * 2);
      if (i < side - 1 && j < side - 1) index.push(at, at + 1, at + side + 1, at, at + side + 1, at + side);
    }
  return { positions, uv, index: new Uint32Array(index) };
};
const noSkin = { positions: new Float32Array(0), index: new Uint32Array(0) };
function layers(volume: ReturnType<typeof computeHairVolume>, point: [number, number, number]) {
  const [nx, ny, nz] = volume.size,
    cell = point.map((value, axis) => Math.floor((value - volume.origin[axis]!) / volume.cell)) as [
      number,
      number,
      number,
    ];
  expect(cell.every((value, axis) => value >= 0 && value < volume.size[axis]!)).toBe(true);
  const at = (cell[0] + nx * (cell[1] + ny * cell[2])) * 4;
  expect(nz).toBeGreaterThan(0);
  const read = (data: Uint8Array) => [0, 1, 2].map(axis => decodeLayers(data[at + axis]! / 255));
  return { positive: read(volume.positive), negative: read(volume.negative) };
}

describe('hair-volume-v1', () => {
  it('préserve deux liaisons de texture si le shader compile avant la réponse du worker', () => {
    bindHairVolume(null);
    const layers = hairVolumeLayers();
    const textures = new Set<string>();
    for (const layer of [layers.positive, layers.negative]) {
      layer.traverse(node => {
        if (node instanceof Texture3DNode) textures.add(node.value.uuid);
      });
    }
    expect(textures.size).toBe(2);
  });
  it('encode les premières couches finement et reste inversible', () => {
    for (const value of [0, 0.25, 1, 4, 20]) expect(decodeLayers(encodeLayers(value))).toBeCloseTo(value, 8);
    expect(encodeLayers(1) * 255).toBeGreaterThan(50);
  });
  it('compte une couche à travers une carte, seulement dans son sens', () => {
    const volume = computeHairVolume(noSkin, [plane(0)], coverage);
    const front = layers(volume, [0, 0, -1]),
      back = layers(volume, [0, 0, 1]);
    expect(front.positive[2]).toBeGreaterThan(0.85);
    expect(front.positive[2]).toBeLessThan(1.15);
    expect(front.negative[2]).toBeLessThan(0.02);
    expect(back.negative[2]).toBeGreaterThan(0.75);
    expect(back.positive[2]).toBeLessThan(0.15); // Le filtre de la grille déborde d'une cellule.
    // La carte est parallèle à x et y : les rayons qui la longent ne la traversent pas.
    expect(front.positive[0]).toBeLessThan(0.02);
    expect(front.positive[1]).toBeLessThan(0.02);
  });
  it("additionne les couches et respecte la couverture de l'atlas", () => {
    const stacked = computeHairVolume(noSkin, [plane(0), plane(1.5), plane(3)], coverage);
    expect(layers(stacked, [0, 0, -1]).positive[2]).toBeGreaterThan(2.6);
    const half = computeHairVolume(noSkin, [plane(0)], { ...coverage, red: new Uint8Array(64).fill(128) });
    expect(layers(half, [0, 0, -1]).positive[2]).toBeGreaterThan(0.42);
    expect(layers(half, [0, 0, -1]).positive[2]).toBeLessThan(0.58);
  });
  it('bloque les rayons par la coque de peau, sans inverser ni déborder', () => {
    const skin = plane(2);
    const volume = computeHairVolume({ positions: skin.positions, index: skin.index }, [plane(0), plane(4)], coverage);
    expect(layers(volume, [0, 0, 1]).positive[2]).toBeGreaterThan(HAIR_VOLUME.skinLayers / 2);
  });
  it("suit le ciel dans un cône : le bord d'un écran devient progressif, et l'écran reste opaque au centre", () => {
    const skin = plane(4, 6),
      // Cartes transparentes : elles ne font que borner la grille.
      cards = [plane(0, 14), plane(8, 14)],
      clear = { ...coverage, red: new Uint8Array(64) },
      input = { positions: skin.positions, index: skin.index },
      straight = computeHairVolume(input, cards, clear),
      cone = computeHairVolume(input, cards, clear, { tilt: 0.6, extinction: 0.8 });
    // Lumière restante vers +z, devant l'écran, en s'éloignant de son bord (x = 6).
    const light = (volume: typeof cone) =>
      [0, 5, 7.5, 12].map(x => Math.exp(-0.8 * layers(volume, [x, 0, 0]).positive[2]!));
    const a = light(straight),
      b = light(cone);
    expect(a[0]).toBeLessThan(0.05);
    expect(b[0]).toBeLessThan(0.1);
    expect(b[1]).toBeGreaterThan(a[1]! + 0.1);
    expect(b[2]).toBeLessThan(a[2]! - 0.1);
    expect(Math.abs(b[3]! - a[3]!)).toBeLessThan(0.05);
    expect([...b].sort((x, y) => x - y)).toEqual(b);
  });
  it('borne la grille et reste déterministe', () => {
    const long = plane(0, 40),
      a = computeHairVolume(noSkin, [long], coverage),
      b = computeHairVolume(noSkin, [long], coverage);
    expect(Math.max(...a.size)).toBeLessThanOrEqual(HAIR_VOLUME.maxSide);
    expect(sameBits(a.positive, b.positive) && sameBits(a.negative, b.negative)).toBe(true);
    expect(a.positive.length).toBe(a.size[0] * a.size[1] * a.size[2] * 4);
  });
  it('accepte une coupe vide avec un ciel ouvert', () => {
    const volume = computeHairVolume(noSkin, [], coverage);
    expect(volume.size).toEqual([1, 1, 1]);
    expect(decodeLayers(volume.positive[0]! / 255)).toBe(0);
  });
});
