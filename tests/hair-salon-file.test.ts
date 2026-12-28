import { describe, expect, it } from 'vitest';
import {
  HAIR_SALON_FILE,
  canExportHairstyle,
  decodeHairstyleFile,
  encodeHairstyleFile,
  hairstyleFileName,
} from '../apps/web-studio/src/hair-salon-file';
import { encodeStrands } from '../apps/web-studio/src/hair-salon-store';
import { parseEpicStrands, type StrandSet } from '../apps/web-studio/src/hair-strands';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { sameBits } from './same-bits';

function sampleSet(count = 16): StrandSet {
  const starts = [0],
    points: number[] = [],
    widths = new Uint8Array(count);
  for (let s = 0; s < count; s++) {
    const size = 5 + (s % 4),
      angle = (s / count) * Math.PI * 2;
    widths[s] = 120 + ((s * 17) % 135);
    for (let i = 0; i < size; i++) {
      points.push(
        HEAD_CENTRE.x + Math.sin(angle) * (0.095 + i * 0.008),
        HEAD_CENTRE.y - i * 0.025,
        HEAD_CENTRE.z + Math.cos(angle) * (0.095 + i * 0.008),
      );
    }
    starts.push(starts.at(-1)! + size);
  }
  return { count, starts: Uint32Array.from(starts), points: Float32Array.from(points), width: 0.00045, widths };
}

describe('hair-salon-file-v1', () => {
  it('autorise uniquement les coupes dessinées (atelier-*) et bloque les coupes Epic', () => {
    expect(HAIR_SALON_FILE.model).toBe('hair-salon-file-v1');
    expect(canExportHairstyle('atelier-pixie')).toBe(true);
    expect(canExportHairstyle('atelier-ponytail')).toBe(true);
    expect(canExportHairstyle('bob')).toBe(false);
    expect(canExportHairstyle('long-straight')).toBe(false);
    expect(canExportHairstyle('none')).toBe(false);
    expect(canExportHairstyle('inconnue')).toBe(false);
    const set = sampleSet();
    expect(() => encodeHairstyleFile({ name: 'Mon carré', base: 'bob', savedAt: 1, thumbnail: '' }, set)).toThrow(
      /Export bloqué/,
    );
  });

  it('exporte puis réimporte une coiffure dessinée identique au bit près', () => {
    const mts2 = encodeStrands(sampleSet()),
      original = parseEpicStrands(mts2),
      packed = encodeHairstyleFile(
        {
          name: 'Carré wavy d’été',
          base: 'atelier-bob',
          savedAt: 1_767_000_000_000,
          thumbnail: 'data:image/webp;base64,AAAA',
        },
        mts2,
      );
    const decoded = decodeHairstyleFile(packed);
    expect(decoded.meta).toEqual({
      model: 'hair-salon-file-v1',
      name: 'Carré wavy d’été',
      base: 'atelier-bob',
      savedAt: 1_767_000_000_000,
      thumbnail: 'data:image/webp;base64,AAAA',
    });
    // Tampon MTS2 et tableaux relus identiques au bit près.
    expect(sameBits(new Uint8Array(decoded.strands), new Uint8Array(mts2))).toBe(true);
    expect(sameBits(decoded.parsed.starts, original.starts)).toBe(true);
    expect(sameBits(decoded.parsed.points, original.points)).toBe(true);
    expect(sameBits(decoded.parsed.widths!, original.widths!)).toBe(true);
    expect(decoded.parsed.width).toBe(original.width);
  });

  it('refuse un fichier tronqué, falsifié ou portant une base Epic', () => {
    const packed = encodeHairstyleFile({ name: 'Test', base: 'atelier-pixie', savedAt: 1, thumbnail: '' }, sampleSet());
    expect(() => decodeHairstyleFile(packed.slice(0, 10))).toThrow();
    expect(() => decodeHairstyleFile(packed.slice(0, -4))).toThrow(/incomplet/);
    // Modifier le magic.
    const badMagic = packed.slice(0);
    new DataView(badMagic).setUint32(0, 0xdeadbeef, true);
    expect(() => decodeHairstyleFile(badMagic)).toThrow(/\.mlhair/);
    // Forger une base Epic dans les métadonnées.
    const mts2 = new Uint8Array(encodeStrands(sampleSet())),
      fakeMeta = new TextEncoder().encode(
        JSON.stringify({ model: 'hair-salon-file-v1', name: 'X', base: 'bob', savedAt: 1, thumbnail: '' }),
      ),
      forged = new ArrayBuffer(16 + fakeMeta.byteLength + mts2.byteLength),
      view = new DataView(forged);
    view.setUint32(0, HAIR_SALON_FILE.magic, true);
    view.setUint32(4, HAIR_SALON_FILE.version, true);
    view.setUint32(8, fakeMeta.byteLength, true);
    view.setUint32(12, mts2.byteLength, true);
    new Uint8Array(forged).set(fakeMeta, 16);
    new Uint8Array(forged).set(mts2, 16 + fakeMeta.byteLength);
    expect(() => decodeHairstyleFile(forged)).toThrow(/Import refusé/);
  });

  it('fabrique un nom de fichier sûr', () => {
    expect(hairstyleFileName('Carré Français #2 !')).toBe('carre-francais-2.mlhair');
    expect(hairstyleFileName('   ')).toBe('coiffure.mlhair');
  });
});
