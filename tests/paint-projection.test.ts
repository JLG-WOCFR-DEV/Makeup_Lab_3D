import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';

function skin() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute('uv1', new THREE.Float32BufferAttribute([0.2, 0.2, 0.4, 0.2, 0.2, 0.4], 2));
  geometry.setIndex([0, 1, 2]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  const surface = Object.assign(Object.create(AvatarSurface.prototype) as AvatarSurface, {
    id: 'metahuman',
    paintMesh: mesh,
    root,
  });
  return { mesh, root, surface };
}

describe('projection du point peint sur le visage affiché', () => {
  it('retrouve la même UV après projection sur un triangle animé', () => {
    const { mesh, surface } = skin();
    mesh.geometry.morphTargetsRelative = true;
    mesh.geometry.morphAttributes.position = [new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2, 0, 0, 2], 3)];
    mesh.updateMorphTargets();
    mesh.morphTargetInfluences![0] = 1;
    const uv = { u: 0.25, v: 0.75 };
    const point = surface.paintWorldPoint(uv)!;
    expect(point.z).toBeCloseTo(2, 6);
    const hit = new THREE.Raycaster(
      point.clone().add(new THREE.Vector3(0, 0, 1)),
      new THREE.Vector3(0, 0, -1),
    ).intersectObject(mesh)[0]!;
    const picked = surfacePaintUV(hit, false)!;
    expect(picked.u).toBeCloseTo(uv.u, 6);
    expect(picked.v).toBeCloseTo(uv.v, 6);
  });
  it('retrouve une paupière prolongée dont UV1 est volontairement invalide', () => {
    const { mesh, surface } = skin();
    mesh.geometry.getAttribute('uv1').setXY(2, -2, 3);
    mesh.geometry.setAttribute(
      'lidUV',
      new THREE.Float32BufferAttribute([0.2, 0.2, 1, 0, 0.4, 0.2, 1, 0, 0.2, 0.4, 1, 1], 4),
    );
    const point = surface.paintWorldPoint({ u: 0.25, v: 0.75 });
    expect(point).not.toBeNull();
    expect(point!.x).toBeCloseTo(0.25, 6);
    expect(point!.y).toBeCloseTo(0.25, 6);
  });
  it('refuse le triangle de couture arrière comme le picking de peinture', () => {
    const { mesh, surface } = skin();
    mesh.geometry.setAttribute('uv1', new THREE.Float32BufferAttribute([-2, 3, -2, 3, -2, 3], 2));
    mesh.geometry.setAttribute('neckUV', new THREE.Float32BufferAttribute([0.5, 0.02, 0.59, 0.02, 0.5, 0.1], 2));
    mesh.geometry.setAttribute('neckPaintValid', new THREE.Float32BufferAttribute([1, 1, 1], 1));
    expect(surface.paintWorldPoint({ u: 0.52, v: 0.04 })).toBeNull();
  });
});
