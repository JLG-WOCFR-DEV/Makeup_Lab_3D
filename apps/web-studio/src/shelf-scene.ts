import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CosmeticProduct } from '../../../packages/domain/src';
import { BRUSH_PRESETS } from './brush-presets';
import { createBrushModel, disposeBrushModel } from './brush-model';
import { createProductModel } from './product-model';
import { PRODUCT_COLLECTIONS, type CollectionItem } from './product-collections';
import {
  BRUSH_CELL,
  KIT_CELL,
  SHELF_CELLS,
  SHELF_COLUMNS,
  SHELF_ROWS,
  kitCollection,
  type ShelfCell,
} from './shelf-categories';
import layout from './data/shelf-layout.json';

export interface ShelfRect {
  left: number;
  top: number;
  width: number;
  height: number;
}
const { cellWidth: CELL_WIDTH, cellHeight: CELL_HEIGHT, depth: DEPTH, board: BOARD } = layout,
  FOV = 20,
  TILT = 0.09;
const HEIGHT = SHELF_ROWS * CELL_HEIGHT;
const SCALE: Record<CollectionItem['packaging'], number> = {
  pan: 0.4,
  shadow: 0.46,
  lipstick: 0.56,
  bottle: 0.62,
  dropper: 0.62,
  wand: 0.62,
  pot: 0.46,
  loose: 0.46,
  mascara: 0.62,
  pencil: 0.62,
  lashes: 0.46,
};
const left = (cell: ShelfCell) => (cell.column - SHELF_COLUMNS / 2) * CELL_WIDTH;
const floor = (cell: ShelfCell) => HEIGHT / 2 - (cell.row + 1) * CELL_HEIGHT + BOARD / 2;

const place = (item: CollectionItem, x: number, y: number, z: number, scale = SCALE[item.packaging]) => {
  const model = createProductModel(item);
  model.scale.setScalar(scale);
  model.position.set(x, y, z);
  model.rotation.y = -0.3;
  // Les emballages à plat se présentent de face, sinon on ne voit que leur tranche.
  if (item.packaging === 'lashes') {
    model.rotation.set(0.8, 0.1, 0);
    model.position.y += 0.22;
  }
  if (item.packaging === 'pan' || item.packaging === 'shadow') {
    model.rotation.set(0.62, -0.2, 0);
    model.position.y += 0.17;
  }
  return model;
};
/** Trois objets d'un rayon, de formes différentes tant que le rayon en a : on doit voir ce qu'il contient. */
function sample(items: readonly CollectionItem[]) {
  const chosen = items
    .filter((item, i) => items.findIndex(other => other.packaging === item.packaging) === i)
    .slice(0, 3);
  const others = items.filter(item => !chosen.includes(item));
  while (chosen.length < 3 && others.length) chosen.push(others.splice(Math.floor(others.length / 2), 1)[0]!);
  return chosen;
}

function potBrushes(cell: ShelfCell) {
  const group = new THREE.Group(),
    x = left(cell) + CELL_WIDTH / 2,
    y = floor(cell);
  BRUSH_PRESETS.filter(preset => !preset.pending)
    .slice(0, 5)
    .forEach((preset, i) => {
      const brush = createBrushModel(preset),
        lean = (i - 2) * 0.13;
      brush.scale.setScalar(0.27);
      brush.position.set(x + lean * 0.9, y + 0.46, i % 2 ? -0.06 : 0.06);
      brush.rotation.z = -lean;
      group.add(brush);
    });
  return group;
}
function kitProducts(cell: ShelfCell, products: readonly CosmeticProduct[]) {
  const group = new THREE.Group(),
    x = left(cell) + (cell.span * CELL_WIDTH) / 2,
    y = floor(cell) + 0.07,
    width = cell.span * CELL_WIDTH - 0.9;
  kitCollection(products)
    .items.slice(0, 6)
    .forEach((item, i, all) =>
      group.add(
        place(
          item,
          x + ((i - (all.length - 1) / 2) * width) / Math.max(all.length - 1, 2),
          y,
          -0.02,
          SCALE[item.packaging] * 0.68,
        ),
      ),
    );
  return group;
}
const release = (root: THREE.Object3D) => {
  root.traverse(object => {
    if (object instanceof THREE.Mesh) (object.material as THREE.MeshBasicMaterial).map?.dispose();
  });
  disposeBrushModel(root);
};
/** Plans d'ombre seuls : le meuble est cuit, seule l'ombre des produits s'y ajoute. */
function catchers() {
  const group = new THREE.Group(),
    material = new THREE.ShadowMaterial({ opacity: 0.22 });
  const plane = (width: number, height: number, x: number, y: number, z: number, flat: boolean) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const cell of SHELF_CELLS) {
    const width = cell.span * CELL_WIDTH - BOARD,
      x = left(cell) + (cell.span * CELL_WIDTH) / 2;
    plane(width, DEPTH, x, floor(cell) + 0.002, 0, true);
    plane(width, CELL_HEIGHT - BOARD, x, floor(cell) + (CELL_HEIGHT - BOARD) / 2, -DEPTH / 2 + 0.012, false);
  }
  return group;
}

