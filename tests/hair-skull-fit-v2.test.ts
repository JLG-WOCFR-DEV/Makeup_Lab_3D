import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarHair, type CardStyle } from '../apps/web-studio/src/avatar-hair';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { applyFaceHairFit } from '../apps/web-studio/src/face-hair-fit';
import { buildHairFibres } from '../apps/web-studio/src/hair-fibres';
import { HEAD_CENTRE, SCALP_RADII, prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import {
  HAIR_SHADING_MODELS,
  HAIR_SHADING_V16,
  HAIR_SHADING_V17,
  HairNodeMaterial,
  createHairMaterial,
  hasBabyHairs,
  hasBlenderHairColor,
  hasSilkyHair,
  hasTemperedBacklight,
  hasThinnedFlyaways,
  hasVolumetricHair,
  setHairShadingModel,
} from '../apps/web-studio/src/hair-shading';
import { HairSkullBinding, HairSkullSurface, HAIR_SKULL_FIT } from '../apps/web-studio/src/hair-skull-fit';
import { resolveSkullExclusion } from '../apps/web-studio/src/hair-skull-kernel';
import {
  HAIR_SHADING_LABELS,
  preferredHairShading,
  rememberHairShading,
} from '../apps/web-studio/src/render-preferences';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';
import profile from '../apps/web-studio/src/hair-profile.json';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

const assets = 'apps/web-studio/public/assets/avatars/';
const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const hairManifest = JSON.parse(readFileSync(assets + 'makeup-neutral/hair/manifest.json', 'utf8'));
const load = async (file: string) =>
  (await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(file)).buffer, '')).scene;
const collectMeshes = (root: THREE.Object3D) => {
  const result: THREE.Mesh[] = [];
  root.traverse(o => {
    if (o instanceof THREE.Mesh) result.push(o);
  });
  return result;
};

afterEach(() => vi.unstubAllGlobals());

