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
// @ts-expect-error module JavaScript des scripts, sans déclaration de types.
import { readPNG } from '../scripts/makeup-edges.mjs';

/** Canal rouge de l'atlas Attribute, tel que le studio le lit dans le navigateur (`getImageData`, alpha opaque). */
function browserCoverage(file: string) {
  const image = readPNG(file) as { width: number; height: number; data: Uint8Array };
  const red = new Uint8Array(image.width * image.height);
  for (let i = 0; i < red.length; i++) red[i] = image.data[i * 4]!;
  return { width: image.width, height: image.height, red };
}
/** Coupes dont le chargeur doit échouer, pour le cas « ressource absente ». */
const missingStyles = new Set<CardStyle>();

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
      if (missingStyles.has(style)) throw new Error(`ENOENT: no such file or directory, open '${entry.geometry}'`);
      const hairBuffer = await readFile(resolve(directory, 'hair', entry.geometry));
      const hairScene = (await new GLTFLoader().parseAsync(new Uint8Array(hairBuffer).buffer, '')).scene;
      // Le masque suit l'atlas : long-side-waves partage celui de long-straight. Les coupes Epic ont un
      // extrait hors ligne (prepare-hair-cards.py) ; SAFE-Hair et les coupes dessinées ici n'en ont pas : on lit alors le PNG
      // comme le studio.
      const fixture = `assets-source/metahuman/hair-cards-${entry.batch ?? '20261024'}/${entry.attribute.replace(/-attribute\.png$/, '')}-coverage.r8`;
      const mask = await readFile(fixture).then(
        red => {
          const width = entry.textureStats.attribute.size[0]!;
          expect(red.length).toBe(width * width);
          return { width, height: width, red: new Uint8Array(red) };
        },
        (error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT' || !/^(safehair|atelier)-/.test(style)) throw error;
          return browserCoverage(resolve(directory, 'hair', entry.attribute));
        },
      );
      return new AvatarHair(style, hairScene, new THREE.Texture(), new THREE.Texture(), mask);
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

  it('lit dans l’extrait hors ligne le même canal rouge que le navigateur', async () => {
    const directory = resolve('apps/web-studio/public/assets/avatars/makeup-neutral/hair');
    const fixture = await readFile('assets-source/metahuman/hair-cards-20261024/bob-coverage.r8');
    const browser = browserCoverage(resolve(directory, 'bob-attribute.png'));
    expect(browser.red.length).toBe(fixture.length);
    expect(sameBits(browser.red, new Uint8Array(fixture)), 'bob').toBe(true);
  });

  it('signale une coupe indisponible sans retirer la coupe affichée', async () => {
    await surface.setHair('bob');
    expect(surface.hairError).toBeNull();
    const triangles = surface.hairTriangles;
    missingStyles.add('pixie');
    try {
      await surface.setHair('pixie');
      expect(surface.hairError).toMatch(/ENOENT/);
      expect(surface.hairStyle).toBe('bob');
      expect(surface.hairTriangles).toBe(triangles);
      expect(surface.root.children.filter(child => child.name.startsWith('MakeupNeutral_hair_'))).toHaveLength(1);
    } finally {
      missingStyles.delete('pixie');
    }
    await surface.setHair('pixie');
    expect(surface.hairError).toBeNull();
    expect(surface.hairStyle).toBe('pixie');
    await surface.setHair('none');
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
