import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float, uniform, uv, vec2 } from 'three/tsl';
import { LIVE_BRUSH, LiveBrush } from '../apps/web-studio/src/live-brush';
import {
  LASH_SHADOW,
  LIP_MICROFOLD,
  sebumPowderMatte,
  SKIN_SEBUM,
  SKIN_SEBUM_V2,
  SkinNodeMaterial,
  applySkinShading,
  lashShadowMaskAt,
  lipMicrofoldMaskAt,
  tZoneSebumMaskAt,
} from '../apps/web-studio/src/skin-shading';
import {
  EYE_COLORS,
  eyeColorUniformState,
  resolveEyeColors,
  setEyeColor,
  setEyeColors,
} from '../apps/web-studio/src/eye-color';
import { eyeMeshSide } from '../apps/web-studio/src/eye-shading';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';
import { isAdvancedDial, simpleDialConfig } from '../apps/web-studio/src/render-detail';
import {
  preferredEyeColorRight,
  preferredLashShadow,
  preferredLipMicrofold,
  preferredSkinSebum,
  rememberEyeColorRight,
  rememberLashShadow,
  rememberLipMicrofold,
  rememberSkinSebum,
} from '../apps/web-studio/src/render-preferences';

function makeCursor(x: number, y: number, z: number, radius = 0.4) {
  const cursor = new THREE.Mesh();
  cursor.matrix.makeScale(radius, radius, 1);
  cursor.matrix.setPosition(x, y, z);
  cursor.visible = true;
  return cursor;
}

describe('Lot 33 · LiveBrush v2 (déformation souple et teintage pointe)', () => {
  it('comprime la touffe selon la pression, fléchit à l’opposé de la vitesse et revient exactement au repos', () => {
    const brush = new LiveBrush();
    const camera = new THREE.PerspectiveCamera();
    brush.setBrush('powder');
    const model = brush.root.children[0]!;
    const restY = model.position.y;

    // Pression active : la touffe se comprime (la virole s'avance vers la peau).
    brush.setInteraction(0.8, true, 0.25);
    expect(brush.dynamics.pressure).toBeGreaterThan(0.75);
    expect(model.position.y).toBeGreaterThan(restY);

    // Déplacement vers +X puis -X : la flexion s'oppose au sens du tracé.
    const c0 = makeCursor(0, 0, 0);
    const c1 = makeCursor(0.5, 0, 0);
    brush.place(c0, camera, 100);
    brush.place(c1, camera, 116);
    const bendRight = { x: brush.dynamics.bendX, z: brush.dynamics.bendZ };
    const magRight = Math.hypot(bendRight.x, bendRight.z);
    expect(magRight).toBeGreaterThan(0.05);
    expect(magRight).toBeLessThanOrEqual(1 + 1e-6);

    // Inversion du tracé : flexion opposée.
    brush.resetDynamics();
    brush.setInteraction(0.8, true, 0);
    brush.place(c1, camera, 200);
    brush.place(c0, camera, 216);
    const bendLeft = { x: brush.dynamics.bendX, z: brush.dynamics.bendZ };
    expect(bendRight.x * bendLeft.x + bendRight.z * bendLeft.z).toBeLessThan(0);

    // Relâchement et amortissement : retour exact à 0 et position de repos.
    brush.setInteraction(0, false, 1 / 60);
    for (let i = 0; i < 60; i++) brush.relax(0.05);
    expect(brush.isSettling).toBe(false);
    expect(brush.dynamics.pressure).toBe(0);
    expect(brush.dynamics.bendX).toBe(0);
    expect(brush.dynamics.bendZ).toBe(0);
    expect(model.position.y).toBeCloseTo(restY, 6);
    expect(LIVE_BRUSH.model).toBe('live-brush-v2');
    brush.dispose();
  });

  it('teinte progressivement la pointe selon la couleur optique et la charge, et la nettoie à vide', () => {
    const brush = new LiveBrush();
    brush.setBrush('angled');
    brush.setAppearance([0.72, 0.14, 0.22], 0.65);
    expect(brush.dynamics.charge).toBeCloseTo(0.65, 5);
    expect(brush.dynamics.tint[0]).toBeCloseTo(0.72, 4);
    expect(brush.dynamics.tint[1]).toBeCloseTo(0.14, 4);
    expect(brush.dynamics.tint[2]).toBeCloseTo(0.22, 4);

    // Charge saturée et charge vide / effaceur.
    brush.setAppearance([0.1, 0.2, 0.3], 2.5);
    expect(brush.dynamics.charge).toBe(1);
    brush.setAppearance([0.1, 0.2, 0.3], 0);
    expect(brush.dynamics.charge).toBe(0);
    expect(brush.dynamics.tint).toEqual([1, 1, 1]);

    // Vérifie la présence du matériau nodal TSL sur les fibres tout en préservant l'opacité transparente.
    let foundNodeFibers = false;
    brush.root.traverse(object => {
      if (object instanceof THREE.InstancedMesh && object.material instanceof THREE.MeshStandardNodeMaterial) {
        foundNodeFibers = true;
        expect(object.material.positionNode).not.toBeNull();
        expect(object.material.colorNode).not.toBeNull();
        expect(object.material.transparent).toBe(true);
        expect(object.material.opacity).toBeLessThan(0.5);
        expect(object.material.depthWrite).toBe(false);
      }
    });
    expect(foundNodeFibers).toBe(true);
    brush.dispose();
  });
});

