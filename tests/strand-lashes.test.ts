import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { CATALOG, createStudyLook, individualGroomingLook, kitFrom, setLookFlow } from '../packages/domain/src';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { StrandGroom } from '../apps/web-studio/src/strand-groom';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
it.each(METAHUMAN_FACES)(
  '$id : chaque cil se courbe avec sa racine fixe et retrouve son état sans coiffage',
  async ({ id }) => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
      '',
    );
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    try {
      for (const mesh of meshes) {
        bindLashMakeupUV(mesh);
        const original = mesh.geometry;
        mesh.geometry = buildEyelashFibres(mesh);
        original.dispose();
        const p = mesh.geometry.getAttribute('position'),
          rest = Float32Array.from(p.array),
          uv = Float32Array.from(mesh.geometry.getAttribute('makeupUV').array);
        const look = individualGroomingLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])), false));
        look.strokes.push({
          id: 'lash-individual',
          layerId: look.layers.find(l => l.region === 'rightEyelashes')!.id,
          mode: 'deposit',
          applicator: 'precision-tip',
          radiusUV: 0.04,
          load: 0,
          seed: 1,
          grooming: { model: 'fiber-groom-v2' },
          contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
          material: { model: 'surface-film-v1' },
          transfer: { model: 'finite-brush-v1', flow: 1 },
          samples: [
            { uv: { u: 0.82, v: 0.035 }, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 },
            { uv: { u: 0.97, v: 0.045 }, pressure: 1, angleRad: 0, tMs: 80, simulationTick: 0 },
          ],
        });
        const groom = new StrandGroom(scene, [mesh], face);
        groom.update(look);
        expect(groom.changedGuides).toBeGreaterThan(25);
        const groomed = Float32Array.from(p.array),
          stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides * 3;
        let rootError = 0;
        for (let start = 0; start < p.array.length; start += stride)
          for (let i = start; i < start + EYELASH_FIBRES.sides * 3; i++)
            rootError = Math.max(rootError, Math.abs(rest[i]! - p.array[i]!));
        expect(rootError).toBe(0);
        expect(sameBits(uv, mesh.geometry.getAttribute('makeupUV').array)).toBe(true);
        groom.update(look, true);
        expect(sameBits(rest, p.array)).toBe(true);
        groom.update(look);
        expect(sameBits(groomed, p.array)).toBe(true);
      }
    } finally {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    }
  },
);
