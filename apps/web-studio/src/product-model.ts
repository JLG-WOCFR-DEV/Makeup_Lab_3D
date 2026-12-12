import * as THREE from 'three/webgpu';
import type { CollectionItem, Packaging } from './product-collections';

/**
 * Emballages procéduraux originaux : des bâtiments synchrones, teintés par produit, sans image ni asset.
 * Le même langage partout : laque sombre, métal champagne, verre épais, et la teinte toujours visible.
 */
interface Kit {
  root: THREE.Group;
  lacquer: THREE.Material;
  metal: THREE.Material;
  glass: THREE.Material;
  pigment: THREE.MeshStandardMaterial;
  add: (geometry: THREE.BufferGeometry, material: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh;
  turn: (profile: readonly Profile[], material: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh;
}
type Profile = [radius: number, y: number];
type Section = [halfWidth: number, halfDepth: number, y: number];

const turned = (profile: readonly Profile[], segments = 56) =>
  new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );
/** Section de superellipse : ronde à 2, carrée aux angles doux vers 4. */
function flask(sections: readonly Section[], roundness = 3.4, sides = 56) {
  const positions: number[] = [],
    indices: number[] = [];
  for (const [width, depth, y] of sections)
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2,
        c = Math.cos(angle),
        n = Math.sin(angle);
      positions.push(
        Math.sign(c) * Math.abs(c) ** (2 / roundness) * width,
        y,
        Math.sign(n) * Math.abs(n) ** (2 / roundness) * depth,
      );
    }
  for (let r = 0; r < sections.length - 1; r++)
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s,
        b = r * sides + ((s + 1) % sides),
        c = a + sides,
        d = b + sides;
      indices.push(a, c, b, b, c, d);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
/** Quart d'arrondi entre deux sections, pour les épaules et les pieds. */
function shoulder(from: Section, to: Section, steps = 7): Section[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (((i + 1) / steps) * Math.PI) / 2,
      s = Math.sin(t),
      c = 1 - Math.cos(t);
    return [
      from[0] + (to[0] - from[0]) * c,
      from[1] + (to[1] - from[1]) * c,
      from[2] + (to[2] - from[2]) * s,
    ] as Section;
  });
}
/** Boîte à angles doux, base et dessus fermés. */
const slab = (width: number, depth: number, height: number, roundness = 4.5, bevel = 0.012) =>
  flask(
    [
      [0, 0, 0],
      [width - bevel, depth - bevel, 0],
      [width, depth, bevel],
      [width, depth, height - bevel],
      [width - bevel, depth - bevel, height],
      [0, 0, height],
    ],
    roundness,
  );

/** Fard pressé : le relief embossé est ce qui distingue une poudre d'un aplat de couleur. */
function pressed(size: number, relief: (x: number, z: number) => number, round: boolean) {
  const steps = 72,
    positions: number[] = [],
    indices: number[] = [];
  for (let j = 0; j <= steps; j++)
    for (let i = 0; i <= steps; i++) {
      const u = (i / steps) * 2 - 1,
        v = (j / steps) * 2 - 1;
      const stretch = round ? Math.max(Math.abs(u), Math.abs(v)) / (Math.hypot(u, v) || 1) : 1,
        x = u * stretch * size,
        z = v * stretch * size;
      const edge = round ? Math.hypot(x, z) / size : Math.max(Math.abs(x), Math.abs(z)) / size;
      positions.push(x, relief(x / size, z / size) * Math.min(1, (1 - edge) * 9), z);
    }
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < steps; i++) {
      const a = j * (steps + 1) + i,
        b = a + 1,
        c = a + steps + 1,
        d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
const rosette = (x: number, z: number) => {
  const r = Math.hypot(x, z),
    a = Math.atan2(z, x);
  return 0.014 * Math.max(0, Math.cos(a * 8) * Math.sin(r * Math.PI * 2.5)) + 0.01 * Math.max(0, Math.cos(r * 22));
};
const quilted = (x: number, z: number) => 0.01 * Math.abs(Math.sin((x + z) * 11)) * Math.abs(Math.sin((x - z) * 11));
const swirl = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return 0.018 * Math.sin(Math.atan2(z, x) * 2 + r * 13) * (1 - r);
};