describe('Lot 33 · lip-microfold-v1, skin-sebum-v1 et lash-shadow-v1 (procédural, 0 texture/attribut)', () => {
  it('commute par uniforme sans recompilation, neutre (0) par défaut, sans attribut ni texture ajoutée', () => {
    const material = new SkinNodeMaterial();
    expect(LIP_MICROFOLD.model).toBe('lip-microfold-v1');
    expect(SKIN_SEBUM.model).toBe('skin-sebum-v1');
    expect(LASH_SHADOW.model).toBe('lash-shadow-v1');

    const lipU = material.lipMicrofoldNode as unknown as { value: number };
    const sebumU = material.skinSebumNode as unknown as { value: number };
    const lashU = material.lashShadowNode as unknown as { value: number };
    expect([lipU.value, sebumU.value, lashU.value]).toEqual([0, 0, 0]);

    material.setLipMicrofold(LIP_MICROFOLD.model);
    material.setSkinSebum(SKIN_SEBUM.model);
    material.setLashShadow(LASH_SHADOW.model);
    expect([lipU.value, sebumU.value, lashU.value]).toEqual([1, 1, 1]);

    // skin-sebum-v2 : même brillance, seule la réponse à la poudre change ; v1 garde la sienne.
    const reachU = material.skinSebumReachNode as unknown as { value: number };
    expect([sebumU.value, reachU.value]).toEqual([1, 0]);
    material.setSkinSebum(SKIN_SEBUM_V2.model);
    expect([sebumU.value, reachU.value]).toEqual([1, 1]);

    material.setLipMicrofold('off');
    material.setSkinSebum('off');
    material.setLashShadow('off');
    expect([lipU.value, sebumU.value, lashU.value]).toEqual([0, 0, 0]);

    // applySkinShading câblé avec le contexte macro n'ajoute aucune texture au matériau ni aucun attribut.
    const normalTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const surfaceTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const geometry = new THREE.PlaneGeometry(1, 1);
    const initialAttrs = Object.keys(geometry.attributes).sort();
    material.skinBaseAoNode = float(1);
    applySkinShading(material, normalTex, surfaceTex, uniform(new THREE.Vector2(1, -1)), float(1), float(1), {
      poreFill: float(0),
      powder: float(0),
      cover: float(0),
      canonicalUV: vec2(uv().x, uv().y),
      edgeWeight: float(1),
      gloss: float(0),
      roughness: float(0.6),
      specularIntensity: float(1),
    });
    expect(Object.keys(geometry.attributes).sort()).toEqual(initialAttrs);
    expect(material.roughnessNode).not.toBeNull();
    expect(material.specularIntensityNode).not.toBeNull();
    expect(material.aoNode).not.toBeNull();
    normalTex.dispose();
    surfaceTex.dispose();
    geometry.dispose();
    material.dispose();
  });

  it('cible exactement les lèvres, la zone T (front/nez/menton) et la paupière supérieure', () => {
    // Plis labiaux : forts sur les lèvres, nuls sur joue et front.
    expect(lipMicrofoldMaskAt(0.5, 0.325)).toBeGreaterThan(0.8);
    expect(lipMicrofoldMaskAt(0.5, 0.285)).toBeGreaterThan(0.8);
    expect(lipMicrofoldMaskAt(0.28, 0.54)).toBe(0);
    expect(lipMicrofoldMaskAt(0.5, 0.8)).toBe(0);

    // Sébum zone T : actif sur front, arête/pointe du nez et menton, très faible sur joue externe.
    expect(tZoneSebumMaskAt(0.5, 0.785)).toBeGreaterThan(0.8);
    expect(tZoneSebumMaskAt(0.5, 0.54)).toBeGreaterThan(0.95);
    expect(tZoneSebumMaskAt(0.5, 0.455)).toBeGreaterThan(0.9);
    expect(tZoneSebumMaskAt(0.5, 0.155)).toBeGreaterThan(0.75);
    expect(tZoneSebumMaskAt(0.22, 0.52)).toBeLessThan(0.05);

    // Ombre des cils : symétrique sur les deux paupières supérieures, plus forte côté externe, nulle ailleurs.
    const rightCenter = lashShadowMaskAt(0.35, 0.648);
    const leftCenter = lashShadowMaskAt(0.65, 0.648);
    expect(rightCenter).toBeGreaterThan(0.15);
    expect(leftCenter).toBeCloseTo(rightCenter, 5);
    expect(lashShadowMaskAt(0.31, 0.642)).toBeGreaterThan(lashShadowMaskAt(0.39, 0.642));
    expect(lashShadowMaskAt(0.5, 0.82)).toBe(0);
    expect(lashShadowMaskAt(0.5, 0.31)).toBe(0);
  });
});

