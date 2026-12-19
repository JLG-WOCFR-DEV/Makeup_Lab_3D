import * as THREE from 'three/webgpu';

/**
 * hair-probe-v1 : sphère de test que l'on passe dans les cheveux pour juger la simulation
 * (hair-physics-v1). Outil de l'étape Cheveux, hors look, projet et préférences ; chargé à la demande.
 *
 * Glisser la sphère la déplace dans le plan face à la caméra ; la molette au-dessus d'elle la rapproche
 * ou l'éloigne. Les écouteurs sont en capture sur le canevas : un appui qui touche la sphère n'atteint ni
 * OrbitControls ni le pinceau, un appui ailleurs garde le comportement habituel.
 */
export class HairProbe {
  readonly mesh: THREE.Mesh;
  /** Rayon monde (unités de la scène). */
  readonly radius: number;
  private readonly material: THREE.MeshStandardNodeMaterial;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly sphere = new THREE.Sphere();
  private readonly plane = new THREE.Plane();
  private readonly offset = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private dragId: number | null = null;
  private readonly scope = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.PerspectiveCamera,
    center: THREE.Vector3,
    radius: number,
    private readonly changed: () => void,
  ) {
    this.radius = radius;
    this.material = new THREE.MeshStandardNodeMaterial({ color: 0xd9dde4, roughness: 0.35, metalness: 0.05 });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), this.material);
    this.mesh.name = 'hair-probe';
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.position.copy(center);
    const options = { capture: true, signal: this.scope.signal };
    canvas.addEventListener('pointerdown', this.down, options);
    canvas.addEventListener('pointermove', this.move, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(type, this.up, options);
    canvas.addEventListener('wheel', this.wheel, { ...options, passive: false });
  }

  get center() {
    return this.mesh.position;
  }

  get dragging() {
    return this.dragId !== null;
  }

  private ray(event: PointerEvent | WheelEvent) {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.ray;
  }

  private touches(event: PointerEvent | WheelEvent) {
    this.mesh.updateWorldMatrix(true, false);
    this.sphere.set(this.mesh.getWorldPosition(this.point), this.radius);
    return this.ray(event).intersectSphere(this.sphere, this.point);
  }

  private readonly down = (event: PointerEvent) => {
    if (event.button !== 0 || this.dragId !== null || !event.isPrimary) return;
    const hit = this.touches(event);
    if (!hit) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    this.camera.getWorldDirection(this.normal);
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.mesh.position);
    if (!this.ray(event).intersectPlane(this.plane, this.point)) return;
    this.offset.subVectors(this.mesh.position, this.point);
    this.dragId = event.pointerId;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = 'grabbing';
  };

  private readonly move = (event: PointerEvent) => {
    if (this.dragId === null) {
      if (event.pointerType === 'mouse' && event.buttons === 0)
        this.canvas.style.cursor = this.touches(event) ? 'grab' : '';
      return;
    }
    if (event.pointerId !== this.dragId) return;
    event.stopImmediatePropagation();
    if (!this.ray(event).intersectPlane(this.plane, this.point)) return;
    this.mesh.position.addVectors(this.point, this.offset);
    this.changed();
  };

  private readonly up = (event: PointerEvent) => {
    if (event.pointerId !== this.dragId) return;
    event.stopImmediatePropagation();
    this.dragId = null;
    this.canvas.style.cursor = '';
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  };

  private readonly wheel = (event: WheelEvent) => {
    if (!this.touches(event)) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    this.camera.getWorldDirection(this.normal);
    const step = THREE.MathUtils.clamp(event.deltaY, -60, 60) * this.radius * 0.01;
    this.mesh.position.addScaledVector(this.normal, step);
    this.changed();
  };

  dispose() {
    this.scope.abort();
    this.canvas.style.cursor = '';
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
