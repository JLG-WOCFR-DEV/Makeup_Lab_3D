import { expect, it } from 'vitest';
import { LIGHTING_GUIDE } from '../apps/web-studio/src/lighting-guide';
import { environmentScene } from '../apps/web-studio/src/studio-lighting';
import {
  LIGHTING_PRESETS,
  defaultLighting,
  illuminantMultiplier,
  kelvinToLinearRGB,
  lightingPreset,
  lightingSettings,
  normalize,
} from '../apps/web-studio/src/lighting';

const luminance = ([r, g, b]: number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;

it('éclaircit le préréglage ring light sans écraser la correction d’exposition de l’utilisateur', () => {
  expect(lightingPreset('ringlight').exposureEV).toBe(0.6);
  expect(lightingSettings({ lighting: 'ringlight', exposureEV: -0.3 }).exposureEV).toBe(-0.3);
  expect(defaultLighting('ringlight').exposureEV).toBe(0);
  expect(lightingPreset('softbox').exposureEV).toBe(0);
});

it('donne un blanc neutre à 6504 K et une luminance constante pour toute température', () => {
  for (const v of kelvinToLinearRGB(6504)) expect(v).toBeCloseTo(1, 6);
  for (let k = 2000; k <= 10000; k += 250) {
    const rgb = kelvinToLinearRGB(k);
    expect(luminance(rgb)).toBeCloseTo(1, 9);
    expect(Math.min(...rgb)).toBeGreaterThanOrEqual(0);
    expect(luminance(illuminantMultiplier(k))).toBeCloseTo(1, 9);
  }
});

it('réchauffe sous 6500 K, refroidit au-dessus, et l’adaptation atténue la teinte sans l’inverser', () => {
  const warm = kelvinToLinearRGB(2900),
    cool = kelvinToLinearRGB(9000);
  expect(warm[0]).toBeGreaterThan(warm[2]);
  expect(cool[2]).toBeGreaterThan(cool[0]);
  const adapted = illuminantMultiplier(2900),
    physical = illuminantMultiplier(2900, 0);
  expect(adapted[0] / adapted[2]).toBeGreaterThan(1);
  expect(adapted[0] / adapted[2]).toBeLessThan(physical[0] / physical[2]);
  for (const [a, b] of physical.map((v, i) => [v, warm[i]!])) expect(a).toBeCloseTo(b!, 9);
  // Monotone : chaque pas vers le chaud augmente le rapport rouge/bleu.
  let previous = Infinity;
  for (let k = 2000; k <= 10000; k += 500) {
    const [r, , b] = kelvinToLinearRGB(k);
    expect(r / b).toBeLessThan(previous);
    previous = r / b;
  }
});

it('garde des presets valides et des réglages par défaut compatibles avec les anciens harness', () => {
  expect(new Set(LIGHTING_PRESETS.map(p => p.id)).size).toBe(LIGHTING_PRESETS.length);
  for (const preset of LIGHTING_PRESETS) {
    expect(preset.kelvin).toBeGreaterThanOrEqual(2000);
    expect(preset.kelvin).toBeLessThanOrEqual(10000);
    expect(Math.hypot(...normalize(preset.key.direction))).toBeCloseTo(1, 12);
    const scene = environmentScene(preset);
    let emitters = 0;
    scene.traverse(object => {
      if ((object as { isMesh?: boolean }).isMesh) emitters++;
    });
    expect(emitters).toBeGreaterThanOrEqual(preset.panels.length + 2);
  }
  expect(lightingSettings({ lighting: 'raking' })).toEqual({ ...defaultLighting('raking') });
  expect(
    lightingSettings({
      lighting: 'vanity',
      kelvin: 3300,
      exposureEV: 0.5,
      toneMapping: 'agx',
      ambientOcclusion: false,
    }),
  ).toEqual({ preset: 'vanity', kelvin: 3300, exposureEV: 0.5, toneMapping: 'agx', ambientOcclusion: false });
});

it('propose la ring light par défaut, puis va du plus pratique au plus stylisé', () => {
  expect(defaultLighting().preset).toBe('ringlight');
  expect(LIGHTING_PRESETS.map(p => p.id)).toEqual([
    'ringlight',
    'neutral',
    'softbox',
    'highkey',
    'daylight',
    'clamshell',
    'vanity',
    'overcast',
    'office',
    'phoneflash',
    'raking',
    'sidelight',
    'butterfly',
    'sun',
    'rembrandt',
    'golden',
    'evening',
    'twoneon',
    'stage',
    'backlight',
    'clubuv',
  ]);
  // Le réordonnancement ne change aucune définition.
  expect(lightingPreset('ringlight').exposureEV).toBe(0.6);
  expect(lightingPreset('softbox').kelvin).toBe(5500);
});

it('garde les huit ambiances historiques sans gélatine, avec les formes de source des nouvelles', () => {
  for (const id of ['softbox', 'raking', 'neutral', 'daylight', 'office', 'vanity', 'ringlight', 'evening'] as const)
    expect(lightingPreset(id).key.tint).toBeUndefined();
  const geometries = (id: string) => {
    const types: string[] = [];
    environmentScene(LIGHTING_PRESETS.find(p => p.id === id)!).traverse(object => {
      const mesh = object as { isMesh?: boolean; geometry?: { type: string } };
      if (mesh.isMesh) types.push(mesh.geometry!.type);
    });
    return types;
  };
  expect(geometries('butterfly')).toContain('RingGeometry');
  expect(geometries('sun')).toContain('CircleGeometry');
  // Le soleil et la clé partagent leur direction, pour que reflet et ombre coïncident.
  for (const id of ['sun', 'golden', 'butterfly', 'rembrandt']) {
    const preset = LIGHTING_PRESETS.find(p => p.id === id)!;
    const main = preset.panels.reduce((a, b) => (b.intensity > a.intensity ? b : a));
    expect(normalize(main.direction)).toEqual(normalize(preset.key.direction));
  }
});

it('ajoute un contre-jour de lookdev des cheveux : clé derrière la tête, sur la bande la plus forte', () => {
  const backlight = lightingPreset('backlight'),
    main = backlight.panels.reduce((a, b) => (b.intensity > a.intensity ? b : a));
  expect(normalize(main.direction)).toEqual(normalize(backlight.key.direction));
  expect(backlight.key.direction[2]).toBeLessThan(0);
  expect(backlight.panels.filter(panel => panel.direction[2] < 0)).toHaveLength(2);
  expect(backlight.key.tint).toBeUndefined();
});

it('décrit chaque source du guide, dans l’ordre des panneaux, avec quoi regarder', () => {
  for (const preset of LIGHTING_PRESETS) {
    const { sources } = LIGHTING_GUIDE[preset.id];
    expect(sources, preset.id).toHaveLength(preset.panels.length);
    for (const source of sources) expect(source.watch.length).toBeGreaterThan(10);
  }
});
