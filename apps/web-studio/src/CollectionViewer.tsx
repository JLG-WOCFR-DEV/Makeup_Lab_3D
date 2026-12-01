import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw, RotateCw } from 'lucide-react';
import { createProductModel } from './product-model';
import { disposeBrushModel } from './brush-model';
import type { CollectionItem } from './product-collections';

class CollectionScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  private controls: OrbitControls;
  private observer: ResizeObserver;
  private models = new THREE.Group();
  private environment: THREE.WebGLRenderTarget;
  private start: { x: number; y: number } | null = null;
  constructor(
    private host: HTMLDivElement,
    private select: (id: string) => void,
    private lost: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer),
      room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    room.dispose();
    pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#938582', 2));
    const key = new THREE.DirectionalLight('#ffffff', 3);
    key.position.set(2, 5, 4);
    this.scene.add(key, this.models);
    this.host.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', this.onLost);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.enableDamping = false;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = 1.48;
    this.controls.addEventListener('change', this.render);
    this.renderer.domElement.addEventListener('pointerdown', this.down);
    this.renderer.domElement.addEventListener('pointerup', this.up);
    this.reset();
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
  }
  private onLost = (event: Event) => {
    event.preventDefault();
    this.lost();
  };
  private down = (event: PointerEvent) => {
    this.start = { x: event.clientX, y: event.clientY };
  };
  private up = (event: PointerEvent) => {
    if (!this.start || Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y) > 5) return;
    this.start = null;
    const bounds = this.renderer.domElement.getBoundingClientRect(),
      ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY - bounds.top) / bounds.height) * 2,
      ),
      this.camera,
    );
    let hit: THREE.Object3D | null = ray.intersectObject(this.models, true)[0]?.object ?? null;
    while (hit && !hit.userData.productId) hit = hit.parent;
    if (hit) this.select(hit.userData.productId);
  };
  private resize = () => {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.render();
  };
  private render = () => this.renderer.render(this.scene, this.camera);
  reset = () => {
    this.camera.position.set(2.2, 3.8, 6.5);
    this.controls.target.set(0, 0.25, 0);
    this.controls.update();
    this.render();
  };
  rotate = (angle: number) => {
    const offset = this.camera.position
      .clone()
      .sub(this.controls.target)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.render();
  };
  setItems(items: readonly CollectionItem[], selected: string) {
    disposeBrushModel(this.models);
    this.models.clear();
    const columns = Math.min(3, items.length),
      rows = Math.ceil(items.length / columns);
    items.forEach((item, i) => {
      const model = createProductModel(item);
      model.position.set(
        ((i % columns) - (columns - 1) / 2) * 1.2,
        0,
        (Math.floor(i / columns) - (rows - 1) / 2) * 1.4,
      );
      if (item.id === selected) {
        model.position.y = 0.12;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.51, 0.015, 8, 60),
          new THREE.MeshBasicMaterial({ color: '#8b4056' }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.03;
        model.add(ring);
      }
      this.models.add(model);
    });
    this.render();
  }
  dispose() {
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.render);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.down);
    this.renderer.domElement.removeEventListener('pointerup', this.up);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    disposeBrushModel(this.models);
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

export default function CollectionViewer({
  items,
  selected,
  onSelect,
}: {
  items: readonly CollectionItem[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<CollectionScene | null>(null),
    select = useRef(onSelect);
  const [error, setError] = useState(false);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    try {
      scene.current = new CollectionScene(
        host.current!,
        id => select.current(id),
        () => setError(true),
      );
    } catch {
      setError(true);
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    scene.current?.setItems(items, selected);
  }, [items, selected]);
  return (
    <div className="collection-viewer">
      <div ref={host} className="collection-canvas" />
      {error && (
        <p role="status" className="collection-error">
          Aperçu 3D indisponible. Les produits restent accessibles ci-dessous.
        </p>
      )}
      <div className="collection-view-actions">
        <span>Glisser pour tourner</span>
        <button disabled={error} aria-label="Tourner la collection" onClick={() => scene.current?.rotate(0.4)}>
          <RotateCw size={16} />
        </button>
        <button disabled={error} aria-label="Recentrer la collection" onClick={() => scene.current?.reset()}>
          <RotateCcw size={16} />
        </button>
      </div>
    </div>
  );
}
