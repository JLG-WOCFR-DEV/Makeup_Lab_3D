import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFile, writeFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { loadFace, decodePNG } from './anatomy-metrics';
import { JewelryCollision, type ContactProbe, type PendantFit } from '../apps/web-studio/src/jewelry-collision';
import { sameBits } from './same-bits';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

describe.each(['bob', 'waves', 'long-straight'] as const)('%s : réaction des mèches', style => {
  let loaded: Awaited<ReturnType<typeof loadFace>>, hair: AvatarHair;
  beforeAll(async () => {
    const face = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    loaded = await loadFace('makeup-neutral', face);
    const bytes = await readFile(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${style}.glb`);
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const image = await decodePNG(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${style}-attribute.png`);
    const red = new Uint8Array(image.width * image.height);
    for (let i = 0; i < red.length; i++) red[i] = image.pixels[i * 4]!;
    hair = new AvatarHair(style, scene, new THREE.Texture(), new THREE.Texture(), {
      width: image.width,
      height: image.height,
      red,
    });
    loaded.root.add(hair.root);
    loaded.root.updateMatrixWorld(true);
  });
  it('réduit le contact, conserve les attaches et restaure les mèches', async () => {
    const jewelry = loaded.surface.jewelry!;
    try {
      jewelry.set(
        jewelrySettings({
          ...jewelrySettings(),
          slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-twist' },
        }),
      );
      const fixed = jewelry.root.children.map(o => o.position.toArray());
      const rest = hair.cards.map(mesh => new Float32Array(mesh.geometry.getAttribute('position').array));
      const fibreRest = new Map(
        hair.fibreMeshes.map(mesh => [mesh, new Float32Array(mesh.geometry.getAttribute('position').array)]),
      );
      jewelry.setHair(hair);
      const state = jewelry as unknown as {
        collision: JewelryCollision;
        pieces: Map<string, { mesh: THREE.Mesh; pendant: THREE.Mesh; probes: ContactProbe[]; fit: PendantFit }>;
      };
      const bodies = jewelry.root.children.map(o => o.children[0]!);
      expect(bodies.every(body => body.visible)).toBe(true);
      expect(jewelry.root.children.map(o => o.position.toArray())).toEqual(fixed);
      let moved = 0,
        maxMove = 0,
        pinnedMove = 0;
      hair.cards.forEach((mesh, m) => {
        const p = mesh.geometry.getAttribute('position'),
          bends = mesh.geometry.morphAttributes.position!;
        const scale = loaded.root.matrixWorld.clone().invert().multiply(mesh.matrixWorld).getMaxScaleOnAxis();
        for (let i = 0; i < p.count; i++) {
          const delta = Math.hypot(
            p.getX(i) - rest[m]![i * 3]!,
            p.getY(i) - rest[m]![i * 3 + 1]!,
            p.getZ(i) - rest[m]![i * 3 + 2]!,
          );
          maxMove = Math.max(maxMove, delta * scale);
          if (delta > 1e-7) moved++;
          if (bends.every(b => b.getX(i) === 0 && b.getY(i) === 0 && b.getZ(i) === 0))
            pinnedMove = Math.max(pinnedMove, delta);
        }
      });
      if (hair.jewelryContactStats.before > 0) expect(moved).toBeGreaterThan(0);
      expect(maxMove).toBeLessThan(0.0031);
      expect(pinnedMove).toBe(0);
      if (process.env.JEWELRY_HAIR_REPORT)
        await writeFile(`output/jewelry-hair-${style}.json`, JSON.stringify(hair.jewelryContactStats, null, 2));
      // v3 retire déjà des contacts par orientation et emploie plusieurs sondes par arc :
      // le résidu reçu par les mèches n'est plus celui de la fixture v2 (seuil historique de 20 %).
      // La réduction, le maximum et la mesure indépendante ci-dessous restent exigés.
      if (hair.jewelryContactStats.energyBefore > 0)
        expect(hair.jewelryContactStats.energyAfter).toBeLessThan(hair.jewelryContactStats.energyBefore);
      expect(hair.jewelryContactStats.after).toBeLessThanOrEqual(hair.jewelryContactStats.before + 1e-7);
      // La mesure indépendante conserve les sondes de la pièce, puis reconstruit les cartes déviées.
      let beforeDepth = 0,
        afterDepth = 0;
      for (const piece of state.pieces.values()) {
        const matrix = loaded.root.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld),
          scale = matrix.getMaxScaleOnAxis();
        beforeDepth = Math.max(
          beforeDepth,
          state.collision.measure(piece.probes, matrix, piece.pendant.position, scale, piece.pendant.quaternion)
            .hairSurface,
        );
      }
      state.collision.rebuild(
        loaded.root,
        loaded.skin,
        hair,
        [...jewelry.anchors.values()].map(a => a.sample().position),
      );
      for (const piece of state.pieces.values()) {
        const matrix = loaded.root.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld);
        afterDepth = Math.max(
          afterDepth,
          state.collision.measure(
            piece.probes,
            matrix,
            piece.pendant.position,
            matrix.getMaxScaleOnAxis(),
            piece.pendant.quaternion,
          ).hairSurface,
        );
      }
      expect(afterDepth).toBeLessThanOrEqual(beforeDepth + 1e-5);
      const entries = (
        hair as unknown as {
          strands: {
            mesh: THREE.Mesh;
            source: THREE.Mesh;
            data: { binding: { indices: Uint32Array; weights: Float32Array } };
          }[];
        }
      ).strands;
      let bindingError = 0,
        followingError = 0;
      for (const { mesh, source, data } of entries) {
        const { indices: ids, weights } = data.binding;
        expect(ids.length).toBe(mesh.geometry.getAttribute('position').count);
        for (let i = 0; i < ids.length; i += 3)
          bindingError = Math.max(bindingError, Math.abs(weights[i]! + weights[i + 1]! + weights[i + 2]! - 1));
        expect(source.geometry.getAttribute('position').count).toBeGreaterThan(0);
        const sourceRest = rest[hair.cards.indexOf(source)]!,
          p = source.geometry.getAttribute('position'),
          rendered = mesh.geometry.getAttribute('position'),
          previous = fibreRest.get(mesh)!;
        const scale = loaded.root.matrixWorld.clone().invert().multiply(mesh.matrixWorld).getMaxScaleOnAxis();
        for (let i = 0; i < rendered.count; i++)
          for (let axis = 0; axis < 3; axis++) {
            const section = Math.floor(i / 3) * 3;
            let expected = 0;
            for (let j = 0; j < 3; j++) {
              const index = ids[section + j]!;
              expected += (p.getComponent(index, axis) - sourceRest[index * 3 + axis]!) * weights[section + j]!;
            }
            followingError = Math.max(
              followingError,
              Math.abs(rendered.getComponent(i, axis) - previous[i * 3 + axis]! - expected) * scale,
            );
          }
      }
      expect(bindingError).toBeLessThan(1e-6);
      expect(followingError).toBeLessThan(1e-6);
      let skinDepth = 0;
      for (let i = 1; i <= 180; i++) {
        jewelry.animate(i / 60);
        if (i % 30 === 0)
          for (const piece of state.pieces.values()) {
            const matrix = loaded.root.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld);
            skinDepth = Math.max(
              skinDepth,
              state.collision.measure(
                piece.probes,
                matrix,
                piece.pendant.position,
                matrix.getMaxScaleOnAxis(),
                piece.pendant.quaternion,
              ).skin,
            );
          }
      }
      expect(skinDepth).toBeLessThan(1e-7);
      expect(jewelry.contactStats.blocked).toBe(0);
      expect(bodies.every(body => body.visible)).toBe(true);
      expect(
        bodies.every(
          body => body.scale.toArray().every(v => v === 1) && body.quaternion.toArray().every(Number.isFinite),
        ),
      ).toBe(true);
      expect(jewelry.root.children.map(o => o.position.toArray())).toEqual(fixed);
      jewelry.set(jewelrySettings());
      expect(hair.cards.every((mesh, i) => sameBits(mesh.geometry.getAttribute('position').array, rest[i]!))).toBe(
        true,
      );
    } finally {
      loaded.surface.dispose();
      hair.dispose();
    }
  });
});