describe('hair-skull-fit-v2 : enveloppe anatomique, oreilles/pommettes, volume et fibres', () => {
  it('reproduit bit à bit SCALP_RADII depuis hair-profile.json', () => {
    const reference = Array.from({ length: profile.points.length / 3 }, (_, i) =>
      Math.hypot(
        profile.points[i * 3]! - HEAD_CENTRE.x,
        profile.points[i * 3 + 1]! - HEAD_CENTRE.y,
        profile.points[i * 3 + 2]! - HEAD_CENTRE.z,
      ),
    );
    expect(SCALP_RADII.length).toBe(reference.length);
    expect(sameBits(new Float64Array(SCALP_RADII), new Float64Array(reference))).toBe(true);
  });

  it.each([
    { face: 'makeup-neutral', style: 'long-straight' as CardStyle },
    { face: 'vivian', style: 'long-straight' as CardStyle },
    { face: 'vivian', style: 'bob-curly' as CardStyle },
    { face: 'aera', style: 'pixie' as CardStyle },
    { face: 'asha', style: 'bun' as CardStyle },
  ])(
    '$face / $style : supprime les pénétrations crâne/oreilles, réduit les jours temporaux et plaque les fibres',
    async ({ face, style }) => {
      const dir = assets + face + '/',
        manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
      const root = await load(dir + manifest.geometry),
        skin = collectMeshes(root).find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
      const avatar = new AvatarSurface('metahuman', root, skin, canonical);
      const skinAttrsBefore = Object.keys(skin.geometry.attributes).sort();
      const cage = new HairSkullSurface(root, skin);
      const hair = new THREE.Group();
      hair.add(await load(assets + 'makeup-neutral/hair/' + hairManifest.styles[style].geometry));
      hair.updateMatrixWorld(true);
      const cards = collectMeshes(hair);
      cards.forEach(m => prepareHairMotion(m, style));
      const strands = cards.map(source => {
        const data = buildHairFibres(source, 40, true),
          mesh = new THREE.Mesh(data.geometry);
        mesh.matrix.copy(source.matrix);
        mesh.matrixAutoUpdate = false;
        source.parent!.add(mesh);
        return { mesh, source, data };
      });
      if (face !== 'makeup-neutral')
        applyFaceHairFit(
          hair,
          [...cards, ...strands.map(s => s.mesh)],
          JSON.parse(readFileSync(dir + 'hair-fit.json', 'utf8')),
        );
      root.add(hair);
      root.updateMatrixWorld(true);
      const centre = HEAD_CENTRE.clone().applyMatrix4(hair.matrix);
      cage.prepare(centre);
      // Quatre zones anatomiques locales (oreilles gauche/droite + pommettes gauche/droite).
      expect(cage.exclusionCount).toBe(4);
      expect(HAIR_SKULL_FIT.model).toBe('hair-skull-fit-v3');

      // Mesure du rayon moyen des couches externes avant adaptation (conservation du volume).
      const outerRadius = () => {
        const rootInv = root.matrixWorld.clone().invert(),
          v = new THREE.Vector3();
        let sum = 0,
          n = 0;
        for (const m of cards) {
          const mat = rootInv.clone().multiply(m.matrixWorld),
            p = m.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(mat);
            const s = cage.sample(v);
            if (s.fade > 0.5 && s.gap > 0.015) {
              sum += v.distanceTo(centre);
              n++;
            }
          }
        }
        return n ? sum / n : 0;
      };
      const templeGapAvg = () => {
        const rootInv = root.matrixWorld.clone().invert(),
          v = new THREE.Vector3();
        let sum = 0,
          n = 0;
        for (const m of cards) {
          const mat = rootInv.clone().multiply(m.matrixWorld),
            p = m.geometry.getAttribute('position'),
            bends = m.geometry.morphAttributes.position ?? [];
          for (let i = 0; i < p.count; i++) {
            const pinned = bends.length > 0 && bends.every(b => b.getX(i) === 0 && b.getY(i) === 0 && b.getZ(i) === 0);
            if (!pinned) continue;
            v.fromBufferAttribute(p, i).applyMatrix4(mat);
            const rel = v.clone().sub(centre),
              polar = Math.acos(THREE.MathUtils.clamp(rel.y / rel.length(), -1, 1)),
              az = Math.abs(Math.atan2(rel.x, rel.z));
            const s = cage.sample(v);
            if (az > 0.55 && az < 1.35 && polar > 0.85 && polar < 1.55 && s.gap > 0 && s.gap < 0.015) {
              sum += s.gap;
              n++;
            }
          }
        }
        return n ? sum / n : 0;
      };
      const outerBefore = outerRadius(),
        templeBefore = templeGapAvg();

      const binding = new HairSkullBinding(root, cards, strands, cage);
      cage.update(new THREE.Matrix4());
      binding.apply();

      const checkPenetrations = () => {
        const rootInv = root.matrixWorld.clone().invert(),
          v = new THREE.Vector3();
        let cardPen = 0,
          fibrePen = 0;
        for (const m of cards) {
          const mat = rootInv.clone().multiply(m.matrixWorld),
            p = m.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(mat);
            const rel = v.clone().sub(centre),
              polar = Math.acos(THREE.MathUtils.clamp(rel.y / rel.length(), -1, 1));
            if (polar < 1.85 && cage.sample(v).gap < -1e-4) cardPen++;
          }
        }
        for (const { mesh: m } of strands) {
          const mat = rootInv.clone().multiply(m.matrixWorld),
            p = m.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(mat);
            const rel = v.clone().sub(centre),
              polar = Math.acos(THREE.MathUtils.clamp(rel.y / rel.length(), -1, 1));
            if (polar < 1.85 && cage.sample(v).gap < -2e-4) fibrePen++;
          }
        }
        return { cardPen, fibrePen };
      };

      expect(checkPenetrations()).toEqual({ cardPen: 0, fibrePen: 0 });
      const templeAfter = templeGapAvg();
      if (templeBefore > 0) expect(templeAfter).toBeLessThan(templeBefore);
      // Volume externe préservé sur les coupes volumineuses / bouclées (pas d'aplatissement).
      if (outerBefore > 0) expect(outerRadius()).toBeGreaterThanOrEqual(outerBefore - 0.0005);

      // Édition morphologique combinée (tempes + largeur visage + pommettes) : zéro pénétration et retour exact au neutre.
      const wide = withFaceParameter(
        withFaceParameter(withFaceParameter(neutralFaceProfile(), 'templeWidth', 1), 'faceWidth', 1),
        'cheekVolume',
        1,
      );
      const neutralPositions = cards.map(m => new Float32Array(m.geometry.getAttribute('position').array));
      avatar.setFaceProfile(wide);
      cage.update(avatar['shape']!.hairMatrix(wide));
      binding.apply();
      expect(checkPenetrations()).toEqual({ cardPen: 0, fibrePen: 0 });
      expect(binding.stats.maximumOffset).toBeLessThan(0.03);
      // Retour au neutre : positions bit à bit identiques.
      avatar.setFaceProfile(neutralFaceProfile());
      cage.update(avatar['shape']!.hairMatrix(neutralFaceProfile()));
      binding.apply();
      cards.forEach((m, idx) =>
        expect(sameBits(m.geometry.getAttribute('position').array as Float32Array, neutralPositions[idx]!)).toBe(true),
      );
      // Sécurité dégénérée : sample() exactement au centre du crâne reste fini (aucun NaN).
      const atCentre = cage.sample(centre.clone());
      expect(Number.isFinite(atCentre.gap) && Number.isFinite(atCentre.fade)).toBe(true);

      // Aucun attribut ni texture ajouté à la peau par hair-skull-fit-v2.
      expect(Object.keys(skin.geometry.attributes).sort()).toEqual(skinAttrsBefore);

      binding.dispose();
      cage.dispose();
      avatar.dispose();
    },
  );

  it('repousse intégralement un sommet au centre ou côté interne d’un ellipsoïde (intersection exacte et plafond)', () => {
    const guard = {
      centre: [0, 0, 0] as const,
      columns: 4,
      rows: 4,
      maxPolar: 1.85,
      envelope: new Float64Array(20).fill(0.01),
      offsets: new Float64Array(60),
      exclusions: new Float64Array([0.08, 0, 0, 0.01, 0.015, 0.015, 1]),
      exclusionCount: 1,
      toRoot: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      fromRootLinear: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      clearance: 0.001,
      maximumPush: 0.02,
    };
    const out: [number, number, number] = [0, 0, 0];
    // Centre exact de l'ellipsoïde (d2 = 0) : repoussé vers +x jusqu'à la surface (+0,01 m).
    expect(resolveSkullExclusion(0.08, 0, 0, guard, out)).toBe(true);
    expect(out[0]).toBeCloseTo(0.01, 6);
    expect(out[1]).toBe(0);
    expect(out[2]).toBe(0);

    // Côté interne orienté vers le crâne (lx = -0,5 * erx = -0,005, side = +1) : doit sortir jusqu'à +0,01 m (soit +0,015 m).
    expect(resolveSkullExclusion(0.075, 0, 0, guard, out)).toBe(true);
    const fx = 0.075 + out[0] - 0.08,
      fy = out[1],
      fz = out[2];
    const finalD2 = (fx / 0.01) ** 2 + (fy / 0.015) ** 2 + (fz / 0.015) ** 2;
    expect(finalD2).toBeGreaterThanOrEqual(0.999);
    expect(Math.hypot(out[0], out[1], out[2])).toBeLessThanOrEqual(guard.maximumPush + 1e-9);
  });
});

