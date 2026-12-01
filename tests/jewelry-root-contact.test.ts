import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFile, writeFile } from 'node:fs/promises';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { neutralFaceProfile, withFaceParameter, type FaceProfile } from '../packages/domain/src/face-profile';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import {
  JewelryCollision,
  JEWELRY_CONTACT_V2,
  type ContactProbe,
  type PendantFit,
} from '../apps/web-studio/src/jewelry-collision';
import { loadFace, decodePNG } from './anatomy-metrics';
import { sameBits } from './same-bits';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

describe.each(['bob', 'waves', 'long-straight'] as const)('%s : dégagement des racines', style => {
  let loaded: Awaited<ReturnType<typeof loadFace>>, hair: AvatarHair;
  beforeAll(async () => {
    const canonical = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    loaded = await loadFace('makeup-neutral', canonical);
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
    const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
    const bytes = await readFile(directory + manifest.styles[style].geometry);
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const image = await decodePNG(directory + style + '-attribute.png');
    const red = new Uint8Array(image.width * image.height);
    for (let i = 0; i < red.length; i++) red[i] = image.pixels[i * 4]!;
    hair = new AvatarHair(style, scene, new THREE.Texture(), new THREE.Texture(), {
      width: image.width,
      height: image.height,
      red,
    });
    (loaded.surface as unknown as { hair: AvatarHair | null }).hair = hair;
    loaded.root.add(hair.root);
    loaded.root.updateMatrixWorld(true);
    // Même liaison crâne que le Studio, sans bibliothèque réseau dans cette fixture.
    (loaded.surface as unknown as { updateHairShape(profile: FaceProfile): void }).updateHairShape(
      neutralFaceProfile(),
    );
    loaded.surface.jewelry!.setHair(hair);
  });
  afterAll(() => {
    (loaded.surface as unknown as { hair: AvatarHair | null }).hair = null;
    loaded.surface.dispose();
    hair.dispose();
  });
  it.each([false, true])('oriente le métal, racines fixes, forme extrême = %s', async extreme => {
    const jewelry = loaded.surface.jewelry!;
    jewelry.set(jewelrySettings());
    const profile = extreme
      ? withFaceParameter(
          withFaceParameter(withFaceParameter(neutralFaceProfile(), 'faceLength', -0.9), 'faceWidth', 1),
          'headWidth',
          -0.7,
        )
      : neutralFaceProfile();
    loaded.surface.setFaceProfile(profile);
    const roots = () =>
      hair.cards.map(mesh => {
        const p = mesh.geometry.getAttribute('position'),
          morphs = mesh.geometry.morphAttributes.position ?? [],
          values: number[] = [];
        for (let i = 0; i < p.count; i++)
          if (morphs.every(m => m.getX(i) === 0 && m.getY(i) === 0 && m.getZ(i) === 0))
            values.push(p.getX(i), p.getY(i), p.getZ(i));
        return new Float32Array(values);
      });
    const fixedRoots = roots(),
      rest = hair.cards.map(mesh => new Float32Array(mesh.geometry.getAttribute('position').array));
    jewelry.set(
      jewelrySettings({
        ...jewelrySettings(),
        slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-blossom' },
        individual: { leftLobe1: { size: 1.2, metal: 'gold' }, rightLobe1: { size: 1.1, metal: 'rose' } },
      }),
    );
    hair.resetJewelryContact();
    const state = jewelry as unknown as {
      collision: JewelryCollision;
      pieces: Map<string, { mesh: THREE.Mesh; pendant: THREE.Mesh; probes: ContactProbe[]; fit: PendantFit }>;
    };
    state.collision.rebuild(
      loaded.root,
      loaded.skin,
      hair,
      [...jewelry.anchors.values()].map(a => a.sample().position),
    );
    const rows = [];
    const fixed = jewelry.root.children.map(mesh => mesh.position.toArray());
    for (const [slot, piece] of state.pieces) {
      const previous = state.collision.fit(
        loaded.root,
        piece.mesh,
        piece.pendant,
        piece.probes,
        slot !== 'rightLobe1',
        JEWELRY_CONTACT_V2,
      );
      const next = piece.fit;
      const matrix = loaded.root.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld),
        scale = matrix.getMaxScaleOnAxis();
      const before = state.collision.measure(piece.probes, matrix, piece.pendant.position, scale, previous.rotation);
      const after = state.collision.measure(piece.probes, matrix, piece.pendant.position, scale, next.rotation);
      rows.push({
        slot,
        before,
        after,
        previousGain: previous.gain,
        gain: next.gain,
        swing: next.swing,
        rotation: next.rotation.toArray(),
      });
      expect(after.skin).toBeLessThan(1e-7);
      expect(after.root).toBeLessThanOrEqual(before.root + 1e-7);
      if (before.root > 0.0005) expect(after.root).toBeLessThan(before.root * 0.5);
      // Toutes les poses du passage retenu, pas seulement les instants choisis par le pendule.
      if (next.swing) {
        const {
            axis: [x, z],
            min,
            max,
          } = next.swing,
          axis = new THREE.Vector3(x, 0, z),
          q = new THREE.Quaternion();
        let skin = 0,
          root = 0;
        for (let i = 0; i <= 24; i++) {
          q.setFromAxisAngle(axis, min + ((max - min) * i) / 24).premultiply(next.rotation);
          const c = state.collision.measure(piece.probes, matrix, piece.pendant.position, scale, q);
          skin = Math.max(skin, c.skin);
          root = Math.max(root, c.root);
        }
        expect(skin).toBeLessThan(1e-7);
        expect(root).toBeLessThanOrEqual(after.root + 0.0000051);
      }
    }
    for (let i = 1; i <= 180; i++) {
      hair.animate(i / 60);
      jewelry.animate((extreme ? 3 : 0) + i / 60);
    }
    expect(jewelry.root.children.map(mesh => mesh.position.toArray())).toEqual(fixed);
    expect(roots().every((values, i) => sameBits(values, fixedRoots[i]!))).toBe(true);
    expect([...state.pieces.values()].every(piece => piece.pendant.visible)).toBe(true);
    const paused = [...state.pieces.values()].map(piece => piece.pendant.quaternion.toArray());
    jewelry.animate(extreme ? 6 : 3);
    expect([...state.pieces.values()].map(piece => piece.pendant.quaternion.toArray())).toEqual(paused);
    if (process.env.JEWELRY_ROOT_REPORT)
      await writeFile(`output/jewelry-roots-2026-11-05/${style}-${extreme}.json`, JSON.stringify(rows, null, 2));
    jewelry.set(jewelrySettings());
    expect(hair.cards.every((mesh, i) => sameBits(mesh.geometry.getAttribute('position').array, rest[i]!))).toBe(true);
  });
});