/** Miroir au reflet dégradé : la scène n'offre pas assez de contraste pour en dessiner un vrai. */
function mirror(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')!,
    colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const shade = THREE.MathUtils.clamp(0.5 + (position.getX(i) + position.getY(i)) * 0.34, 0.3, 0.82);
    colors.set([shade * 0.96, shade, shade], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.92, roughness: 0.12 }),
  );
}
function hingedLid(kit: Kit, shell: THREE.BufferGeometry, glass: THREE.BufferGeometry, reach: number, hingeY: number) {
  const lid = new THREE.Group();
  lid.position.set(0, hingeY, -reach);
  lid.rotation.x = -0.22;
  const case_ = new THREE.Mesh(shell, kit.lacquer);
  case_.rotation.x = Math.PI / 2;
  case_.position.set(0, reach, -0.04);
  const inner = mirror(glass);
  inner.position.set(0, reach, 0.012);
  lid.add(case_, inner);
  kit.root.add(lid);
  const hinge = kit.add(new THREE.CylinderGeometry(0.03, 0.03, reach * 0.5, 16), kit.metal, 0, hingeY, -reach - 0.01);
  hinge.rotation.z = Math.PI / 2;
}
const BUILD: Record<Packaging, (kit: Kit, item: CollectionItem) => void> = {
  pan(kit) {
    kit.turn(
      [
        [0, 0],
        [0.46, 0],
        [0.5, 0.025],
        [0.5, 0.11],
        [0.47, 0.14],
        [0, 0.14],
      ],
      kit.lacquer,
    );
    kit.turn(
      [
        [0.415, 0.14],
        [0.47, 0.14],
        [0.47, 0.155],
        [0.42, 0.155],
        [0.415, 0.13],
      ],
      kit.metal,
    );
    kit.add(pressed(0.42, rosette, true), kit.pigment, 0, 0.142);
    hingedLid(kit, slabRound(0.5, 0.05), new THREE.CircleGeometry(0.43, 56), 0.5, 0.15);
  },
  shadow(kit) {
    kit.add(slab(0.42, 0.42, 0.12), kit.lacquer);
    kit.add(
      flask(
        [
          [0.3, 0.3, 0.12],
          [0.34, 0.34, 0.12],
          [0.34, 0.34, 0.13],
          [0.3, 0.3, 0.13],
        ],
        6,
      ),
      kit.metal,
    );
    kit.add(pressed(0.31, quilted, false), kit.pigment, 0, 0.122);
    hingedLid(kit, slab(0.42, 0.42, 0.04), new THREE.PlaneGeometry(0.68, 0.68), 0.42, 0.13);
  },
  lipstick(kit) {
    const sleeve = (width: number, height: number, x = 0, z = 0) =>
      kit.add(slab(width, width, height, 3.2, 0.018), kit.lacquer, x, 0, z);
    sleeve(0.2, 0.54);
    kit.add(slab(0.205, 0.205, 0.05, 3.2, 0.006), kit.metal, 0, 0.54);
    kit.turn(
      [
        [0.15, 0.59],
        [0.15, 0.82],
        [0.14, 0.83],
        [0, 0.83],
      ],
      kit.metal,
    );
    // Biseau du raisin : la pointe se creuse d'un côté et garde son nez de l'autre.
    const bullet = new THREE.CylinderGeometry(0.122, 0.13, 0.6, 56, 16),
      positions = bullet.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i) + 0.3,
        x = positions.getX(i) / 0.13;
      if (y > 0.24) positions.setY(i, 0.24 + (y - 0.24) * (1 - (x + 1) * 0.42) - 0.3 + Math.max(0, -x) * 0.02);
    }
    bullet.computeVertexNormals();
    kit.add(bullet, kit.pigment, 0, 1.13);
    sleeve(0.22, 0.62, 0.42, -0.26);
    kit.add(slab(0.225, 0.225, 0.04, 3.2, 0.006), kit.metal, 0.42, 0, -0.26);
  },
  bottle(kit) {
    kit.add(
      flask([
        [0, 0, 0],
        [0.24, 0.14, 0],
        ...shoulder([0.24, 0.14, 0], [0.285, 0.175, 0.05]),
        [0.285, 0.175, 0.68],
        ...shoulder([0.285, 0.175, 0.68], [0.1, 0.1, 0.8]),
        [0.1, 0.1, 0.86],
        [0, 0, 0.86],
      ]),
      kit.glass,
    ).renderOrder = 1;
    // La paroi reste vide en bas et sur les côtés : le pied de verre fait la moitié de la beauté du flacon.
    kit.add(
      flask([
        [0, 0, 0.15],
        [0.205, 0.1, 0.15],
        ...shoulder([0.205, 0.1, 0.15], [0.232, 0.125, 0.19], 4),
        [0.232, 0.125, 0.62],
        ...shoulder([0.232, 0.125, 0.62], [0.09, 0.08, 0.72], 5),
        [0, 0, 0.72],
      ]),
      kit.pigment,
    );
    kit.add(
      flask([
        [0, 0, 0],
        [0.235, 0.135, 0],
        [0.235, 0.135, 0.014],
        [0, 0, 0.014],
      ]),
      kit.metal,
    );
    kit.add(new THREE.CylinderGeometry(0.112, 0.112, 0.06, 48), kit.lacquer, 0, 0.875);
    kit.add(
      flask(
        [
          [0, 0, 0.905],
          [0.15, 0.15, 0.905],
          [0.156, 0.156, 0.925],
          [0.156, 0.156, 1.22],
          ...shoulder([0.156, 0.156, 1.22], [0.132, 0.132, 1.255], 4),
          [0, 0, 1.255],
        ],
        3,
      ),
      kit.metal,
    );
  },
  dropper(kit) {
    kit.turn(
      [
        [0, 0],
        [0.25, 0],
        [0.285, 0.04],
        [0.285, 0.56],
        [0.25, 0.66],
        [0.12, 0.72],
        [0.11, 0.79],
        [0, 0.79],
      ],
      kit.glass,
    ).renderOrder = 1;
    kit.turn(
      [
        [0, 0.1],
        [0.235, 0.1],
        [0.25, 0.13],
        [0.25, 0.54],
        [0.2, 0.63],
        [0, 0.64],
      ],
      kit.pigment,
    );
    kit.turn(
      [
        [0.12, 0.78],
        [0.125, 0.9],
        [0.11, 0.91],
        [0, 0.91],
      ],
      kit.metal,
    );
    kit.turn(
      [
        [0.092, 0.91],
        [0.09, 1.0],
        [0.1, 1.06],
        [0.1, 1.16],
        [0.07, 1.25],
        [0, 1.27],
      ],
      kit.lacquer,
    );
  },
  wand(kit) {
    kit.turn(
      [
        [0, 0],
        [0.13, 0],
        [0.16, 0.03],
        [0.16, 0.66],
        [0.12, 0.7],
        [0, 0.7],
      ],
      kit.glass,
    ).renderOrder = 1;
    kit.turn(
      [
        [0, 0.09],
        [0.115, 0.09],
        [0.125, 0.12],
        [0.125, 0.62],
        [0.1, 0.65],
        [0, 0.65],
      ],
      kit.pigment,
    );
    kit.turn(
      [
        [0.1, 0.7],
        [0.16, 0.7],
        [0.16, 0.72],
        [0.1, 0.72],
      ],
      kit.lacquer,
    );
    kit.turn(
      [
        [0.15, 0.72],
        [0.156, 0.74],
        [0.156, 1.3],
        [0.13, 1.33],
        [0, 1.33],
      ],
      kit.metal,
    );
  },
  pot(kit) {
    kit.turn(
      [
        [0, 0],
        [0.38, 0],
        [0.42, 0.035],
        [0.42, 0.3],
        [0.4, 0.33],
        [0.33, 0.33],
        [0.33, 0.31],
        [0, 0.31],
      ],
      kit.glass,
    ).renderOrder = 1;
    kit.turn(
      [
        [0, 0.1],
        [0.33, 0.1],
        [0.35, 0.125],
        [0.35, 0.28],
        [0, 0.29],
      ],
      kit.pigment,
    );
    kit.add(pressed(0.33, swirl, true), kit.pigment, 0, 0.292);
    const lid = new THREE.Group();
    lid.position.set(0.44, 0.04, -0.42);
    lid.rotation.set(0.62, 0, -0.1);
    const shell = new THREE.Mesh(
      turned([
        [0.4, 0],
        [0.43, 0],
        [0.43, 0.14],
        [0.4, 0.17],
        [0, 0.17],
      ]),
      kit.lacquer,
    );
    const band = new THREE.Mesh(
      turned([
        [0.432, 0.05],
        [0.432, 0.1],
      ]),
      kit.metal,
    );
    lid.add(shell, band);
    kit.root.add(lid);
  },
  loose(kit) {
    kit.turn(
      [
        [0, 0],
        [0.42, 0],
        [0.46, 0.035],
        [0.46, 0.4],
        [0.42, 0.43],
        [0, 0.43],
      ],
      kit.glass,
    ).renderOrder = 1;
    kit.turn(
      [
        [0, 0.11],
        [0.38, 0.11],
        [0.39, 0.14],
        [0.39, 0.36],
        [0, 0.37],
      ],
      kit.pigment,
    );
    kit.turn(
      [
        [0.46, 0.43],
        [0.47, 0.45],
        [0.47, 0.6],
        [0.44, 0.63],
        [0.13, 0.635],
        [0.11, 0.66],
        [0.1, 0.74],
        [0.06, 0.78],
        [0, 0.79],
      ],
      kit.metal,
    );
  },
  mascara(kit) {
    kit.turn(
      [
        [0, 0],
        [0.1, 0],
        [0.122, 0.02],
        [0.122, 0.66],
        [0.1, 0.68],
        [0.06, 0.68],
        [0.06, 0.72],
        [0, 0.72],
      ],
      kit.lacquer,
      -0.17,
    );
    kit.turn(
      [
        [0.1, 0.55],
        [0.124, 0.55],
        [0.124, 0.6],
        [0.1, 0.6],
      ],
      kit.pigment,
      -0.17,
    );
    kit.turn(
      [
        [0, 0],
        [0.1, 0],
        [0.122, 0.02],
        [0.122, 0.58],
        [0.1, 0.6],
        [0, 0.6],
      ],
      kit.lacquer,
      0.19,
    );
    kit.turn(
      [
        [0.124, 0.56],
        [0.124, 0.6],
        [0.1, 0.62],
        [0.03, 0.625],
        [0.022, 0.9],
        [0, 0.9],
      ],
      kit.metal,
      0.19,
    );
    // Spirale de goupillon : un profil en dents suffit à lire la brosse.
    const bristles: Profile[] = [[0, 0.9]];
    for (let i = 0; i < 34; i++)
      bristles.push([(i % 2 ? 0.034 : 0.082) * Math.sin((Math.min(1, (34 - i) / 8) * Math.PI) / 2), 0.9 + i * 0.0132]);
    bristles.push([0, 1.36]);
    kit.turn(bristles, kit.pigment, 0.19);
  },
  pencil(kit) {
    const body = new THREE.CylinderGeometry(0.068, 0.068, 1.02, 6);
    kit.add(body, kit.pigment, 0, 0.55);
    kit.add(new THREE.CylinderGeometry(0.071, 0.071, 0.05, 6), kit.metal, 0, 0.1);
    kit.add(
      new THREE.ConeGeometry(0.066, 0.2, 6),
      new THREE.MeshStandardMaterial({ color: '#d8b98f', roughness: 0.7 }),
      0,
      1.16,
    );
    kit.add(new THREE.ConeGeometry(0.026, 0.08, 16), kit.pigment, 0, 1.25);
    kit.add(new THREE.CylinderGeometry(0.071, 0.071, 0.08, 6), kit.lacquer, 0, 0.04);
  },
  lashes(kit, item) {
    kit.add(slab(0.56, 0.44, 0.08, 5), kit.lacquer);
    kit.add(slab(0.53, 0.41, 0.008, 5, 0.002), kit.metal, 0, 0.076);
    kit.add(
      slab(0.5, 0.38, 0.012, 5, 0.003),
      new THREE.MeshStandardMaterial({ color: '#efe6dc', roughness: 0.75 }),
      0,
      0.082,
    );
    for (const z of [-0.18, 0.18]) {
      const band = new THREE.CatmullRomCurve3(
        Array.from({ length: 9 }, (_, i) => {
          const t = i / 8;
          return new THREE.Vector3((t - 0.5) * 0.76, 0.096, z + Math.sin(t * Math.PI) * 0.08);
        }),
      );
      kit.add(new THREE.TubeGeometry(band, 24, 0.009, 6, false), kit.pigment);
      for (let i = 0; i < 44; i++) {
        const t = i / 43,
          x = (t - 0.5) * 0.74,
          arc = Math.sin(t * Math.PI) * 0.08,
          fan = (t - 0.5) * 0.34;
        const length =
          (item.lashStyle === 'volume' ? 0.2 : 0.15) +
          (item.lashStyle === 'cat-eye' ? t * 0.12 : Math.sin(t * Math.PI) * 0.06);
        const path = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x, 0.096, z + arc),
          new THREE.Vector3(x + fan * 0.3, 0.12, z + arc + length * 0.6),
          new THREE.Vector3(x + fan * 0.7, 0.18, z + arc + length),
        );
        kit.add(new THREE.TubeGeometry(path, 6, 0.0042, 4, false), kit.pigment);
      }
    }
  },
};
const slabRound = (radius: number, height: number) =>
  turned([
    [0, 0],
    [radius - 0.012, 0],
    [radius, 0.012],
    [radius, height - 0.012],
    [radius - 0.012, height],
    [0, height],
  ]);

export function createProductModel(item: CollectionItem) {
  const root = new THREE.Group();
  root.userData.productId = item.id;
  const color = item.product
    ? new THREE.Color().setRGB(...item.product.parameters.opticalTintLinear)
    : new THREE.Color('#1d191c');
  const add: Kit['add'] = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  BUILD[item.packaging](
    {
      root,
      add,
      turn: (profile, material, x = 0, y = 0, z = 0) => add(turned(profile), material, x, y, z),
      lacquer: new THREE.MeshPhysicalMaterial({
        color: '#2a2327',
        roughness: 0.3,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
      metal: new THREE.MeshStandardMaterial({ color: '#d0b794', metalness: 0.95, roughness: 0.26 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.1,
        transmission: 1,
        thickness: 0.28,
        ior: 1.5,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      }),
      pigment: new THREE.MeshStandardMaterial({ color, roughness: item.product?.parameters.roughness ?? 0.6 }),
    },
    item,
  );
  return root;
}
