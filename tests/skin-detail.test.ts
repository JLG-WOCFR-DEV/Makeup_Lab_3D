import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
describe('Détails natifs de peau', () => {
  it('conserve le PNG Epic exact, linéaire et sur UV0, avec sa qualification de signe', () => {
    const manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8'));
    const source = JSON.parse(readFileSync('pipeline/metahuman/dcc-export.json', 'utf8')).files.find(
      (item: { file: string }) => item.file.endsWith('/Head_Normal.png'),
    );
    const map = manifest.textures.skinNormal;
    expect(
      createHash('sha256')
        .update(readFileSync(directory + map.file))
        .digest('hex'),
    ).toBe(source.sha256);
    expect(map.sha256).toBe(source.sha256);
    expect(map.colorSpace).toBe('linear');
    expect(map.uvSet).toBe(0);
    const proof = JSON.parse(readFileSync('pipeline/metahuman/normal-convention.json', 'utf8'));
    expect(proof.geometry).toBe(manifest.geometry);
    expect(proof.selectedNormalScale).toEqual(manifest.skinDetail.normalScale);
    expect(proof.samples).toHaveLength(5);
    for (const sample of proof.samples)
      expect(sample.scores[1].normalizedCurlEnergy).toBeLessThan(sample.scores[0].normalizedCurlEnergy / 4);
  });
  it('désactive le relief sans toucher aux UV, aux normales géométriques ou aux textures', () => {
    const face = parseCanonicalOBJ(
      readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const geometry = new THREE.PlaneGeometry(1, 1),
      normal = new THREE.DataTexture(new Uint8Array([128, 191, 238, 255]), 1, 1);
    geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
    const srmf = new THREE.DataTexture(new Uint8Array([191, 128, 0, 255]), 1, 1);
    const material = new THREE.MeshPhysicalNodeMaterial({ normalMap: normal, roughnessMap: srmf });
    const mesh = new THREE.Mesh(geometry, material),
      surface = new AvatarSurface('metahuman', mesh, mesh, face, 0, [normal, srmf]);
    const uv = geometry.getAttribute('uv').array.slice(),
      normals = geometry.getAttribute('normal').array.slice();
    expect(surface.skinDetailsAvailable).toBe(true);
    expect(material.normalScale.toArray()).toEqual([1, -1]);
    surface.setSkinDetails(false);
    expect(material.normalScale.toArray()).toEqual([0, 0]);
    surface.setSkinDetails(true);
    expect(material.normalScale.toArray()).toEqual([1, -1]);
    expect(sameBits(geometry.getAttribute('uv').array, uv), 'uv').toBe(true);
    expect(sameBits(geometry.getAttribute('normal').array, normals), 'normal').toBe(true);
    expect(material.normalMap).toBe(normal);
    expect(material.roughnessMap).toBe(srmf);
    expect(material.ior).toBe(1.5);
    expect(material.specularIntensity).toBe(1);
    surface.dispose();
  });
});
