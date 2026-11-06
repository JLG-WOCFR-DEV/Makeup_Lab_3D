import * as THREE from 'three';
import type { CollectionItem } from './product-collections';

/** Présentoirs procéduraux originaux. Les couleurs viennent du produit du look/catalogue. */
export function createProductModel(item: CollectionItem) {
  const root = new THREE.Group(); root.userData.productId = item.id;
  const dark = new THREE.MeshStandardMaterial({ color: '#373338', roughness: .3, metalness: .25 });
  const trim = new THREE.MeshStandardMaterial({ color: '#c2a994', metalness: .82, roughness: .28 });
  const color = item.product ? new THREE.Color().setRGB(...item.product.parameters.opticalTintLinear) : new THREE.Color('#252025');
  const pigment = new THREE.MeshStandardMaterial({ color, roughness: item.product?.parameters.roughness ?? .6 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); root.add(mesh); return mesh;
  };
  const cylinder = (radius: number, height: number, material: THREE.Material, y: number) => add(new THREE.CylinderGeometry(radius, radius, height, 48), material, 0, y);
  if (item.packaging === 'pan') {
    cylinder(.48, .11, dark, 0); cylinder(.42, .06, trim, .065); cylinder(.385, .035, pigment, .11);
    // Godet légèrement creusé, anneau de poudre, couvercle et miroir ouverts.
    const rim = add(new THREE.TorusGeometry(.395, .012, 8, 64), trim, 0, .125); rim.rotation.x = Math.PI / 2;
    const lid = new THREE.Group(); lid.position.set(0, .06, -.45); lid.rotation.x = -.28;
    const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(.48, .48, .07, 48), dark); lidMesh.rotation.x = Math.PI / 2; lidMesh.position.y = .46; lid.add(lidMesh);
    const mirror = new THREE.Mesh(new THREE.CircleGeometry(.4, 48), new THREE.MeshStandardMaterial({ color: '#b9c2c0', metalness: .94, roughness: .18 })); mirror.position.set(0, .46, .039); lid.add(mirror); root.add(lid);
  } else if (item.packaging === 'lipstick') {
    cylinder(.2, .65, dark, .325); cylinder(.205, .045, trim, .65); cylinder(.145, .27, trim, .8);
    const bullet = new THREE.CylinderGeometry(.126, .126, .51, 48, 6), positions = bullet.getAttribute('position');
    for (let i = 0; i < positions.count; i++) if (positions.getY(i) > .08) positions.setY(i, positions.getY(i) - positions.getX(i) * .75);
    bullet.computeVertexNormals(); add(bullet, pigment, 0, 1.13);
    const cap = cylinder(.21, .66, dark, .33); cap.position.x = .47; cap.position.z = -.08;
  } else if (item.packaging === 'lashes') {
    add(new THREE.BoxGeometry(1.04, .085, .8), dark);
    add(new THREE.BoxGeometry(.94, .02, .7), new THREE.MeshStandardMaterial({ color: '#e6ddd2', roughness: .8 }), 0, .05);
    for (const z of [-.18, .18]) for (let i = 0; i < 32; i++) {
      const t = i / 31, x = (t - .5) * .72, arc = Math.sin(t * Math.PI) * .08;
      const length = (item.lashStyle === 'volume' ? .22 : .16) + (item.lashStyle === 'cat-eye' ? t * .12 : Math.sin(t * Math.PI) * .06);
      const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, .07, z + arc), new THREE.Vector3(x * 1.1, .11, z + arc + length * .6), new THREE.Vector3(x * 1.16, .2, z + arc + length));
      add(new THREE.TubeGeometry(path, 8, .005, 4, false), dark);
    }
    trim.dispose(); pigment.dispose();
  } else if (item.packaging === 'pencil') {
    cylinder(.065, 1.1, dark, .55); cylinder(.069, .06, pigment, .04);
    add(new THREE.ConeGeometry(.065, .2, 12), trim, 0, 1.2); add(new THREE.ConeGeometry(.025, .09, 12), pigment, 0, 1.32);
  } else if (item.packaging === 'bottle') {
    add(new THREE.BoxGeometry(.46, .85, .34), pigment, 0, .45);
    add(new THREE.BoxGeometry(.47, .08, .35), trim, 0, .9);
    cylinder(.12, .28, dark, 1.08); add(new THREE.BoxGeometry(.26, .08, .12), dark, .07, 1.23);
  } else {
    cylinder(.16, .85, pigment, .425); cylinder(.165, .38, dark, 1.03); cylinder(.168, .04, trim, .84);
  }
  return root;
}
