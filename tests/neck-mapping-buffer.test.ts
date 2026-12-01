import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { loadNeckMapping } from '../apps/web-studio/src/neck-mapping';
import { sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';

it('partage le buffer du cou sans changer ses valeurs ni les attributs natifs', async () => {
  const coords = new Float32Array([0.1, 0.1, 0.11, 0.12, -1, -1]),
    uv = new Float32Array([0.2, 0.3, 0.4, 0.5, -1, -1]);
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
    .setAttribute('uv1', new THREE.BufferAttribute(uv, 2))
    .setIndex([0, 1, 2]);
  const meta = {
    model: 'neck-mapping-v1',
    geometrySha256: 'geometry',
    vertices: 3,
    bytes: coords.byteLength,
    file: 'neck-uv.123456789abc.bin',
    sha256: await sha256(new Uint8Array(coords.buffer)),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('.json') ? new Response(JSON.stringify(meta)) : new Response(coords.buffer),
    ),
  );
  try {
    await loadNeckMapping(new THREE.Mesh(geometry), '/assets/', 'geometry');
    const neck = geometry.getAttribute('neckUV') as THREE.InterleavedBufferAttribute;
    const valid = geometry.getAttribute('neckPaintValid') as THREE.InterleavedBufferAttribute;
    const face = geometry.getAttribute('facePaintValid') as THREE.InterleavedBufferAttribute;
    expect(neck.data).toBe(valid.data);
    expect(neck.data).toBe(face.data);
    const actual = new Float32Array(Array.from({ length: 3 }, (_, i) => [neck.getX(i), neck.getY(i)]).flat());
    expect(sameBits(coords, actual)).toBe(true);
    expect(geometry.getAttribute('uv1').array).toBe(uv);
    expect([valid.getX(0), valid.getX(1), valid.getX(2)]).toEqual([1, 1, 0]);
    face.setX(2, 1);
    face.needsUpdate = true;
    expect(valid.getX(2)).toBe(0);
    expect(neck.getX(2)).toBe(-1);
    expect(face.getX(2)).toBe(1);
  } finally {
    vi.unstubAllGlobals();
    geometry.dispose();
  }
});
