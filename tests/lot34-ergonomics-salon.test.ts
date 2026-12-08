import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FACE_MOTION,
  FACE_MOTION_CHANNELS,
  FACE_TALK,
  FaceMotionDirector,
  SALON_TALK_KEY,
  faceMotionSettings,
  preferredSalonTalk,
  rememberSalonTalk,
  salonTalkEnabled,
  type FaceMotionChannel,
  type FaceMotionInput,
} from '../apps/web-studio/src/face-motion';
import {
  DIRECT_LIGHT_LIMITS,
  LIQUID_GLASS_KEY,
  RIGHT_CLICK_MAX_MOVE_PX,
  RIGHT_CLICK_MAX_MS,
  clampDirectLight,
  clampPopoverPosition,
  directLightDirection,
  directionToDirectLight,
  isBriefRightClick,
  preferredLiquidGlass,
  rememberLiquidGlass,
  shouldUseSolidUi,
} from '../apps/web-studio/src/liquid-glass';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';
import { shortcutAction } from '../apps/web-studio/src/shortcuts';
import { lightingPreset, normalize } from '../apps/web-studio/src/lighting';
import { swatchClass, swatchFinish } from '../apps/web-studio/src/kit';
import { PRODUCTS, type CosmeticProduct } from '../packages/domain/src';

const idx = (channel: FaceMotionChannel) => FACE_MOTION_CHANNELS.indexOf(channel);
const calm: FaceMotionInput = { live: true, intensity: 1, pose: null, holdEyes: false, holdMouth: false };

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('Lot 34 — Discussion au salon muette (face-talk-v1)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('préserve FACE_MOTION et FACE_MOTION_CHANNELS bit à bit et n’altère jamais les anciens harness', () => {
    expect(FACE_MOTION.model).toBe('face-motion-v1');
    expect(FACE_TALK.model).toBe('face-talk-v1');
    expect(FACE_MOTION_CHANNELS).toEqual([
      'blinkLeftOpen',
      'blinkLeftClosed',
      'blinkRightOpen',
      'blinkRightClosed',
      'lookUp',
      'lookDown',
      'lookLeft',
      'lookRight',
      'lipsPress',
      'lipsPout',
      'lipsRub',
      'browRaise',
      'softSmile',
      'breath',
      'softSquint',
      'jawRelax',
    ]);
    // Absent des options = désactivé, zéro écart de poids.
    expect(faceMotionSettings(null)).toEqual({ intensity: 1, eyeSteps: true, lipFinish: true, eyes: 'auto' });
    expect(salonTalkEnabled(faceMotionSettings(null), false)).toBe(false);
    expect(salonTalkEnabled(faceMotionSettings({ salonTalk: true }), true)).toBe(false);
    expect(salonTalkEnabled(faceMotionSettings({ enabled: true, salonTalk: true }), true)).toBe(false);
    expect(salonTalkEnabled(faceMotionSettings({ salonTalk: true }), false)).toBe(true);

    const a = new FaceMotionDirector(13);
    const b = new FaceMotionDirector(13);
    for (let i = 0; i < 600; i++) {
      a.step(1 / 60, calm);
      b.step(1 / 60, { ...calm, salonTalk: false });
    }
    expect(a.weights).toEqual(b.weights);
    expect(a.salonTalkLevel).toBe(0);
    expect(a.salonNod).toBe(0);
  });

  it('anime des phrases silencieuses déterministes au repos avec cycles syllabiques et hochements doux', () => {
    const a = new FaceMotionDirector(19);
    const b = new FaceMotionDirector(19);
    let maxJaw = 0,
      maxPout = 0,
      maxPress = 0,
      maxNod = 0;
    for (let i = 0; i < 600; i++) {
      const wa = a.step(1 / 60, { ...calm, salonTalk: true });
      b.step(1 / 60, { ...calm, salonTalk: true });
      maxJaw = Math.max(maxJaw, wa[idx('jawRelax')]!);
      maxPout = Math.max(maxPout, wa[idx('lipsPout')]!);
      maxPress = Math.max(maxPress, wa[idx('lipsPress')]!);
      maxNod = Math.max(maxNod, Math.abs(a.salonNod));
      for (let c = 0; c < wa.length; c++) {
        expect(wa[c]!).toBeGreaterThanOrEqual(0);
        expect(wa[c]!).toBeLessThanOrEqual(1);
      }
    }
    expect(a.weights).toEqual(b.weights);
    expect(a.salonNod).toBe(b.salonNod);
    expect(maxJaw).toBeGreaterThan(0.25);
    expect(maxPout).toBeGreaterThan(0.12);
    expect(maxPress).toBeGreaterThan(0.08);
    expect(maxNod).toBeGreaterThan(0.004);
    expect(maxNod).toBeLessThanOrEqual(FACE_TALK.maxNodRad + 1e-6);
  });

  it('coupe immédiatement la parole sur holdMouth, live:false ou rest() pour stabiliser les lèvres', () => {
    const director = new FaceMotionDirector(23);
    for (let i = 0; i < 120; i++) director.step(1 / 60, { ...calm, salonTalk: true });
    expect(director.salonTalkLevel).toBeGreaterThan(0.8);

    // Approche du pinceau sur la bouche : estompe rapide vers 0.
    for (let i = 0; i < 20; i++) director.step(1 / 60, { ...calm, salonTalk: true, holdMouth: true });
    expect(director.salonTalkLevel).toBe(0);
    expect(director.salonNod).toBe(0);
    expect(director.weights[idx('lipsPout')]).toBe(0);
    expect(director.weights[idx('lipsPress')]).toBe(0);

    // Reprise puis coupure live:false.
    for (let i = 0; i < 90; i++) director.step(1 / 60, { ...calm, salonTalk: true });
    expect(director.salonTalkLevel).toBeGreaterThan(0.7);
    for (let i = 0; i < 25; i++) director.step(1 / 60, { ...calm, live: false, salonTalk: true });
    expect(director.salonTalkLevel).toBe(0);
    expect(director.salonNod).toBe(0);

    // rest() remet tout à 0 exact.
    for (let i = 0; i < 90; i++) director.step(1 / 60, { ...calm, salonTalk: true });
    director.rest();
    expect(director.salonTalkLevel).toBe(0);
    expect(director.salonNod).toBe(0);
    expect(director.weights.every(v => v === 0)).toBe(true);
  });

  it('persiste makeup-lab.salon-talk.v1 avec tolérance au stockage bloqué', () => {
    const store = memoryStorage();
    vi.stubGlobal('localStorage', store);
    expect(preferredSalonTalk()).toBe(true);
    rememberSalonTalk(false);
    expect(store.map.get(SALON_TALK_KEY)).toBe('false');
    expect(preferredSalonTalk()).toBe(false);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(preferredSalonTalk()).toBe(true);
    expect(() => rememberSalonTalk(false)).not.toThrow();
  });
});