describe('hair-shading-v16 : optique soyeuse, préférences et compatibilité v11–v15', () => {
  it('expose les constantes calibrées et les prédicats de version', () => {
    expect(HAIR_SHADING_V16.model).toBe('hair-shading-v16');
    expect(HAIR_SHADING_MODELS[1]).toBe('hair-shading-v16');
    expect(HAIR_SHADING_LABELS['hair-shading-v16'].label).toContain('soyeuse');
    expect(hasSilkyHair('hair-shading-v16')).toBe(true);
    expect(hasSilkyHair('hair-shading-v15')).toBe(false);
    expect(hasSilkyHair('hair-shading-v12')).toBe(false);
    expect(hasSilkyHair('hair-shading-v11')).toBe(false);
    expect(hasVolumetricHair('hair-shading-v16')).toBe(true);
    expect(hasBlenderHairColor('hair-shading-v16')).toBe(true);
    expect(hasThinnedFlyaways('hair-shading-v16')).toBe(true);
    expect(hasBabyHairs('hair-shading-v16')).toBe(true);
  });

  it('inscrit la clé versionnée et préserve les choix explicites v11 / v12 / v15', () => {
    expect(STORAGE_KEYS['makeup-lab.hair-shading.v13']).toEqual({
      owner: 'render-preferences.ts',
      kind: 'preference',
    });
    expect(STORAGE_KEYS['makeup-lab.hair-shading.v12'].kind).toBe('legacy');
    expect(STORAGE_KEYS['makeup-lab.hair-shading.v11'].kind).toBe('legacy');
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    expect(preferredHairShading()).toBe('hair-shading-v17');
    for (const explicit of ['hair-shading-v11', 'hair-shading-v12', 'hair-shading-v15', 'hair-shading-v16'] as const) {
      rememberHairShading(explicit);
      expect(preferredHairShading()).toBe(explicit);
    }
  });

  it('construit les matériaux volumétriques v16 et bascule sans recréer le matériau ni ajouter de texture', () => {
    const attribute = new THREE.Texture(),
      tangent = new THREE.Texture();
    const cards = createHairMaterial(attribute, tangent, false, true, true);
    const strands = createHairMaterial(attribute, tangent, true, true, true);
    expect(cards).toBeInstanceOf(HairNodeMaterial);
    expect(strands).toBeInstanceOf(HairNodeMaterial);
    expect(cards.volumetric).toBe(true);
    expect(cards.tipNode).toBeTruthy();
    expect(cards.opacityNode).toBeTruthy();
    expect(cards.absorptionNode).toBeTruthy();
    expect(cards.widthNode).toBeTruthy();
    expect(() => {
      setHairShadingModel('hair-shading-v16');
      setHairShadingModel('hair-shading-v12');
      setHairShadingModel('hair-shading-v11');
      setHairShadingModel('hair-shading-v16');
    }).not.toThrow();

    // AvatarHair partage le même matériau volumétrique entre v11, v12, v15 et v16 (0 pipeline ajouté).
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.computeTangents();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const hair = new AvatarHair('bob', mesh, attribute, tangent, {
      width: 1,
      height: 1,
      red: new Uint8Array([255]),
    });
    hair.setShading('hair-shading-v12');
    const volumetricMat = mesh.material;
    hair.setShading('hair-shading-v16');
    expect(mesh.material).toBe(volumetricMat);
    hair.setShading('hair-shading-v11');
    expect(mesh.material).toBe(volumetricMat);
    hair.dispose();
    cards.dispose();
    strands.dispose();
  });
});

