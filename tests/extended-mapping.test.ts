import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { SURFACE_ISLANDS } from '../packages/domain/src/surface-cosmetics';
import { loadFace, FACE_IDS } from './anatomy-metrics';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
for (const id of FACE_IDS)
  it(`${id} : mapping du cou vérifié, cils déformables et neutre exact`, async () => {
    const loaded = await loadFace(id, face),
      directory = `apps/web-studio/public/assets/avatars/${id}/`;
    try {
      const metadata = JSON.parse(readFileSync(directory + 'neck-mapping.json', 'utf8')),
        bytes = readFileSync(directory + metadata.file);
      const manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8'));
      expect(metadata.geometrySha256).toBe(manifest.sha256);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(metadata.sha256);
      expect(bytes.byteLength).toBe(loaded.skin.geometry.getAttribute('position').count * 8);
      const mapping = new Float32Array(Uint8Array.from(bytes).buffer),
        island = SURFACE_ISLANDS.neck;
      let neckVertices = 0,
        invalid = 0;
      for (let i = 0; i < mapping.length; i += 2)
        if (mapping[i]! >= 0) {
          neckVertices++;
          if (
            mapping[i]! < island.u0 - 1e-7 ||
            mapping[i]! > island.u0 + island.width + 1e-7 ||
            mapping[i + 1]! < island.v0 - 1e-7 ||
            mapping[i + 1]! > island.v0 + island.height + 1e-7
          )
            invalid++;
        }
      expect(neckVertices).toBe(1590);
      expect(invalid).toBe(0);
      const lashes = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
      expect(lashes.geometrySha256).toBe(manifest.sha256);
      const glb = Uint8Array.from(readFileSync(directory + lashes.geometry.file));
      const { scene } = await new GLTFLoader().parseAsync(glb.buffer, '');
      const meshes: THREE.Mesh[] = [];
      scene.traverse(object => {
        if (object instanceof THREE.Mesh) meshes.push(object);
      });
      expect(meshes.length).toBe(1);
      loaded.root.add(...scene.children);
      loaded.root.updateMatrixWorld(true);
      const mesh = meshes[0]!,
        saved = new Float32Array(mesh.geometry.getAttribute('position').array);
      const profile = neutralFaceProfile();
      profile.parameters.eyeSize = 0.35;
      profile.parameters.eyeSpacing = -0.25;
      loaded.surface.setFaceProfile(profile);
      expect(sameBits(saved, mesh.geometry.getAttribute('position').array)).toBe(false);
      loaded.surface.setFaceProfile(neutralFaceProfile());
      expect(sameBits(saved, mesh.geometry.getAttribute('position').array)).toBe(true);
    } finally {
      loaded.surface.dispose();
    }
  });
