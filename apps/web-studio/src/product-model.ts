import * as THREE from 'three';
import type { CollectionItem, Packaging } from './product-collections';

/**
 * Emballages procéduraux originaux : des bâtiments synchrones, teintés par produit, sans image ni asset.
 * Le même langage partout : laque sombre, métal champagne, verre épais, et la teinte toujours visible.
 */
interface Kit {
  root: THREE.Group; lacquer: THREE.Material; metal: THREE.Material; glass: THREE.Material; pigment: THREE.MeshStandardMaterial;
  add: (geometry: THREE.BufferGeometry, material: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh;
  turn: (profile: readonly Profile[], material: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh;
}
type Profile = [radius: number, y: number];
type Section = [halfWidth: number, halfDepth: number, y: number];

const turned = (profile: readonly Profile[], segments = 56) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
/** Section de superellipse : ronde à 2, carrée aux angles doux vers 4. */
function flask(sections: readonly Section[], roundness = 3.4, sides = 56) {
  const positions: number[] = [], indices: number[] = [];
  for (const [width, depth, y] of sections) for (let s = 0; s < sides; s++) {
    const angle = s / sides * Math.PI * 2, c = Math.cos(angle), n = Math.sin(angle);
    positions.push(Math.sign(c) * Math.abs(c) ** (2 / roundness) * width, y, Math.sign(n) * Math.abs(n) ** (2 / roundness) * depth);
  }
  for (let r = 0; r < sections.length - 1; r++) for (let s = 0; s < sides; s++) {
    const a = r * sides + s, b = r * sides + (s + 1) % sides, c = a + sides, d = b + sides;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}
/** Quart d'arrondi entre deux sections, pour les épaules et les pieds. */
function shoulder(from: Section, to: Section, steps = 7): Section[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps * Math.PI / 2, s = Math.sin(t), c = 1 - Math.cos(t);
    return [from[0] + (to[0] - from[0]) * c, from[1] + (to[1] - from[1]) * c, from[2] + (to[2] - from[2]) * s] as Section;
  });
}
/** Boîte à angles doux, base et dessus fermés. */
const slab = (width: number, depth: number, height: number, roundness = 4.5, bevel = .012) => flask([[0, 0, 0], [width - bevel, depth - bevel, 0], [width, depth, bevel], [width, depth, height - bevel], [width - bevel, depth - bevel, height], [0, 0, height]], roundness);

/** Fard pressé : le relief embossé est ce qui distingue une poudre d'un aplat de couleur. */
function pressed(size: number, relief: (x: number, z: number) => number, round: boolean) {
  const steps = 72, positions: number[] = [], indices: number[] = [];
  for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) {
    const u = i / steps * 2 - 1, v = j / steps * 2 - 1;
    const stretch = round ? Math.max(Math.abs(u), Math.abs(v)) / (Math.hypot(u, v) || 1) : 1, x = u * stretch * size, z = v * stretch * size;
    const edge = round ? Math.hypot(x, z) / size : Math.max(Math.abs(x), Math.abs(z)) / size;
    positions.push(x, relief(x / size, z / size) * Math.min(1, (1 - edge) * 9), z);
  }
  for (let j = 0; j < steps; j++) for (let i = 0; i < steps; i++) {
    const a = j * (steps + 1) + i, b = a + 1, c = a + steps + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}
const rosette = (x: number, z: number) => { const r = Math.hypot(x, z), a = Math.atan2(z, x); return .014 * Math.max(0, Math.cos(a * 8) * Math.sin(r * Math.PI * 2.5)) + .01 * Math.max(0, Math.cos(r * 22)); };
const quilted = (x: number, z: number) => .01 * Math.abs(Math.sin((x + z) * 11)) * Math.abs(Math.sin((x - z) * 11));
const swirl = (x: number, z: number) => { const r = Math.hypot(x, z); return .018 * Math.sin(Math.atan2(z, x) * 2 + r * 13) * (1 - r); };

/** Miroir au reflet dégradé : la scène n'offre pas assez de contraste pour en dessiner un vrai. */
function mirror(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')!, colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const shade = THREE.MathUtils.clamp(.5 + (position.getX(i) + position.getY(i)) * .34, .3, .82);
    colors.set([shade * .96, shade, shade], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .92, roughness: .12 }));
}
function hingedLid(kit: Kit, shell: THREE.BufferGeometry, glass: THREE.BufferGeometry, reach: number, hingeY: number) {
  const lid = new THREE.Group(); lid.position.set(0, hingeY, -reach); lid.rotation.x = -.22;
  const case_ = new THREE.Mesh(shell, kit.lacquer); case_.rotation.x = Math.PI / 2; case_.position.set(0, reach, -.04);
  const inner = mirror(glass); inner.position.set(0, reach, .012);
  lid.add(case_, inner); kit.root.add(lid);
  const hinge = kit.add(new THREE.CylinderGeometry(.03, .03, reach * .5, 16), kit.metal, 0, hingeY, -reach - .01); hinge.rotation.z = Math.PI / 2;
}
const BUILD: Record<Packaging, (kit: Kit, item: CollectionItem) => void> = {
  pan(kit) {
    kit.turn([[0, 0], [.46, 0], [.5, .025], [.5, .11], [.47, .14], [0, .14]], kit.lacquer);
    kit.turn([[.415, .14], [.47, .14], [.47, .155], [.42, .155], [.415, .13]], kit.metal);
    kit.add(pressed(.42, rosette, true), kit.pigment, 0, .142);
    hingedLid(kit, slabRound(.5, .05), new THREE.CircleGeometry(.43, 56), .5, .15);
  },
  shadow(kit) {
    kit.add(slab(.42, .42, .12), kit.lacquer);
    kit.add(flask([[.3, .3, .12], [.34, .34, .12], [.34, .34, .13], [.3, .3, .13]], 6), kit.metal);
    kit.add(pressed(.31, quilted, false), kit.pigment, 0, .122);
    hingedLid(kit, slab(.42, .42, .04), new THREE.PlaneGeometry(.68, .68), .42, .13);
  },
  lipstick(kit) {
    const sleeve = (width: number, height: number, x = 0, z = 0) => kit.add(slab(width, width, height, 3.2, .018), kit.lacquer, x, 0, z);
    sleeve(.2, .54);
    kit.add(slab(.205, .205, .05, 3.2, .006), kit.metal, 0, .54);
    kit.turn([[.15, .59], [.15, .82], [.14, .83], [0, .83]], kit.metal);
    // Biseau du raisin : la pointe se creuse d'un côté et garde son nez de l'autre.
    const bullet = new THREE.CylinderGeometry(.122, .13, .6, 56, 16), positions = bullet.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i) + .3, x = positions.getX(i) / .13;
      if (y > .24) positions.setY(i, .24 + (y - .24) * (1 - (x + 1) * .42) - .3 + Math.max(0, -x) * .02);
    }
    bullet.computeVertexNormals(); kit.add(bullet, kit.pigment, 0, 1.13);
    sleeve(.22, .62, .42, -.26);
    kit.add(slab(.225, .225, .04, 3.2, .006), kit.metal, .42, 0, -.26);
  },
  bottle(kit) {
    kit.add(flask([[0, 0, 0], [.24, .14, 0], ...shoulder([.24, .14, 0], [.285, .175, .05]), [.285, .175, .68], ...shoulder([.285, .175, .68], [.1, .1, .8]), [.1, .1, .86], [0, 0, .86]]), kit.glass).renderOrder = 1;
    // La paroi reste vide en bas et sur les côtés : le pied de verre fait la moitié de la beauté du flacon.
    kit.add(flask([[0, 0, .15], [.205, .1, .15], ...shoulder([.205, .1, .15], [.232, .125, .19], 4), [.232, .125, .62], ...shoulder([.232, .125, .62], [.09, .08, .72], 5), [0, 0, .72]]), kit.pigment);
    kit.add(flask([[0, 0, 0], [.235, .135, 0], [.235, .135, .014], [0, 0, .014]]), kit.metal);
    kit.add(new THREE.CylinderGeometry(.112, .112, .06, 48), kit.lacquer, 0, .875);
    kit.add(flask([[0, 0, .905], [.15, .15, .905], [.156, .156, .925], [.156, .156, 1.22], ...shoulder([.156, .156, 1.22], [.132, .132, 1.255], 4), [0, 0, 1.255]], 3), kit.metal);
  },
  dropper(kit) {
    kit.turn([[0, 0], [.25, 0], [.285, .04], [.285, .56], [.25, .66], [.12, .72], [.11, .79], [0, .79]], kit.glass).renderOrder = 1;
    kit.turn([[0, .1], [.235, .1], [.25, .13], [.25, .54], [.2, .63], [0, .64]], kit.pigment);
    kit.turn([[.12, .78], [.125, .9], [.11, .91], [0, .91]], kit.metal);
    kit.turn([[.092, .91], [.09, 1.0], [.1, 1.06], [.1, 1.16], [.07, 1.25], [0, 1.27]], kit.lacquer);
  },
  wand(kit) {
    kit.turn([[0, 0], [.13, 0], [.16, .03], [.16, .66], [.12, .7], [0, .7]], kit.glass).renderOrder = 1;
    kit.turn([[0, .09], [.115, .09], [.125, .12], [.125, .62], [.1, .65], [0, .65]], kit.pigment);
    kit.turn([[.1, .7], [.16, .7], [.16, .72], [.1, .72]], kit.lacquer);
    kit.turn([[.15, .72], [.156, .74], [.156, 1.3], [.13, 1.33], [0, 1.33]], kit.metal);
  },
  pot(kit) {
    kit.turn([[0, 0], [.38, 0], [.42, .035], [.42, .3], [.4, .33], [.33, .33], [.33, .31], [0, .31]], kit.glass).renderOrder = 1;
    kit.turn([[0, .1], [.33, .1], [.35, .125], [.35, .28], [0, .29]], kit.pigment);
    kit.add(pressed(.33, swirl, true), kit.pigment, 0, .292);
    const lid = new THREE.Group(); lid.position.set(.44, .04, -.42); lid.rotation.set(.62, 0, -.1);
    const shell = new THREE.Mesh(turned([[.4, 0], [.43, 0], [.43, .14], [.4, .17], [0, .17]]), kit.lacquer);
    const band = new THREE.Mesh(turned([[.432, .05], [.432, .1]]), kit.metal);
    lid.add(shell, band); kit.root.add(lid);
  },
  loose(kit) {
    kit.turn([[0, 0], [.42, 0], [.46, .035], [.46, .4], [.42, .43], [0, .43]], kit.glass).renderOrder = 1;
    kit.turn([[0, .11], [.38, .11], [.39, .14], [.39, .36], [0, .37]], kit.pigment);
    kit.turn([[.46, .43], [.47, .45], [.47, .6], [.44, .63], [.13, .635], [.11, .66], [.1, .74], [.06, .78], [0, .79]], kit.metal);
  },
  mascara(kit) {
    kit.turn([[0, 0], [.1, 0], [.122, .02], [.122, .66], [.1, .68], [.06, .68], [.06, .72], [0, .72]], kit.lacquer, -.17);
    kit.turn([[.1, .55], [.124, .55], [.124, .6], [.1, .6]], kit.pigment, -.17);
    kit.turn([[0, 0], [.1, 0], [.122, .02], [.122, .58], [.1, .6], [0, .6]], kit.lacquer, .19);
    kit.turn([[.124, .56], [.124, .6], [.1, .62], [.03, .625], [.022, .9], [0, .9]], kit.metal, .19);
    // Spirale de goupillon : un profil en dents suffit à lire la brosse.
    const bristles: Profile[] = [[0, .9]]; for (let i = 0; i < 34; i++) bristles.push([(i % 2 ? .034 : .082) * Math.sin(Math.min(1, (34 - i) / 8) * Math.PI / 2), .9 + i * .0132]);
    bristles.push([0, 1.36]); kit.turn(bristles, kit.pigment, .19);
  },
  pencil(kit) {
    const body = new THREE.CylinderGeometry(.068, .068, 1.02, 6);
    kit.add(body, kit.pigment, 0, .55);
    kit.add(new THREE.CylinderGeometry(.071, .071, .05, 6), kit.metal, 0, .1);
    kit.add(new THREE.ConeGeometry(.066, .2, 6), new THREE.MeshStandardMaterial({ color: '#d8b98f', roughness: .7 }), 0, 1.16);
    kit.add(new THREE.ConeGeometry(.026, .08, 16), kit.pigment, 0, 1.25);
    kit.add(new THREE.CylinderGeometry(.071, .071, .08, 6), kit.lacquer, 0, .04);
  },
  lashes(kit, item) {
    kit.add(slab(.56, .44, .08, 5), kit.lacquer);
    kit.add(slab(.53, .41, .008, 5, .002), kit.metal, 0, .076);
    kit.add(slab(.5, .38, .012, 5, .003), new THREE.MeshStandardMaterial({ color: '#efe6dc', roughness: .75 }), 0, .082);
    for (const z of [-.18, .18]) {
      const band = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return new THREE.Vector3((t - .5) * .76, .096, z + Math.sin(t * Math.PI) * .08); }));
      kit.add(new THREE.TubeGeometry(band, 24, .009, 6, false), kit.pigment);
      for (let i = 0; i < 44; i++) {
        const t = i / 43, x = (t - .5) * .74, arc = Math.sin(t * Math.PI) * .08, fan = (t - .5) * .34;
        const length = (item.lashStyle === 'volume' ? .2 : .15) + (item.lashStyle === 'cat-eye' ? t * .12 : Math.sin(t * Math.PI) * .06);
        const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, .096, z + arc), new THREE.Vector3(x + fan * .3, .12, z + arc + length * .6), new THREE.Vector3(x + fan * .7, .18, z + arc + length));
        kit.add(new THREE.TubeGeometry(path, 6, .0042, 4, false), kit.pigment);
      }
    }
  },
};
const slabRound = (radius: number, height: number) => turned([[0, 0], [radius - .012, 0], [radius, .012], [radius, height - .012], [radius - .012, height], [0, height]]);

export function createProductModel(item: CollectionItem) {
  const root = new THREE.Group(); root.userData.productId = item.id;
  const color = item.product ? new THREE.Color().setRGB(...item.product.parameters.opticalTintLinear) : new THREE.Color('#1d191c');
  const add: Kit['add'] = (geometry, material, x = 0, y = 0, z = 0) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); root.add(mesh); return mesh; };
  BUILD[item.packaging]({
    root, add, turn: (profile, material, x = 0, y = 0, z = 0) => add(turned(profile), material, x, y, z),
    lacquer: new THREE.MeshPhysicalMaterial({ color: '#2a2327', roughness: .3, clearcoat: 1, clearcoatRoughness: .12 }),
    metal: new THREE.MeshStandardMaterial({ color: '#d0b794', metalness: .95, roughness: .26 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .1, transmission: 1, thickness: .28, ior: 1.5, clearcoat: 1, clearcoatRoughness: .06 }),
    pigment: new THREE.MeshStandardMaterial({ color, roughness: item.product?.parameters.roughness ?? .6 }),
  }, item);
  return root;
}
