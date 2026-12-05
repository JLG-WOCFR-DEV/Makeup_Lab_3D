import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  STUDIO_GLASS,
  glassFootprintContains,
  glassUniformData,
  type GlassIsland,
} from '../apps/web-studio/src/studio-glass-model';
import { STUDIO_GLASS_MODEL } from '../apps/web-studio/src/studio-glass-preference';

const rust = readFileSync('crates/makeup-render/src/glass/mod.rs', 'utf8');
const wgsl = readFileSync('crates/makeup-render/src/glass/glass.wgsl', 'utf8');
const tsl = readFileSync('apps/web-studio/src/studio-glass.ts', 'utf8');
const rustNumber = (field: string) => Number(new RegExp(`${field}:\\s*([-\\d.]+)`).exec(rust)?.[1]);

const capsule: GlassIsland = { x: 100, y: 700, width: 320, height: 56, radius: 28, kind: 1, opacity: 1, press: 0 };
const rail: GlassIsland = { x: 14, y: 120, width: 60, height: 600, radius: 30, kind: 1, opacity: 1, press: 0 };

describe('studio-glass-v1 (lot 40c), miroir du modèle natif', () => {
  it('reprend les constantes optiques et le ressort de crates/makeup-render', () => {
    expect(STUDIO_GLASS_MODEL).toBe(rust.match(/STUDIO_GLASS_MODEL: &str = "([^"]+)"/)?.[1]);
    const o = STUDIO_GLASS.optics;
    expect(o.refraction).toBe(rustNumber('refraction_px'));
    expect(o.bevel).toBe(rustNumber('bevel_px'));
    expect(o.magnify).toBe(rustNumber('magnify'));
    expect(o.chroma).toBe(rustNumber('chroma'));
    expect(o.blur).toBe(rustNumber('blur_px'));
    expect(o.specular).toBe(rustNumber('specular'));
    expect(o.shadow).toBe(rustNumber('shadow'));
    expect(o.rim).toBe(rustNumber('rim_px'));
    expect(STUDIO_GLASS.maxShapes).toBe(Number(rust.match(/MAX_GLASS_SHAPES: usize = (\d+)/)?.[1]));
    expect(STUDIO_GLASS.uniformBytes).toBe(Number(rust.match(/SIZE_BYTES: usize = (\d+)/)?.[1]));
    expect(rust).toContain('light: [-0.55, -0.83, 5.0 * s, 9.0 * s]');
    expect(readFileSync('apps/desktop-gpui/src/layout.rs', 'utf8')).toContain(
      `scaled(scale * ${STUDIO_GLASS.opticsScale})`,
    );
  });

  it('porte en TSL les mêmes formules que glass.wgsl', () => {
    // Constantes littérales de l'optique : chacune présente dans les deux sources.
    for (const literal of ['2.39996323', '0.75', '0.025', '0.3', '0.6', '0.35', '1e-5', '1e-6'])
      for (const source of [wgsl, tsl]) expect(source, literal).toContain(literal);
    // L'image de base vient d'un textureLoad (copie exacte) ; une forme se rejette par sa boîte (sans ombre sur le web).
    expect(tsl).toContain('textureLoad(scene');
    expect(tsl).toContain('box.x.max(box.y).lessThanEqual(1)');
  });

  it('empaquette le bloc uniforme de 560 octets comme layout.rs', () => {
    const scale = 2,
      data = glassUniformData([capsule, rail], 2880, 1800, scale);
    expect(data.byteLength).toBe(560);
    expect(Array.from(data.subarray(0, 4))).toEqual([2880, 1800, 2, 1]);
    expect(Array.from(data.subarray(4, 8)).map(v => +v.toFixed(5))).toEqual([-0.55, -0.83, 10, 18]);
    const f = scale * STUDIO_GLASS.opticsScale;
    const shape = Array.from(data.subarray(12, 28)).map(v => +v.toFixed(4));
    expect(shape).toEqual(
      [520, 1456, 320, 56, 56, 1, 1, 0, 9 * f, 14 * f, 1.035, 0.18, 3.5 * f, 0.38, 0.28, 1.6 * f].map(
        v => +Math.fround(v).toFixed(4),
      ),
    );
    // Au-delà de huit îlots, les suivants sont ignorés.
    expect(glassUniformData(Array(12).fill(capsule), 100, 100, 1)[2]).toBe(8);
  });

  it("borne l'empreinte : forme et portée de l'ombre, rien quand la passe est désactivée", () => {
    const data = glassUniformData([capsule], 1440, 900, 1);
    const reach = 5 + 2 * 9 + 2;
    expect(glassFootprintContains(data, 260, 728)).toBe(true);
    expect(glassFootprintContains(data, 100 - reach, 728)).toBe(true);
    expect(glassFootprintContains(data, 100 - reach - 2, 728)).toBe(false);
    expect(glassFootprintContains(data, 700, 100)).toBe(false);
    const hidden = glassUniformData([{ ...capsule, opacity: 0 }], 1440, 900, 1);
    expect(glassFootprintContains(hidden, 260, 728)).toBe(false);
    const off = glassUniformData([capsule], 1440, 900, 1);
    off[3] = 0;
    expect(glassFootprintContains(off, 260, 728)).toBe(false);
  });
});