describe('Lot 34 — Clic droit pinceau & clamping viewport', () => {
  it('distingue un clic droit bref d’un clic droit + glisser (panoramique OrbitControls préservé)', () => {
    expect(RIGHT_CLICK_MAX_MOVE_PX).toBe(5);
    expect(RIGHT_CLICK_MAX_MS).toBe(350);

    // Clic bref sans glisser -> ouvre le popover pinceau.
    expect(isBriefRightClick({ x: 300, y: 200, time: 1000 }, { x: 302, y: 202, time: 1120 })).toBe(true);
    expect(isBriefRightClick({ x: 300, y: 200, time: 1000 }, { x: 300, y: 200, time: 1000 })).toBe(true);

    // Glisser >= 5 px -> pan OrbitControls, ne pas ouvrir le popover.
    expect(isBriefRightClick({ x: 300, y: 200, time: 1000 }, { x: 305, y: 200, time: 1080 })).toBe(false);
    expect(isBriefRightClick({ x: 300, y: 200, time: 1000 }, { x: 303, y: 204, time: 1050 })).toBe(false);

    // Appui long >= 350 ms -> ne pas ouvrir le popover.
    expect(isBriefRightClick({ x: 300, y: 200, time: 1000 }, { x: 300, y: 200, time: 1350 })).toBe(false);
    expect(isBriefRightClick(null, { x: 300, y: 200, time: 1100 })).toBe(false);
  });

  it('recale le popover pinceau dans les bornes du viewport', () => {
    expect(clampPopoverPosition(1200, 760, 288, 410, 1280, 800, 12)).toEqual({ left: 980, top: 378 });
    expect(clampPopoverPosition(-40, -10, 288, 410, 1280, 800, 12)).toEqual({ left: 12, top: 12 });
    expect(clampPopoverPosition(400, 200, 288, 410, 1280, 800, 12)).toEqual({ left: 400, top: 200 });
  });
});

