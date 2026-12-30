import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SKIN_WRINKLES, SkinWrinkles, parseSkinWrinkles, wrinkleWeights } from '../apps/web-studio/src/skin-wrinkles';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_D = 'd'.repeat(64);

const sampleManifest = () => ({
  model: SKIN_WRINKLES.model,
  geometrySha256: HASH_A,
  colorSha256: HASH_B,
  normalSha256: HASH_C,
  masks: { file: 'skin-wrinkles-masks.123456789abc.bin', sha256: HASH_D, bytes: 256 * 256 * 8, size: 256 },
  textures: {
    cm1: {
      file: 'head_cm1.123456789abc.lossless.webp',
      sha256: HASH_D,
      bytes: 1000,
      width: 2048,
      height: 2048,
      colorSpace: 'srgb',
    },
    cm3: {
      file: 'head_cm3.123456789abc.lossless.webp',
      sha256: HASH_D,
      bytes: 1000,
      width: 2048,
      height: 2048,
      colorSpace: 'srgb',
    },
    wm1: {
      file: 'head_wm1.123456789abc.lossless.webp',
      sha256: HASH_D,
      bytes: 1000,
      width: 2048,
      height: 2048,
      colorSpace: 'linear',
    },
    wm3: {
      file: 'head_wm3.123456789abc.lossless.webp',
      sha256: HASH_D,
      bytes: 1000,
      width: 2048,
      height: 2048,
      colorSpace: 'linear',
    },
  },
});

describe('skin-wrinkles-v1', () => {
  it('rend huit zéros exacts au repos ou sans poids', () => {
    expect([...wrinkleWeights(null)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect([...wrinkleWeights(new Float32Array(16))]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('sépare le clin d’œil gauche et droit, et reste symétrique sur un sourire ou des sourcils levés', () => {
    const winkRight = new Float32Array(16);
    winkRight[2] = 1; // blinkRightOpen
    winkRight[3] = 1; // blinkRightClosed
    const w = wrinkleWeights(winkRight);
    expect(w[0]).toBe(0);
    expect(w[1]).toBeCloseTo(1, 5);
    expect(w[2]).toBe(0);
    expect(w[3]).toBeCloseTo(0.3, 5);

    const smile = new Float32Array(16);
    smile[12] = 1; // softSmile
    smile[14] = 0.5; // softSquint
    const s = wrinkleWeights(smile);
    expect(s[2]).toBeCloseTo(s[3]!, 6);
    expect(s[6]).toBeGreaterThan(0.7);
    expect(s[7]).toBeGreaterThan(0.5);

    const brows = new Float32Array(16);
    brows[11] = 1; // browRaise
    const b = wrinkleWeights(brows);
    expect(b[4]).toBeGreaterThan(0.5);
    expect(b[0]).toBeCloseTo(b[1]!, 6);
  });

  it('borne tous les poids dans [0, 1] même avec plusieurs poses cumulées', () => {
    const extreme = new Float32Array(16).fill(2);
    const out = wrinkleWeights(extreme);
    for (let i = 0; i < 8; i++) {
      expect(out[i]).toBeGreaterThanOrEqual(0);
      expect(out[i]).toBeLessThanOrEqual(1);
    }
  });

  it('valide les empreintes et rejette tout manifeste incompatible ou altéré', () => {
    expect(parseSkinWrinkles(sampleManifest(), HASH_A, HASH_B, HASH_C)).not.toBeNull();
    expect(parseSkinWrinkles(sampleManifest(), HASH_D, HASH_B, HASH_C)).toBeNull();
    expect(parseSkinWrinkles(sampleManifest(), HASH_A, HASH_D, HASH_C)).toBeNull();
    expect(parseSkinWrinkles(sampleManifest(), HASH_A, HASH_B, HASH_D)).toBeNull();
    const badSpace = sampleManifest();
    badSpace.textures.wm1.colorSpace = 'srgb';
    expect(parseSkinWrinkles(badSpace, HASH_A, HASH_B, HASH_C)).toBeNull();
    const badSize = sampleManifest();
    badSize.masks.bytes = 123;
    expect(parseSkinWrinkles(badSize, HASH_A, HASH_B, HASH_C)).toBeNull();
    const badFile = sampleManifest();
    badFile.masks.file = '../evil.bin';
    expect(parseSkinWrinkles(badFile, HASH_A, HASH_B, HASH_C)).toBeNull();
  });
});

describe('skin-wrinkles-v1 : préparation', () => {
  it('rend la cible et le mode de sortie avant la fin de la compilation', async () => {
    const texture = () => new THREE.DataTexture(new Uint8Array(4), 1, 1),
      wrinkles = new SkinWrinkles(new THREE.Mesh(), texture(), texture(), {
        manifest: sampleManifest() as never,
        cm1: texture(),
        cm3: texture(),
        wm1: texture(),
        wm3: texture(),
        maskA: texture(),
        maskB: texture(),
        boxes: [],
      });
    let target: unknown = null,
      outputs: unknown = null,
      finish!: () => void;
    const seen: unknown[] = [];
    const renderer = {
      toneMapping: THREE.AgXToneMapping as THREE.ToneMapping,
      depth: true,
      getRenderTarget: () => target,
      setRenderTarget: (value: unknown) => (target = value),
      getMRT: () => outputs,
      setMRT: (value: unknown) => (outputs = value),
      compileAsync: () => {
        seen.push(target, outputs);
        // Profondeur de la cible, pas celle du canevas : sinon le shader préparé ne sert jamais.
        expect(renderer.depth).toBe(false);
        return new Promise<void>(resolve => (finish = resolve));
      },
    };
    let ready = false;
    const job = wrinkles.compile(renderer as never).then(() => (ready = true));
    expect(seen.every(Boolean)).toBe(true);
    // Une image présentée ici doit partir à l'écran, pas dans la cible des plis.
    expect([target, outputs, renderer.toneMapping]).toEqual([null, null, THREE.AgXToneMapping]);
    expect(renderer.depth).toBe(true);
    await Promise.resolve();
    expect(ready).toBe(false);
    finish();
    await job;
    expect(ready).toBe(true);
    wrinkles.dispose();
  });
});