describe('hair-shading-v17 : contre-jour tempéré', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('modèle courant, prédicats et constantes', () => {
    expect(HAIR_SHADING_MODELS[0]).toBe('hair-shading-v17');
    expect(HAIR_SHADING_V17).toEqual({ model: 'hair-shading-v17', ttGain: 0.6, ttExtinction: 1.6 });
    expect(HAIR_SHADING_LABELS['hair-shading-v17'].label).toContain('contre-jour');
    expect(hasTemperedBacklight('hair-shading-v17')).toBe(true);
    expect(hasTemperedBacklight('hair-shading-v16')).toBe(false);
    expect(hasSilkyHair('hair-shading-v17')).toBe(true);
    expect(hasBabyHairs('hair-shading-v17')).toBe(true);
  });
  it('un défaut v16 enregistré sous la clé v12 adopte v17, un choix explicite sous v13 reste', () => {
    const values = new Map([['makeup-lab.hair-shading.v12', 'hair-shading-v16']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    expect(preferredHairShading()).toBe('hair-shading-v17');
    rememberHairShading('hair-shading-v16');
    expect(preferredHairShading()).toBe('hair-shading-v16');
    expect(values.get('makeup-lab.hair-shading.v13')).toBe('hair-shading-v16');
  });
  it('bascule v16 ↔ v17 sans recréer le matériau volumétrique', () => {
    const attribute = new THREE.Texture(),
      tangent = new THREE.Texture();
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.computeTangents();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const hair = new AvatarHair('bob', mesh, attribute, tangent, {
      width: 1,
      height: 1,
      red: new Uint8Array([255]),
    });
    hair.setShading('hair-shading-v16');
    const volumetricMat = mesh.material;
    hair.setShading('hair-shading-v17');
    expect(mesh.material).toBe(volumetricMat);
    expect(() => setHairShadingModel('hair-shading-v17')).not.toThrow();
    hair.dispose();
  });
});
