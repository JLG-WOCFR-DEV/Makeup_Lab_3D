import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  AvatarHair,
  HAIR_STYLES,
  HairLibrary,
  type CardStyle,
  type HairManifest,
} from '../apps/web-studio/src/avatar-hair';
import { parseCanonicalOBJ, regionAt } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

describe('Surface MetaHuman réelle et atlas canonique', () => {
  let surface: AvatarSurface, face: ReturnType<typeof parseCanonicalOBJ>, eyes: THREE.Object3D;
  const anchors = [
    { region: 'leftCheek', uv: { u: 0.73, v: 0.48 } },
    { region: 'rightCheek', uv: { u: 0.27, v: 0.48 } },
    { region: 'upperLip', uv: { u: 0.5, v: 0.335 } },
    { region: 'lowerLip', uv: { u: 0.5, v: 0.28 } },
  ];
  beforeAll(async () => {
    const directory = resolve('apps/web-studio/public/assets/avatars/makeup-neutral');
    const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
    const buffer = await readFile(resolve(directory, manifest.geometry));
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(buffer).buffer, '');
    face = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    let skin: THREE.Mesh | undefined;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      if (mesh.material.userData.makeupSurface === 'skin') skin = mesh;
      if (mesh.material.userData.makeupSurface === 'eyes') eyes = mesh;
    });
    if (!skin || !eyes) throw new Error('Fixture MetaHuman sans surfaces explicites.');
    scene.updateMatrixWorld(true);
    const hairManifest = JSON.parse(await readFile(resolve(directory, 'hair/manifest.json'), 'utf8')) as HairManifest;
    // Same on-demand library as the studio; the loader reads the real GLB and coverage fixture.
    const library = new HairLibrary(hairManifest, undefined, async style => {
      const entry = hairManifest.styles[style] as HairManifest['styles'][CardStyle] & {
        batch?: string;
        textureStats: { attribute: { size: number[] } };
      };
      const hairBuffer = await readFile(resolve(directory, 'hair', entry.geometry));
      const hairScene = (await new GLTFLoader().parseAsync(new Uint8Array(hairBuffer).buffer, '')).scene;
      // Le masque suit l'atlas : long-side-waves partage celui de long-straight.
      const mask = await readFile(
        `assets-source/metahuman/hair-cards-${entry.batch ?? '20261024'}/${entry.attribute.replace(/-attribute\.png$/, '')}-coverage.r8`,
      );
      const width = entry.textureStats.attribute.size[0]!;
      expect(mask.length).toBe(width * width);
      return new AvatarHair(style, hairScene, new THREE.Texture(), new THREE.Texture(), {
        width,
        height: width,
        red: mask,
      });
    });
    surface = new AvatarSurface('metahuman', scene, skin, face, buffer.length, [], library);
  });
  afterAll(() => surface?.dispose());

  it('conserve la gauche anatomique et les deux lèvres sur une topologie indépendante', () => {
    expect(surface.triangles).toBe(59426);
    expect(surface.paintMesh.geometry.getAttribute('position').count).toBeGreaterThan(20000);
    const [left, right, upper, lower] = anchors.map(anchor => surface.worldPoint(anchor.uv));
    expect(left!.x).toBeGreaterThan(0);
    expect(right!.x).toBeLessThan(0);
    expect(upper!.y).toBeGreaterThan(lower!.y);
  });

  it('retrouve les quatre régions par un rayon physique sur le GLB', () => {
    for (const anchor of anchors) {
      const point = surface.worldPoint(anchor.uv)!;
      const ray = new THREE.Raycaster(point.clone().add(new THREE.Vector3(0, 0, 1)), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(surface.root, true)[0]!;
      const uv = surface.canonicalUV(hit)!;
      expect(regionAt(face, uv)).toBe(anchor.region);
      expect(uv.u).toBeCloseTo(anchor.uv.u, 5);
      expect(uv.v).toBeCloseTo(anchor.uv.v, 5);
    }
  });

  it('exclut le crâne arrière et les yeux, même si un UV est fourni', () => {
    for (const anchor of anchors.slice(0, 2)) {
      const point = surface.worldPoint(anchor.uv)!;
      const ray = new THREE.Raycaster(new THREE.Vector3(point.x, point.y, -1), new THREE.Vector3(0, 0, 1));
      const hit = ray.intersectObject(surface.root, true)[0]!;
      expect(hit).toBeDefined();
      expect(surface.canonicalUV(hit)).toBeNull();
    }
    expect(
      surface.canonicalUV({
        distance: 0,
        point: new THREE.Vector3(),
        object: eyes,
        uv1: new THREE.Vector2(0.73, 0.52),
      }),
    ).toBeNull();
  });

  it('ne modifie pas les UV de peau pendant les projections', () => {
    const uv0 = surface.paintMesh.geometry.getAttribute('uv');
    const native = Array.from({ length: uv0.count }, (_, i) => [uv0.getX(i), uv0.getY(i)]);
    anchors.forEach(anchor => surface.worldPoint(anchor.uv));
    expect(Array.from({ length: uv0.count }, (_, i) => [uv0.getX(i), uv0.getY(i)])).toEqual(native);
    expect(surface.worldPoint({ u: -1, v: 0.48 })).toBeNull();
  });

  it.each(HAIR_STYLES.map(style => style.id).filter(style => style !== 'none'))(
    '%s : quatre zones accessibles, cheveux exclus du maquillage',
    async style => {
      const uv0 = surface.paintMesh.geometry.getAttribute('uv').array.slice();
      const uv1 = surface.paintMesh.geometry.getAttribute('uv1').array.slice();
      await surface.setHair(style);
      expect(surface.hairError).toBeNull();
      expect(surface.hairStyle).toBe(style);
      expect(surface.hairTriangles).toBeGreaterThan(0);
      for (const anchor of anchors) {
        const point = surface.worldPoint(anchor.uv)!;
        const hit = new THREE.Raycaster(
          point.clone().add(new THREE.Vector3(0, 0, 1)),
          new THREE.Vector3(0, 0, -1),
        ).intersectObject(surface.root, true)[0]!;
        expect(regionAt(face, surface.canonicalUV(hit)!)).toBe(anchor.region);
      }
      const crown = new THREE.Raycaster(
        new THREE.Vector3(0.025, 2, 0.021),
        new THREE.Vector3(0, -1, 0),
      ).intersectObject(surface.root, true)[0]!;
      // Cornrows leave the scalp visible between rows: still outside the makeup atlas.
      if (style !== 'cornrows') expect(crown.object).not.toBe(surface.paintMesh);
      expect(surface.canonicalUV(crown)).toBeNull();
      expect(surface.root.children.filter(child => child.name.startsWith('MakeupNeutral_hair_'))).toHaveLength(1);
      await surface.setHair('none');
      expect(surface.hairTriangles).toBe(0);
      expect(surface.triangles).toBe(59426);
      expect(sameBits(surface.paintMesh.geometry.getAttribute('uv').array, uv0), 'uv').toBe(true);
      expect(sameBits(surface.paintMesh.geometry.getAttribute('uv1').array, uv1), 'uv1').toBe(true);
    },
  );
});