describe('Lot 34 — Miroir de loge, Liquid Glass, STORAGE_KEYS, raccourcis & nuanciers vivants', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('enregistre les clés dans STORAGE_KEYS et gère le mode opaque / prefers-reduced-transparency', () => {
    expect(STORAGE_KEYS[LIQUID_GLASS_KEY]).toEqual({ owner: 'liquid-glass.ts', kind: 'preference' });
    expect(STORAGE_KEYS[SALON_TALK_KEY]).toEqual({ owner: 'face-motion.ts', kind: 'preference' });

    const store = memoryStorage();
    vi.stubGlobal('localStorage', store);
    expect(preferredLiquidGlass()).toBe('glass');
    rememberLiquidGlass('solid');
    expect(store.map.get(LIQUID_GLASS_KEY)).toBe('solid');
    expect(preferredLiquidGlass()).toBe('solid');

    expect(shouldUseSolidUi('glass', false)).toBe(false);
    expect(shouldUseSolidUi('solid', false)).toBe(true);
    expect(shouldUseSolidUi('glass', true)).toBe(false);
  });

  it('associe H au Miroir de loge, L à la Lumière directe et garde ? pour l’aide', () => {
    const key = (k: string) => shortcutAction({ key: k, code: '', metaKey: false, ctrlKey: false, altKey: false });
    expect(key('h')).toEqual({ type: 'mirror' });
    expect(key('H')).toEqual({ type: 'mirror' });
    expect(key('l')).toEqual({ type: 'directLight' });
    expect(key('L')).toEqual({ type: 'directLight' });
    expect(key('?')).toEqual({ type: 'help' });
  });

  it('classe les pastilles du nuancier selon le fini matière (mat, satin, gloss, paillettes)', () => {
    const base = PRODUCTS[0]!;
    const matte: CosmeticProduct = {
      ...base,
      family: 'powder',
      parameters: { ...base.parameters, roughness: 0.82, specular: 0.15 },
    };
    const satin: CosmeticProduct = {
      ...base,
      family: 'cream',
      parameters: { ...base.parameters, roughness: 0.42, specular: 0.35 },
    };
    const gloss: CosmeticProduct = {
      ...base,
      family: 'gloss',
      parameters: { ...base.parameters, roughness: 0.1, specular: 0.9 },
    };
    const glitter: CosmeticProduct = {
      ...satin,
      fx: { model: 'makeup-fx-v1', glitter: { model: 'glitter-brdf-v2', density: 0.4, sizeMm: 0.2 } },
    };

    expect(swatchFinish(matte)).toBe('matte');
    expect(swatchFinish(satin)).toBe('satin');
    expect(swatchFinish(gloss)).toBe('gloss');
    expect(swatchFinish(glitter)).toBe('glitter');
    expect(swatchClass('collection-swatch', glitter)).toContain('swatch-finish-glitter');
  });
});

describe('Lot 34 — Lumière directe (azimut / élévation & réinitialisation)', () => {
  it('calcule une direction unitaire exacte, borne les angles et retrouve les préréglages', () => {
    const front = directLightDirection(0, 0);
    expect(front[0]).toBeCloseTo(0, 6);
    expect(front[1]).toBeCloseTo(0, 6);
    expect(front[2]).toBeCloseTo(1, 6);

    const side = directLightDirection(90, 0);
    expect(side[0]).toBeCloseTo(1, 6);
    expect(side[1]).toBeCloseTo(0, 6);
    expect(side[2]).toBeCloseTo(0, 6);

    const high = directLightDirection(0, 45);
    expect(Math.hypot(...high)).toBeCloseTo(1, 6);
    expect(high[1]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(high[2]).toBeCloseTo(Math.SQRT1_2, 6);

    expect(clampDirectLight({ azimuth: 999, elevation: -999 })).toEqual({
      azimuth: DIRECT_LIGHT_LIMITS.azimuth.max,
      elevation: DIRECT_LIGHT_LIMITS.elevation.min,
    });
    expect(clampDirectLight({ azimuth: Number.NaN, elevation: Number.NaN })).toEqual({ azimuth: 0, elevation: 20 });

    // Aller-retour exact sur un préréglage studio (et réinitialisation vers sa direction).
    const preset = lightingPreset('neutral');
    const expected = normalize(preset.key.direction);
    const angles = directionToDirectLight(preset.key.direction);
    const restored = directLightDirection(angles.azimuth, angles.elevation);
    expect(restored[0]).toBeCloseTo(expected[0], 2);
    expect(restored[1]).toBeCloseTo(expected[1], 2);
    expect(restored[2]).toBeCloseTo(expected[2], 2);
  });
});
