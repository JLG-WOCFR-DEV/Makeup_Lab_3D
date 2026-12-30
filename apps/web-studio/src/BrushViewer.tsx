import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { createBrushModel, disposeBrushModel } from './brush-model';
import type { BrushPreset } from './brush-presets';
import { graphicsProfile, preferredGraphics, type GraphicsLevel, type GraphicsProfile } from './graphics-quality';

class Preview {
  private renderer: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 30);
  private controls: OrbitControls;
  private observer: ResizeObserver;
  private model: THREE.Group | null = null;
  private brushId: string | null = null;
  private environment: THREE.RenderTarget | null = null;
  private ready = false;
  private initialized = false;
  private disposed = false;
  constructor(
    private host: HTMLDivElement,
    profile: Pick<GraphicsProfile, 'pixelRatio' | 'antialias'>,
    private lost: () => void,
  ) {
    this.renderer = new THREE.WebGPURenderer({ antialias: profile.antialias, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    // Même moteur que le studio (WebGPU) : aucun WebGLRenderer dans le bundle. Rendu dès que l'appareil est prêt.
    this.renderer.onDeviceLost = () => {
      if (!this.disposed) this.lost();
    };
    this.renderer.init().then(
      async () => {
        this.initialized = true;
        if (this.disposed) {
          this.renderer.dispose();
          return;
        }
        const pmrem = new THREE.PMREMGenerator(this.renderer),
          room = new RoomEnvironment();
        this.environment = pmrem.fromScene(room, 0.04);
        this.scene.environment = this.environment.texture;
        room.dispose();
        pmrem.dispose();
        // Compilés d'un bloc, ces shaders occupaient deux secondes le processus graphique partagé avec le studio.
        await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
        if (this.disposed) return;
        this.ready = true;
        this.render();
      },
      () => {
        if (!this.disposed) this.lost();
      },
    );
    this.scene.add(new THREE.HemisphereLight('#fff3e2', '#78747f', 2));
    const key = new THREE.DirectionalLight('#fff7ed', 3);
    key.position.set(3, 5, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#ffffff', 2);
    rim.position.set(-3, 2, -2);
    this.scene.add(rim);
    this.host.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 12;
    this.controls.addEventListener('change', this.render);
    this.reset();
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
  }
  private resize = () => {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.render();
  };
  private render = () => {
    if (this.ready) this.renderer.render(this.scene, this.camera);
  };
  setBrush(preset: BrushPreset, angle: number) {
    if (this.model && this.brushId === preset.id) {
      this.model.rotation.y = -angle;
      this.render();
      return;
    }
    this.brushId = preset.id;
    if (this.model) {
      this.scene.remove(this.model);
      disposeBrushModel(this.model);
    }
    this.model = createBrushModel(preset);
    this.model.rotation.z = -0.28;
    this.model.rotation.y = -angle;
    this.scene.add(this.model);
    this.render();
  }
  reset = () => {
    this.camera.position.set(0.8, 0.25, 7.2);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.render();
  };
  rotate = (x: number, y = 0) => {
    const spherical = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    spherical.theta += x;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + y, 0.15, Math.PI - 0.15);
    this.camera.position.setFromSpherical(spherical).add(this.controls.target);
    this.controls.update();
    this.render();
  };
  zoom = (scale: number) => {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * scale, 2.2, 12));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.render();
  };
  setPixelRatio(limit: number) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, limit));
    this.resize();
  }
  dispose() {
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.render);
    this.controls.dispose();
    this.disposed = true;
    this.ready = false;
    if (this.model) {
      disposeBrushModel(this.model);
      this.model = null;
    }
    this.environment?.dispose();
    this.environment = null;
    if (this.initialized) this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Un seul contexte, rendu à la demande ; aucun travail GPU lorsque la palette est fermée. */
export default function BrushViewer({
  preset,
  angle = 0,
  graphics,
}: {
  preset: BrushPreset;
  angle?: number;
  graphics?: GraphicsLevel;
}) {
  const host = useRef<HTMLDivElement>(null),
    preview = useRef<Preview | null>(null);
  const [error, setError] = useState(false);
  const { antialias, pixelRatio } = graphicsProfile(graphics ?? preferredGraphics());
  const latest = useRef({ preset, angle, pixelRatio });
  useEffect(() => {
    latest.current = { preset, angle, pixelRatio };
  }, [preset, angle, pixelRatio]);
  useEffect(() => {
    try {
      const next = new Preview(host.current!, { antialias, pixelRatio: latest.current.pixelRatio }, () =>
        setError(true),
      );
      preview.current = next;
      next.setBrush(latest.current.preset, latest.current.angle);
    } catch {
      setError(true);
    }
    return () => {
      preview.current?.dispose();
      preview.current = null;
    };
  }, [antialias]);
  useEffect(() => {
    preview.current?.setPixelRatio(pixelRatio);
  }, [pixelRatio]);
  useEffect(() => {
    preview.current?.setBrush(preset, angle);
  }, [preset, angle]);
  return (
    <div className="brush-viewer">
      <div
        className="brush-model-host"
        ref={host}
        role="group"
        tabIndex={0}
        aria-label={`Aperçu 3D : ${preset.label}`}
        aria-describedby="brush-view-help"
        onKeyDown={event => {
          const action = event.key;
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(action)) return;
          event.preventDefault();
          event.stopPropagation();
          if (action === 'Home') preview.current?.reset();
          else if (action === '+' || action === '=') preview.current?.zoom(0.85);
          else if (action === '-') preview.current?.zoom(1.15);
          else
            preview.current?.rotate(
              action === 'ArrowLeft' ? -0.2 : action === 'ArrowRight' ? 0.2 : 0,
              action === 'ArrowUp' ? -0.2 : action === 'ArrowDown' ? 0.2 : 0,
            );
        }}
      />
      {error && (
        <p className="brush-preview-error" role="status">
          Aperçu 3D indisponible. Les fiches et les réglages restent utilisables. Fermez puis rouvrez la palette pour
          réessayer.
        </p>
      )}
      <div className="brush-view-actions" aria-label="Manipuler le pinceau 3D">
        <button
          type="button"
          aria-label="Tourner le pinceau"
          disabled={error}
          onClick={() => preview.current?.rotate(0.4)}
        >
          <RotateCw size={17} />
        </button>
        <button
          type="button"
          aria-label="Agrandir le pinceau"
          disabled={error}
          onClick={() => preview.current?.zoom(0.8)}
        >
          <ZoomIn size={17} />
        </button>
        <button
          type="button"
          aria-label="Réduire le pinceau"
          disabled={error}
          onClick={() => preview.current?.zoom(1.2)}
        >
          <ZoomOut size={17} />
        </button>
        <button
          type="button"
          aria-label="Recentrer le pinceau"
          disabled={error}
          onClick={() => preview.current?.reset()}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <p id="brush-view-help">
        Glisser pour tourner · molette pour zoomer
        <br />
        Au clavier : flèches, + / −, Début pour recentrer.
      </p>
    </div>
  );
}