describe('Lot 33 · Hétérochromie et registre des préférences', () => {
  it('supporte une teinte indépendante gauche/droite tout en gardant la rétrocompatibilité teinte unique', () => {
    setEyeColor('green');
    const same = eyeColorUniformState();
    expect(same.left.color).toBe(same.right.color);
    expect(same.left.amount).toBe(1);
    expect(same.right.amount).toBe(1);

    setEyeColors('blue', 'hazel');
    const hetero = eyeColorUniformState();
    expect(hetero.left.color).not.toBe(hetero.right.color);
    expect(hetero.left.amount).toBe(1);
    expect(hetero.right.amount).toBe(1);

    // Mode natif sur un seul œil.
    setEyeColors('native', 'brown');
    const mixedNative = eyeColorUniformState();
    expect(mixedNative.left.amount).toBe(0);
    expect(mixedNative.right.amount).toBe(1);

    // Résolution et rétrocompatibilité.
    expect(resolveEyeColors('green', null)).toEqual({ left: 'green', right: 'green', heterochromia: false });
    expect(resolveEyeColors('green', undefined)).toEqual({ left: 'green', right: 'green', heterochromia: false });
    expect(resolveEyeColors('green', 'blue')).toEqual({ left: 'green', right: 'blue', heterochromia: true });
    expect(resolveEyeColors(undefined, undefined)).toEqual({ left: 'blue', right: 'blue', heterochromia: false });

    // Remise en bleu par défaut.
    setEyeColor(EYE_COLORS[0].id);

    // Identification anatomique des globes (+X = gauche, -X = droite).
    const leftGeo = new THREE.SphereGeometry(0.1, 8, 8).translate(0.032, 1.6, 0.08);
    const rightGeo = new THREE.SphereGeometry(0.1, 8, 8).translate(-0.032, 1.6, 0.08);
    expect(eyeMeshSide(new THREE.Mesh(leftGeo))).toBe('left');
    expect(eyeMeshSide(new THREE.Mesh(rightGeo))).toBe('right');
    leftGeo.dispose();
    rightGeo.dispose();
  });

  it('skin-sebum-v2 : une poudre transparente éteint la brillance, sans poudre rien ne change', () => {
    const { model: v1, ...before } = SKIN_SEBUM,
      { model: v2, powderReach: _, ...after } = SKIN_SEBUM_V2;
    expect(after).toEqual(before);
    for (const model of [v1, v2]) expect(sebumPowderMatte(model, 0)).toBe(0);
    expect(sebumPowderMatte(v1, 0.05)).toBeCloseTo(0.05, 12);
    expect(sebumPowderMatte(v2, 0.05)).toBeGreaterThan(0.8);
    expect(sebumPowderMatte(v2, 1)).toBeCloseTo(1, 12);
  });

  it('inscrit les clés dans storage-keys.ts, garde les options neutres par défaut et classe les réglages Avancés', () => {
    for (const key of [
      'makeup-lab.eye-color-right.v1',
      'makeup-lab.lip-microfold.v1',
      'makeup-lab.skin-sebum.v1',
      'makeup-lab.lash-shadow.v1',
    ] as const) {
      expect(STORAGE_KEYS[key]).toEqual({ owner: 'render-preferences.ts', kind: 'preference' });
    }
    expect(isAdvancedDial('Peau.Plis des lèvres dynamiques')).toBe(true);
    expect(isAdvancedDial('Peau.Sébum zone T et matification')).toBe(true);
    expect(isAdvancedDial('Yeux.Ombre douce des cils')).toBe(true);
    expect(isAdvancedDial('Yeux.Hétérochromie')).toBe(false);
    expect(isAdvancedDial('Yeux.Œil droit')).toBe(false);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    try {
      expect(preferredLipMicrofold()).toBe('off');
      expect(preferredSkinSebum()).toBe('off');
      expect(preferredLashShadow()).toBe('off');
      expect(preferredEyeColorRight()).toBeNull();

      rememberLipMicrofold(LIP_MICROFOLD.model);
      rememberSkinSebum(SKIN_SEBUM.model);
      rememberLashShadow(LASH_SHADOW.model);
      rememberEyeColorRight('green');
      expect(preferredLipMicrofold()).toBe(LIP_MICROFOLD.model);
      expect(preferredSkinSebum()).toBe(SKIN_SEBUM.model);
      expect(preferredLashShadow()).toBe(LASH_SHADOW.model);
      expect(preferredEyeColorRight()).toBe('green');

      rememberSkinSebum(SKIN_SEBUM_V2.model);
      expect(preferredSkinSebum()).toBe(SKIN_SEBUM_V2.model);

      rememberEyeColorRight(null);
      expect(preferredEyeColorRight()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('conserve Yeux (Couleur, Hétérochromie, Œil droit) en mode Simple et masque les options avancées', () => {
    const full = {
      Yeux: {
        Couleur: { type: 'select', options: [], default: 'blue' },
        Hétérochromie: true,
        'Œil droit': { type: 'select', options: [], default: 'green' },
        'Cornée et larmes': true,
        'Ménisque lacrymal': true,
        'Ombre douce des cils': false,
      },
    };
    const filtered = simpleDialConfig(full) as { Yeux?: Record<string, unknown> };
    expect(Object.keys(filtered.Yeux ?? {})).toEqual(['Couleur', 'Hétérochromie', 'Œil droit']);

    const brush = new LiveBrush();
    brush.setBrush('powder');
    brush.dispose();
    expect(() => brush.dispose()).not.toThrow();
  });
});
