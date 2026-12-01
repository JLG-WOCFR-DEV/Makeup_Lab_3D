import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import { loadFace, decodePNG } from './anatomy-metrics';
import { JewelryCollision, type ContactProbe, type PendantFit } from '../apps/web-studio/src/jewelry-collision';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

it.each(['bob', 'waves', 'long-straight'] as const)(
  '%s : conserve les corps des bijoux et leurs attaches au contact',
  async style => {
    const face = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const loaded = await loadFace('makeup-neutral', face);
    const bytes = await readFile(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${style}.glb`);
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const cards: THREE.Mesh[] = [];
    scene.traverse(o => {
      if ((o as THREE.Mesh).isMesh) {
        prepareHairMotion(o as THREE.Mesh, style);
        cards.push(o as THREE.Mesh);
      }
    });
    loaded.root.add(scene);
    loaded.root.updateMatrixWorld(true);
    const jewelry = loaded.surface.jewelry!;
    try {
      jewelry.set(
        jewelrySettings({
          ...jewelrySettings(),
          slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-twist' },
        }),
      );
      const fixed = jewelry.root.children.map(o => o.position.toArray());
      const image = await decodePNG(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${style}-attribute.png`);
      const red = new Uint8Array(image.width * image.height);
      for (let i = 0; i < red.length; i++) red[i] = image.pixels[i * 4]!;
      jewelry.setHair({ root: scene, cards, coverageMask: { width: image.width, height: image.height, red } });
      const state = jewelry as unknown as {
        collision: JewelryCollision;
        pieces: Map<string, { mesh: THREE.Mesh; pendant: THREE.Mesh; probes: ContactProbe[]; fit: PendantFit }>;
      };
      const bodies = jewelry.root.children.map(o => o.children[0]!);
      expect(bodies.every(body => body.visible)).toBe(true);
      expect(jewelry.root.children.map(o => o.position.toArray())).toEqual(fixed);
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
    } finally {
      loaded.surface.dispose();
      for (const mesh of cards) {
        mesh.geometry.dispose();
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
      }
    }
  },
);