/** Meuble Blender `atelier-shelf-v1`, produits du catalogue posés dans ses niches. */
export class ShelfScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
  private root = new THREE.Group();
  private environment: THREE.WebGLRenderTarget;
  private observer: ResizeObserver;
  private bounds: THREE.Box3 | null = null;
  private disposed = false;
  constructor(
    private host: HTMLElement,
    private products: readonly CosmeticProduct[],
    private placed: (rects: ShelfRect[]) => void,
    private lost: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pmrem = new THREE.PMREMGenerator(this.renderer),
      room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.55;
    room.dispose();
    pmrem.dispose();
    const key = new THREE.DirectionalLight('#fff4ea', 2.2);
    key.position.set(-1.6, 1.6, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.radius = 5;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 22 });
    this.scene.add(key, this.root);
    host.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', this.onLost);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    void this.load();
  }
  private onLost = (event: Event) => {
    event.preventDefault();
    this.lost();
  };
  private async load() {
    try {
      const { scene: model } = await new GLTFLoader().loadAsync(layout.url);
      if (this.disposed) {
        release(model);
        return;
      }
      model.updateMatrixWorld(true);
      // Le corps garde la lumière de sa cuisson ; il ne projette rien, pour ne pas assombrir deux fois ses niches.
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const material = object.material as THREE.MeshStandardMaterial;
        if (material.map) {
          object.material = new THREE.MeshBasicMaterial({ map: material.map, toneMapped: false });
          material.dispose();
        } else if (material.name === 'mirror') {
          material.color.set('#67716f');
          material.metalness = 0.25;
          material.roughness = 0.32;
        }
        if (!material.map) object.castShadow = object.parent?.name !== 'shelf-brass' && object.name !== 'shelf-brass';
      });
      this.root.add(model, catchers());
      this.fill(this.products);
      this.root.updateMatrixWorld(true);
      this.bounds = new THREE.Box3().setFromObject(model);
      this.resize();
    } catch {
      if (!this.disposed) this.lost();
    }
  }
  private fill(products: readonly CosmeticProduct[]) {
    const items = new THREE.Group();
    for (const cell of SHELF_CELLS) {
      if (cell.id === BRUSH_CELL) {
        items.add(potBrushes(cell));
        continue;
      }
      if (cell.id === KIT_CELL) {
        items.add(kitProducts(cell, products));
        continue;
      }
      const chosen = sample(PRODUCT_COLLECTIONS.find(collection => collection.id === cell.id)!.items);
      chosen.forEach((item, i) =>
        items.add(
          place(
            item,
            left(cell) + CELL_WIDTH / 2 + (i - (chosen.length - 1) / 2) * CELL_WIDTH * 0.31,
            floor(cell),
            0.08,
          ),
        ),
      );
    }
    items.traverse(object => {
      if (object instanceof THREE.Mesh) object.castShadow = true;
    });
    this.root.add(items);
  }
  private resize = () => {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height || !this.bounds) return;
    const size = this.bounds.getSize(new THREE.Vector3()),
      center = this.bounds.getCenter(new THREE.Vector3());
    const slope = Math.tan(THREE.MathUtils.degToRad(FOV) / 2),
      distance = Math.max(size.y / 2 / slope, size.x / 2 / slope / (width / height)) * 1.04 + DEPTH / 2;
    this.camera.aspect = width / height;
    this.camera.position.set(center.x, center.y + Math.sin(TILT) * distance, Math.cos(TILT) * distance);
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
    this.placed(SHELF_CELLS.map(cell => this.rect(cell, width, height)));
  };
  /** Les boutons suivent les ouvertures du meuble : clavier et lecteurs d'écran n'ont pas besoin du canvas. */
  private rect(cell: ShelfCell, width: number, height: number): ShelfRect {
    const x = left(cell),
      y = floor(cell),
      inset = BOARD / 2 + 0.012,
      corners = [
        [x + inset, y],
        [x + cell.span * CELL_WIDTH - inset, y + CELL_HEIGHT - BOARD],
      ].map(([px, py]) => new THREE.Vector3(px, py, DEPTH / 2 + 0.06).project(this.camera));
    const [low, high] = corners as [THREE.Vector3, THREE.Vector3];
    return {
      left: ((low.x + 1) / 2) * width,
      top: ((1 - high.y) / 2) * height,
      width: ((high.x - low.x) / 2) * width,
      height: ((high.y - low.y) / 2) * height,
    };
  }
  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    release(this.root);
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
