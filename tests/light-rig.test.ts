import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import {
  fillDirection,
  keyPanel,
  keySource,
  LIGHTING_PRESETS,
  lightingPreset,
  lightTouch,
  movedDirection,
  normalize,
  onlySources,
  sourceSpread,
  type LightingPreset,
} from '../apps/web-studio/src/lighting';
import { directLightDirection } from '../apps/web-studio/src/liquid-glass';
import { StudioLighting } from '../apps/web-studio/src/studio-lighting';

/** Le vrai éclairage, sans carte graphique : seul le calcul des reflets est remplacé. */
function rig(preset: Parameters<typeof lightingPreset>[0]) {
  const made: { target: { texture: object }; reused: boolean; panels: THREE.Vector3[]; energy: number[] }[] = [],
    base = { texture: { base: preset } },
    lighting = Object.assign(Object.create(StudioLighting.prototype), {
      renderer: {},
      scene: new THREE.Scene(),
      keyLight: new THREE.DirectionalLight(),
      applied: { preset },
      environments: new Map([[preset, base]]),
      directLight: null,
      rig: null,
      movedRig: null,
      movedTarget: null,
      movedStale: false,
      movedAt: -Infinity,
      touch: { softness: 0, fill: 0 },
      touched: false,
      sources: null,
      faceShadow: null,
      illuminant: { value: new THREE.Vector3() },
      backdrop: { value: new THREE.Vector3() },
      flash: 0,
      temporalState: { reset() {} },
      cameraState: { reset() {} },
      hairResolve: [],
      backLight: null,
      present: vi.fn(),
      pmrem: {
        fromScene(scene: THREE.Scene, _s: number, _n: number, _f: number, options: { renderTarget: never }) {
          const target = options.renderTarget ?? { texture: { moved: true } };
          made.push({
            target,
            reused: !!options.renderTarget,
            panels: (scene.userData.panels as THREE.Object3D[]).map(panel => panel.position.clone().normalize()),
            energy: (scene.userData.panels as THREE.Object3D[]).map(
              panel =>
                panel.scale.x ** 2 *
                ((panel.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).emissiveIntensity,
            ),
          });
          return target;
        },
      },
    }) as unknown as Pick<
      StudioLighting,
      'render' | 'renderPaced' | 'setDirectLight' | 'setLightTouch' | 'setSources' | 'lightTouch'
    > & {
      scene: THREE.Scene;
      keyLight: THREE.DirectionalLight;
    };
  lighting.setDirectLight(null);
  lighting.scene.environment = base.texture as never;
  return { lighting, made, base };
}

describe('la source se déplace en entier light-rig-v1', () => {
  it('reconnaît le panneau de la lumière principale, jamais un ciel', () => {
    const found = Object.fromEntries(LIGHTING_PRESETS.map(p => [p.id, keyPanel(p.panels, p.key.direction)]));
    // Ciel couvert : aucune source à déplacer. Plein soleil et heure dorée : le disque, pas le ciel.
    expect(found).toMatchObject({
      overcast: -1,
      sun: 1,
      golden: 1,
      neutral: 1,
      softbox: 0,
      clamshell: 0,
      backlight: 0,
    });
    for (const [id, panel] of Object.entries(found)) if (id !== 'overcast') expect(panel, id).toBeGreaterThanOrEqual(0);
  });
  it('suit la lumière principale en gardant sa place, et ne bouge pas quand elle ne bouge pas', () => {
    for (const { panels, key } of LIGHTING_PRESETS) {
      const panel = panels[Math.max(0, keyPanel(panels, key.direction))]!;
      movedDirection(panel.direction, key.direction, key.direction).forEach((v, k) =>
        expect(v).toBeCloseTo(normalize(panel.direction)[k]!, 10),
      );
      const to = directLightDirection(-60, 30);
      expect(Math.hypot(...movedDirection(panel.direction, key.direction, to))).toBeCloseTo(1, 10);
    }
    movedDirection([-0.55, 0.45, 0.7], [-0.55, 0.45, 0.7], directLightDirection(80, 10)).forEach((v, k) =>
      expect(v).toBeCloseTo(directLightDirection(80, 10)[k]!, 10),
    );
  });
  it('recalcule les reflets une fois par image, dans la même cible, sans toucher aux autres panneaux', () => {
    const { lighting, made } = rig('softbox'),
      fixed = lightingPreset('softbox').panels.slice(1);
    for (const azimuth of [10, 20, 30]) lighting.setDirectLight({ azimuth, elevation: 20 });
    expect(made).toHaveLength(0);
    lighting.render();
    lighting.render();
    expect(made).toHaveLength(1);
    lighting.setDirectLight({ azimuth: 60, elevation: 5 });
    lighting.render();
    expect(made.map(m => m.reused)).toEqual([false, true]);
    expect(made[0]!.target).toBe(made[1]!.target);
    expect(lighting.scene.environment).toBe(made[0]!.target.texture);
    const key = lighting.keyLight.position.clone().normalize();
    expect(made[1]!.panels[0]!.distanceTo(key)).toBeLessThan(1e-6);
    fixed.forEach((panel, i) =>
      expect(made[1]!.panels[i + 1]!.distanceTo(new THREE.Vector3(...normalize(panel.direction)))).toBeLessThan(1e-6),
    );
  });
  it('pendant un glissement, espace les calculs, finit juste, et reste exact pour un export', () => {
    const { lighting, made } = rig('softbox');
    let due = false;
    for (let i = 0; i < 30; i++) {
      lighting.setDirectLight({ azimuth: i, elevation: 20 });
      due = lighting.renderPaced(1000 + (i * 1000) / 60);
    }
    // Une demi-seconde à 60 images : 25 calculs par seconde au plus, dernier déplacement compris.
    expect(made.length).toBeGreaterThan(8);
    expect(made.length).toBeLessThanOrEqual(13);
    for (let i = 30; due && i < 40; i++) due = lighting.renderPaced(1000 + (i * 1000) / 60);
    expect(due).toBe(false);
    const key = () => lighting.keyLight.position.clone().normalize();
    expect(made.at(-1)!.panels[0]!.distanceTo(key())).toBeLessThan(1e-6);
    const before = made.length;
    expect(lighting.renderPaced(5000)).toBe(false);
    expect(made).toHaveLength(before);
    lighting.setDirectLight({ azimuth: 70, elevation: 0 });
    lighting.renderPaced(5100);
    lighting.setDirectLight({ azimuth: 80, elevation: 0 });
    expect(lighting.renderPaced(5101)).toBe(true);
    lighting.render();
    expect(made.at(-1)!.panels[0]!.distanceTo(key())).toBeLessThan(1e-6);
  });
  it('rétablir rend l’environnement du préréglage lui-même', () => {
    const { lighting, made, base } = rig('ringlight');
    lighting.render();
    expect(made).toHaveLength(0);
    lighting.setDirectLight({ azimuth: 40, elevation: 20 });
    lighting.render();
    expect(lighting.scene.environment).not.toBe(base.texture);
    lighting.setDirectLight(null);
    lighting.render();
    expect(lighting.scene.environment).toBe(base.texture);
    expect(made).toHaveLength(1);
  });
  it('ciel couvert : la lumière principale tourne, le ciel reste', () => {
    const { lighting, made, base } = rig('overcast');
    lighting.setDirectLight({ azimuth: 40, elevation: 20 });
    lighting.render();
    expect(made).toHaveLength(0);
    expect(lighting.scene.environment).toBe(base.texture);
  });
});

describe('douceur, débouchage et sources seules (light-touch-v1, light-solo-v1)', () => {
  it('garde l’énergie de la source quand elle change de taille, et rend le préréglage en rétablissant', () => {
    const { lighting, made, base } = rig('softbox'),
      own = lightingPreset('softbox').panels.map(panel => panel.intensity);
    lighting.setLightTouch({ softness: 1, fill: 0 });
    lighting.render();
    lighting.setLightTouch({ softness: -1, fill: 0 });
    lighting.render();
    for (const { energy } of made) energy.forEach((value, i) => expect(value).toBeCloseTo(own[i]!, 9));
    // Repasser par zéro ne change pas de texture ; « Rétablir » rend l'environnement d'origine, sans le recalculer.
    lighting.setLightTouch({ softness: 0, fill: 0 });
    lighting.render();
    expect(lighting.scene.environment).toBe(made[0]!.target.texture);
    const count = made.length;
    lighting.setLightTouch(null);
    lighting.render();
    expect(lighting.scene.environment).toBe(base.texture);
    expect(lighting.lightTouch).toBeNull();
    expect(made).toHaveLength(count);
  });
  it('débouche sous un ciel couvert, qui n’a pas de source à élargir', () => {
    const { lighting, made, base } = rig('overcast');
    lighting.setLightTouch({ softness: 1, fill: 0 });
    lighting.render();
    expect(made).toHaveLength(0);
    expect(lighting.scene.environment).toBe(base.texture);
    lighting.setLightTouch({ softness: 1, fill: 0.5 });
    lighting.render();
    expect(made).toHaveLength(1);
    expect(sourceSpread(lightingPreset('overcast'))).toBe(0.5);
  });
  it('refuse les valeurs hors bornes et pose le débouchage en face de la source', () => {
    expect(lightTouch({ softness: 9, fill: Number.NaN })).toEqual({ softness: 1, fill: 0 });
    expect(lightTouch(null)).toEqual({ softness: 0, fill: 0 });
    for (const { key } of LIGHTING_PRESETS) {
      const [x] = normalize(key.direction),
        fill = fillDirection(key.direction);
      if (Math.abs(x) > 0.05) expect(Math.sign(fill[0])).toBe(-Math.sign(x));
      expect(fill[2]).toBeGreaterThan(0);
    }
    // Source de face : le réflecteur vient sous le menton.
    expect(fillDirection([0, 0.1, 1])[1]).toBeLessThan(-0.5);
  });
  it('sépare les sources : la lumière directe et ses ombres vont avec leur panneau', () => {
    for (const preset of LIGHTING_PRESETS)
      preset.panels.forEach((_, i) => {
        const alone = onlySources(preset, { alone: i }),
          without = onlySources(preset, { without: i });
        preset.panels.forEach((panel, k) =>
          expect(alone.panels[k]!.intensity + without.panels[k]!.intensity).toBe(panel.intensity),
        );
        expect(alone.key.intensity + without.key.intensity).toBe(preset.key.intensity);
        expect(alone.key.intensity > 0).toBe(keySource(preset) === i);
        expect(alone.room.walls).toBe(0);
        expect(without.room).toEqual(preset.room);
      });
  });
  it('éteint la lumière directe d’une source retirée, puis la rend', () => {
    const { lighting, base } = rig('clamshell'),
      full = lightingPreset('clamshell').key.intensity;
    lighting.setSources({ without: 0 });
    expect(lighting.keyLight.intensity).toBe(0);
    lighting.setSources({ alone: 0 });
    expect(lighting.keyLight.intensity).toBe(full);
    lighting.setSources(null);
    lighting.render();
    expect(lighting.keyLight.intensity).toBe(full);
    expect(lighting.scene.environment).toBe(base.texture);
  });
});

it('n’a rien changé aux dix-sept éclairages d’avant le 26 décembre', async () => {
  const added: LightingPreset[] = ['highkey', 'phoneflash', 'sidelight', 'twoneon'],
    kept = LIGHTING_PRESETS.filter(preset => !added.includes(preset.id)),
    bytes = new TextEncoder().encode(JSON.stringify(kept)),
    digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  expect(kept).toHaveLength(17);
  expect(Array.from(digest.slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('')).toBe('fff5e13b3087d71c');
});
