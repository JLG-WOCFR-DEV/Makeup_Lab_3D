import * as THREE from 'three/webgpu';
import { hasPickup, hasFlow } from '../../../packages/domain/src';
import { uniform } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ATLAS, createFlowLook, createStudyLook, filmLook, finiteBrushLook, pickupLook, setLookFlow, REGION_LABELS, type BrushMode, type BrushStroke, type CanonicalUV, type CosmeticProduct, type MakeupLook, type ToolCleanEvent } from '../../../packages/domain/src';
import { parseCanonicalOBJ, regionAt, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import { atlasMasks } from '../../../packages/paint-engine/src/density';
import { PaintAtlas } from '../../../packages/paint-engine/src/atlas';
import { brushCapacity } from '../../../packages/paint-engine/src/brush-transfer';
import { FILM_HZ, advanceTimelineAsync, sumMaterialTiles, sumScalarTiles } from '../../../packages/paint-engine/src/film';
import { flowEnabled, flowEvents } from '../../../packages/paint-engine/src/flow';
import { probeCompute } from './compute-probe';
import { GPUPaintAtlas } from './gpu-paint';
import { loadAvatarSurface, type AvatarId, type AvatarSurface } from './avatar-surface';
import { validateCheckpoint } from '../../../packages/paint-engine/src/checkpoint';
import { buildPaintLayout } from '../../../packages/paint-engine/src/layout';
import type { MakeupProject, OpenedProject } from '../../../packages/project-io/src/archive';
import type { MetaHumanFaceId } from './metahuman-faces';
import { HairMotionClock, hairMotionEnabled } from './hair-motion';
import { HairDeepShadow, setHairTint } from './hair-shading';
import { setBrowTint } from './brows';
import { DEFAULT_LASHES } from './lash-styling';
import { toolAmount } from '../../../packages/paint-engine/src/pickup';
import { neutralFaceProfile, parseFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { lightingSettings } from './lighting';
import { LookdevMotion, lightRotation } from './lookdev';
import { StudioLighting } from './studio-lighting';
import { FaceProfileHistory } from './face-history';
import { bindPaintMaterial } from './paint-material';
import { yieldForReplay } from './replay-scheduler';
import { FrameStats } from './frame-stats';
import { RegionMasks, regionDebugPixels } from './region-masks';
import { drawCpuAtlasPreview, drawGpuAtlasPreview } from './atlas-preview';
import { allowedCoverage, easeHighlight } from './region-highlight';
import { ReplayCheckpointCache, replaySuffix } from '../../../packages/paint-engine/src/replay-cache';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';

export * from './studio-types';
import { INITIAL_SNAPSHOT, type ReplayReport, type ReplayScheduler, type StudioOptions, type StudioSnapshot } from './studio-types';

export class Studio {
  private renderer!: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, .1, 150);
  private controls!: OrbitControls;
  private mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  private surface!: AvatarSurface;
  private raycaster = new THREE.Raycaster();
  private face!: CanonicalFace;
  private atlas!: PaintAtlas;
  private gpu: GPUPaintAtlas | null = null;
  private activeStampCount = 0;
  private gpuRevision = 0;
  private inspectedRevision = -1;
  private inspectionPending = false;
  private lastInspection = 0;
  private colorTex!: THREE.DataTexture;
  private surfaceTex!: THREE.DataTexture;
  /** CPU overlay only: per-channel transmittance of the film over the native skin. */
  private transmitTex!: THREE.DataTexture;
  private overlayKM = uniform(1);
  private debugTex!: THREE.DataTexture;
  private highlightTex!: THREE.DataTexture;
  private highlightKey = '';
  private highlightStrength = uniform(0);
  private hovering = false;
  private temporaryOrbit = false;
  private touchPointers = new Set<number>();
  private atlasCanvas: HTMLCanvasElement;
  private atlasImage = new ImageData(ATLAS.width, ATLAS.height);
  private options: StudioOptions;
  private look: MakeupLook = createFlowLook();
  private simulationPlaying = true;
  private simulationFrame = 0;
  private simulationRemainder = 0;
  private ioLocks = 0;
  private redoStack: (BrushStroke | ToolCleanEvent)[] = [];
  private replayCache = new ReplayCheckpointCache();
  private regions!: RegionMasks;
  private replayScheduler: ReplayScheduler = 'adaptive';
  private lastReplay: ReplayReport | null = null;
  private replayCaptureErrors = 0;
  private inspectedTools = new Float32Array();
  private active: BrushStroke | null = null;
  private pointerId: number | null = null;
  private strokeStart = 0;
  private segmentStart = 0;
  private snapshot: StudioSnapshot = { ...INITIAL_SNAPSHOT };
  private dirty = true;
  private disposed = false;
  private observer: ResizeObserver;
  private frameStats = new FrameStats();
  private cursor = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 48), new THREE.MeshBasicMaterial({ color: '#8b4056', depthTest: false, transparent: true, opacity: .9 }));
  private keyLight = new THREE.DirectionalLight('#fff4e8', 3);
  private lights = new THREE.Group();
  private lighting: StudioLighting | null = null;
  private hairShadow: HairDeepShadow | null = null;
  private releaseListeners: (() => void)[] = [];
  private hairClock = new HairMotionClock();
  private lookdev = new LookdevMotion();
  /** The user is rotating or zooming: the turntable waits. */
  private userOrbiting = false;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private faceProfile = neutralFaceProfile();
  private faceHistory = new FaceProfileHistory();

  constructor(private host: HTMLDivElement, atlasCanvas: HTMLCanvasElement, options: StudioOptions, private onChange: (snapshot: StudioSnapshot) => void) {
    this.options = options; this.atlasCanvas = atlasCanvas;
    this.observer = new ResizeObserver(() => this.resize());
    const onMotionPreference = () => { this.updateHairMotionPreference(); this.emit(); };
    const onVisibility = () => this.hairClock.suspend();
    this.reducedMotion.addEventListener('change', onMotionPreference);
    document.addEventListener('visibilitychange', onVisibility);
    this.releaseListeners.push(() => this.reducedMotion.removeEventListener('change', onMotionPreference),
      () => document.removeEventListener('visibilitychange', onVisibility));
    this.updateHairMotionPreference();
  }

  async init() {
    try {
      const response = await fetch('/assets/canonical/canonical_face_model.obj');
      if (!response.ok) throw new Error(`Maillage indisponible (${response.status}).`);
      this.face = parseCanonicalOBJ(await response.text());
      this.regions = new RegionMasks(this.face);
      if (this.disposed) return;
      this.atlas = new PaintAtlas(ATLAS.width, this.regions.mask(this.look), this.regions.gridsFor(this.look));
      this.atlas.configureSimulation(this.look);
      const forceWebGL = new URLSearchParams(location.search).get('backend') === 'webgl';
      this.renderer = new THREE.WebGPURenderer({ antialias: true, alpha: false, forceWebGL });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      this.renderer.setClearColor('#e7e7e3');
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      // Head and hair fit in ±16 units from every key direction; a tighter frustum keeps macro views sharp.
      Object.assign(this.keyLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .1, far: 80 });
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.bias = -.0001; this.keyLight.shadow.normalBias = .03; this.keyLight.shadow.radius = 3;
      this.renderer.onDeviceLost = info => this.fail(`Connexion au GPU perdue : ${info.message}. Exportez vos gestes puis rechargez le studio.`);
      await this.renderer.init();
      if (this.disposed) { this.renderer.dispose(); return; }
      const compute = await probeCompute(this.renderer);
      if (this.disposed) { this.renderer.dispose(); return; }
      if (compute.status === 'passed' && new URLSearchParams(location.search).get('paint') !== 'cpu') {
        this.gpu = new GPUPaintAtlas(this.renderer, ATLAS.width, this.atlas.mask, this.look, undefined, this.regions.gridsFor(this.look));
        await this.gpu.warmup();
        if (this.disposed) { this.gpu.dispose(); this.renderer.dispose(); return; }
        this.snapshot.paintingBackend = 'WebGPU compute';
      }
      this.host.appendChild(this.renderer.domElement);
      this.renderer.domElement.setAttribute('aria-label', 'Visage 3D. Peignez les joues ou les lèvres. Pour tourner, utilisez le bouton Rotation ou les vues préréglées.');
      this.renderer.domElement.setAttribute('role', 'img');
      if (!this.gpu) {
        this.colorTex = this.makeTexture(new Uint8Array(ATLAS.width * ATLAS.height * 4));
        this.surfaceTex = this.makeTexture(new Uint8Array(ATLAS.width * ATLAS.height * 4));
        this.transmitTex = this.makeTexture(new Uint8Array(ATLAS.width * ATLAS.height * 4).fill(255));
      }
      this.debugTex = this.makeTexture(regionDebugPixels(this.atlas.mask, 'regions'));
      this.highlightTex = this.makeTexture(new Uint8Array(ATLAS.width * ATLAS.height * 4));
      this.updateHighlightMask();
      const avatar = new URLSearchParams(location.search).get('avatar') === 'metahuman' ? 'metahuman' : 'canonical';
      const surface = await loadAvatarSurface(avatar, this.face, this.options.hairStyle ?? 'bob', this.options.metahumanFace, this.options.brows ?? 'natural');
      if (this.disposed) { surface.dispose(); return; }
      this.adoptSurface(surface);
      this.lights.add(this.keyLight); this.scene.add(this.lights);
      this.lighting = new StudioLighting(this.renderer, this.scene, this.camera, this.keyLight);
      // Installs the key light's shadow filter: before any material is compiled.
      this.hairShadow = new HairDeepShadow(this.renderer, this.keyLight);
      this.lighting.apply(lightingSettings(this.options));
      this.cursor.visible = false; this.cursor.renderOrder = 10; this.scene.add(this.cursor);
      this.camera.position.set(0, -.6, 39); this.camera.lookAt(0, -.6, 2);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.set(0, -.6, 2); this.controls.minDistance = 14; this.controls.maxDistance = 65;
      this.controls.minPolarAngle = Math.PI * .2; this.controls.maxPolarAngle = Math.PI * .8;
      this.controls.minAzimuthAngle = -Math.PI * .49; this.controls.maxAzimuthAngle = Math.PI * .49;
      this.controls.enablePan = false; this.controls.enableDamping = false;
      this.controls.addEventListener('start', () => { this.userOrbiting = true; });
      this.controls.addEventListener('end', () => { this.userOrbiting = false; this.lookdev.resumeFrom(this.controls.getAzimuthalAngle()); });
      this.updateControls();
      this.view('front');
      this.bindEvents(); this.observer.observe(this.host); this.resize();
      const gpuBackend = 'isWebGPUBackend' in this.renderer.backend;
      let adapter = 'Informations non exposées';
      if (gpuBackend && 'device' in this.renderer.backend) {
        const device = this.renderer.backend.device as GPUDevice;
        const onGPUError = (event: GPUUncapturedErrorEvent) => {
          if (!this.disposed) this.fail(`Le GPU a refusé un programme de rendu : ${event.error.message}. Exportez vos gestes puis rechargez le studio.`);
        };
        device.addEventListener('uncapturederror', onGPUError);
        this.releaseListeners.push(() => device.removeEventListener('uncapturederror', onGPUError));
        void device.lost.then(info => {
          if (!this.disposed) this.fail(`Connexion au GPU perdue : ${info.message || info.reason}. Exportez vos gestes puis rechargez le studio.`);
        });
        const info = device.adapterInfo;
        adapter = [info?.vendor, info?.architecture, info?.device, info?.description].filter(Boolean).join(' · ') || 'Adaptateur WebGPU';
      }
      this.snapshot = { ...this.snapshot, ready: true, backend: gpuBackend ? 'WebGPU' : 'WebGL2', compute, adapter };
      this.refresh(); this.emit();
      this.renderer.setAnimationLoop(time => this.frame(time));
    } catch (error) { if (!this.disposed) this.fail(error instanceof Error ? error.message : String(error)); }
  }

  private makeTexture(data: Uint8Array) {
    const tex = new THREE.DataTexture(data, ATLAS.width, ATLAS.height, THREE.RGBAFormat);
    tex.flipY = true; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
    return tex;
  }
  private adoptSurface(surface: AvatarSurface) {
    try { surface.setFaceProfile(this.faceProfile); } catch (error) { surface.dispose(); throw error; }
    if (this.surface) { this.scene.remove(this.surface.root); this.surface.dispose(); }
    this.surface = surface;
    surface.onHairChange = () => { if (this.surface === surface) { this.syncHair(); this.emit(); } };
    this.updateHair();
    this.mesh = surface.paintMesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
    this.mesh.material.side = surface.id === 'canonical' ? THREE.DoubleSide : THREE.FrontSide;
    this.mesh.receiveShadow = surface.id === 'metahuman';
    this.mesh.material.clearcoatRoughness = .08;
    this.connectPaintMaterial();
    this.scene.add(surface.root); surface.root.updateMatrixWorld(true);
    this.snapshot.avatar = surface.id; this.snapshot.avatarBytes = surface.bytes; this.snapshot.triangles = surface.triangles;
    this.snapshot.metahumanFace = surface.metahumanFace;
  }
  private applyFaceProfile(profile: FaceProfile) {
    this.surface.setFaceProfile(profile); this.faceProfile = structuredClone(profile);
    this.snapshot.faceProfile = structuredClone(profile);
    this.cursor.visible = false; this.dirty = true;
  }
  setFaceProfile(source: FaceProfile, preview = false) {
    if (!this.snapshot.ready || this.ioLocks || this.snapshot.error) return;
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.faceProfile)) return;
    this.finishStroke(); this.pointerId = null;
    if (!preview) this.commitFaceEdit();
    const previous = structuredClone(this.faceProfile);
    this.applyFaceProfile(profile);
    if (preview) this.faceHistory.preview(previous);
    else this.faceHistory.record(previous);
    this.emitFaceHistory();
  }
  commitFaceEdit() {
    this.faceHistory.commit(this.faceProfile); this.emitFaceHistory();
  }
  undoFace() {
    if (!this.canMutate()) return;
    this.finishStroke(); this.pointerId = null;
    this.commitFaceEdit(); const previous = this.faceHistory.undo(this.faceProfile); if (!previous) return;
    this.applyFaceProfile(previous); this.emitFaceHistory();
  }
  redoFace() {
    if (!this.canMutate()) return;
    this.finishStroke(); this.pointerId = null;
    this.commitFaceEdit(); const next = this.faceHistory.redo(this.faceProfile); if (!next) return;
    this.applyFaceProfile(next); this.emitFaceHistory();
  }
  private emitFaceHistory() {
    this.snapshot.canUndoFace = this.faceHistory.canUndo;
    this.snapshot.canRedoFace = this.faceHistory.canRedo;
    if (this.snapshot.ready) this.emit();
  }
  /** epic-brow-cards-v1: the latest request wins; the snapshot follows the style on screen. */
  private updateBrows() {
    const surface = this.surface;
    void surface.setBrows(this.options.brows ?? 'natural').then(() => { if (this.surface === surface && !this.disposed) { this.dirty = true; this.emit(); } });
  }
  private updateHair() {
    void this.surface.setHair(this.options.hairStyle ?? 'bob');
    this.syncHair();
  }
  private syncHair() {
    const shown = this.surface.hairStyle;
    this.snapshot.hairStyle = this.options.hairStyle ?? 'bob'; this.snapshot.hairShown = shown;
    this.snapshot.hairLoading = this.surface.hairLoading; this.snapshot.hairError = this.surface.hairError;
    this.snapshot.hairTriangles = this.surface.hairTriangles;
    this.snapshot.triangles = this.surface.triangles; this.snapshot.avatarBytes = this.surface.bytes;
    // Without hair, the shadow is faded out instead of switched off: toggling castShadow back on left compiled
    // materials with a disposed ShadowNode (bob → none → bob stopped the studio, three 0.186).
    this.keyLight.castShadow = this.surface.id === 'metahuman';
    this.keyLight.shadow.intensity = shown !== 'none' ? 1 : 0;
    this.dirty = true;
  }
  private updateHairShading() {
    const model = this.options.hairShading ?? 'hair-shading-v1', tint = this.options.hairTint ?? 'brown';
    this.surface.setHairShading(model); setHairTint(tint); setBrowTint(this.options.browTint ?? 'hair', tint);
    this.snapshot.hairShading = model; this.snapshot.hairTint = tint;
  }
  /** Deep opacity map of the visible hair, from the key light, before the frame that uses it. */
  private renderHairShadow() {
    const hair = this.surface.visibleHair;
    this.hairShadow?.render(this.scene, hair && this.keyLight.castShadow && this.keyLight.shadow.intensity > 0 ? hair : null, (this.options.hairShading ?? 'hair-shading-v1') === 'hair-shading-v1');
  }
  private updateHairMotionPreference() {
    this.snapshot.hairMotionEnabled = hairMotionEnabled(this.options.hairMotion, this.reducedMotion.matches);
  }
  private connectPaintMaterial() {
    this.surface.setSkinDetails(this.options.skinDetails ?? true);
    this.surface.setSkinShading(this.options.skinShading ?? true);
    this.surface.setSkinTransmission(this.options.skinTransmission ?? true);
    this.surface.setSkinType(this.options.skinType ?? 'normal');
    this.surface.setEyeShading(this.options.eyeShading ?? true);
    this.surface.setEyeColor(this.options.eyeColor ?? 'natural');
    this.surface.setEyelashes(this.options.eyelashes ?? true);
    this.surface.setLashStyle(this.options.lashStyle ?? DEFAULT_LASHES);
    this.updateHairShading();
    bindPaintMaterial(this.mesh.material, this.surface, { gpu: this.gpu, view: this.options.view,
      colorTex: this.colorTex, surfaceTex: this.surfaceTex, transmitTex: this.transmitTex, debugTex: this.debugTex, highlightTex: this.highlightTex,
      overlayKM: this.overlayKM, highlightStrength: this.highlightStrength });
  }
  /** Same look on another surface; for the MetaHuman, `metahumanFace` picks the face. */
  async switchAvatar(id: AvatarId, metahumanFace: MetaHumanFaceId = this.options.metahumanFace ?? 'makeup-neutral') {
    if (!this.canMutate()) return this.refusal();
    if (id === this.surface.id && (id === 'canonical' || metahumanFace === this.surface.metahumanFace)) return null;
    const wasPlaying = this.simulationPlaying; this.simulationPlaying = false;
    this.finishStroke(); this.pointerId = null; this.cursor.visible = false;
    this.snapshot.ready = false; this.emit();
    try {
      const surface = await loadAvatarSurface(id, this.face, this.options.hairStyle ?? 'bob', metahumanFace, this.options.brows ?? 'natural');
      if (this.disposed) { surface.dispose(); return null; }
      this.adoptSurface(surface); this.view('front'); this.dirty = true;
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    } finally {
      this.simulationPlaying = wasPlaying; this.simulationFrame = 0;
      if (!this.disposed) { this.snapshot.ready = true; this.emit(); }
    }
  }
  private bindEvents() {
    const canvas = this.renderer.domElement;
    const listen = <K extends keyof HTMLElementEventMap>(name: K, fn: (event: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(name, fn); this.releaseListeners.push(() => canvas.removeEventListener(name, fn));
    };
    listen('pointerdown', e => {
      if (e.pointerType === 'touch') {
        this.touchPointers.add(e.pointerId);
        // A second finger turns the gesture into rotation/zoom; the stroke already laid stays, and can be undone.
        if (this.touchPointers.size > 1) { this.finishStroke(); this.pointerId = null; this.cursor.visible = false; return; }
      }
      if (this.options.tool === 'orbit' || this.temporaryOrbit || e.button !== 0 || !this.snapshot.ready || this.snapshot.error || this.ioLocks) return;
      this.pointerId = e.pointerId; this.strokeStart = performance.now(); canvas.setPointerCapture(e.pointerId); this.paintPointer(e);
    });
    listen('pointermove', e => {
      const hit = this.hit(e.clientX, e.clientY);
      this.snapshot.uv = hit ? this.surface.canonicalUV(hit) : null;
      const region = this.snapshot.uv ? regionAt(this.face, this.snapshot.uv, this.regions.version(this.look)) : null;
      this.snapshot.region = region ? REGION_LABELS[region] : 'Hors des zones maquillables';
      const painting = this.options.tool !== 'orbit' && !this.temporaryOrbit;
      this.hovering = !!hit && painting;
      this.cursor.visible = !!hit && !!this.snapshot.uv && painting;
      this.updateHover(region);
      if (hit && hit.face) {
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        this.cursor.position.copy(hit.point).addScaledVector(normal, .05);
        this.cursor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        this.cursor.scale.setScalar(this.options.radius * 25);
      }
      if (!this.ioLocks && e.pointerId === this.pointerId) this.paintPointer(e);
      this.emit();
    });
    const end = (e: PointerEvent) => { this.touchPointers.delete(e.pointerId); if (e.pointerId === this.pointerId) { this.finishStroke(); this.pointerId = null; } };
    listen('pointerup', end); listen('pointercancel', end); listen('lostpointercapture', end);
    listen('pointerleave', () => { this.cursor.visible = false; this.hovering = false; this.snapshot.hover = null; this.emit(); });
    listen('contextmenu', e => e.preventDefault());
  }
  private hit(x: number, y: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), this.camera);
    return this.raycaster.intersectObject(this.surface.root, true)[0];
  }
  private paintPointer(e: PointerEvent) {
    const hit = this.hit(e.clientX, e.clientY);
    const uv = hit ? this.surface.canonicalUV(hit) : null;
    const region = uv ? regionAt(this.face, uv, this.regions.version(this.look)) : null;
    const product = this.look.products.find(p => p.id === this.options.productId);
    const layer = this.look.layers.find(l => l.productId === product?.id && l.region === region);
    if (!uv || !region || !product || !layer || !product.allowedRegions.includes(region)) { this.finishStroke(); return; }
    if (this.active?.layerId !== layer.id) {
      this.finishStroke();
      const supply = this.brushReserve(product.id);
      if (this.options.tool === 'deposit' && supply <= 0) { this.snapshot.region = 'Pinceau vide : rechargez-le pour déposer.'; this.emit(); return; }
      if (this.look.strokes.length >= 2000) { this.snapshot.region = 'Limite de 2 000 gestes atteinte. Exportez votre étude.'; return; }
      this.redoStack = []; this.segmentStart = performance.now() - this.strokeStart;
      const next = this.options.tool === 'smudge' ? pickupLook(this.look) : filmLook(this.look);
      if (next.schemaVersion !== this.look.schemaVersion) { this.gpu?.configureSimulation(next); this.atlas.configureSimulation(next); }
      this.look = next;
      this.active = { id: crypto.randomUUID(), layerId: layer.id, mode: this.options.tool as BrushMode, applicator: product.family === 'powder' ? 'soft-brush' : 'precision-tip',
        radiusUV: this.options.radius, load: this.options.tool === 'deposit' ? supply : .65, seed: product.parameters.seed, samples: [],
        material: { model: 'surface-film-v1' },
        ...(this.options.tool === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
        ...(this.options.tool === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: this.options.flow ?? 1 } } : {}) };
      this.activeStampCount = 0;
      this.look.strokes.push(this.active);
    }
    const previous = this.active.samples.at(-1);
    if (previous && Math.hypot(previous.uv.u - uv.u, previous.uv.v - uv.v) < .0004) return;
    if (this.active.samples.length >= 5000) { this.finishStroke(); return; }
    const started = performance.now();
    this.active.samples.push({ uv, pressure: e.pointerType === 'pen' ? Math.max(.01, e.pressure) : this.options.pressure,
      angleRad: 0, tMs: performance.now() - this.strokeStart - this.segmentStart,
      simulationTick: 'simulation' in this.look ? this.look.simulation.tick : 0 });
    if (this.gpu) {
      this.activeStampCount = this.gpu.apply(this.active, product, this.activeStampCount);
      this.gpuRevision++;
    } else {
      this.activeStampCount = this.atlas.applyStroke(this.active, product, layer, this.activeStampCount);
    }
    this.updateBrushAfter(this.active);
    this.snapshot.lastPaintMs = performance.now() - started;
    this.dirty = true;
  }
  private finishStroke() {
    const hadActive = !!this.active;
    this.active = null; this.activeStampCount = 0;
    if (hadActive) this.inspectGPU(true);
  }
  private resize() {
    if (!this.renderer || this.disposed) return;
    const { width, height } = this.host.getBoundingClientRect(); if (!width || !height) return;
    this.renderer.setSize(width, height); this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.snapshot.dpr = this.renderer.getPixelRatio(); this.snapshot.resolution = `${this.renderer.domElement.width} × ${this.renderer.domElement.height}`;
  }
  private refresh() {
    if (!this.atlas || !this.mesh) return;
    const started = performance.now();
    if (this.gpu) {
      this.gpu.sync(this.look, this.options.before, this.pigmentModel());
      this.snapshot.strokes = this.look.strokes.length; this.snapshot.canUndo = this.hasHistory(); this.snapshot.canRedo = !!this.redoStack.length;
      this.snapshot.textureBytes = this.gpu.bytes;
      this.snapshot.lastComposeMs = performance.now() - started;
      this.dirty = false; this.emit(); this.inspectGPU();
      return;
    }
    const overlay = this.surface.id === 'metahuman';
    const composed = this.atlas.compose(this.options.before ? { ...this.look, layers: [] } : this.look, undefined, undefined, overlay, this.pigmentModel());
    (this.colorTex.image.data as Uint8Array).set(composed.color); this.colorTex.needsUpdate = true;
    (this.transmitTex.image.data as Uint8Array).set(composed.transmit); this.transmitTex.needsUpdate = true;
    this.overlayKM.value = this.pigmentModel() === 'pigment-km-v1' ? 1 : 0;
    (this.surfaceTex.image.data as Uint8Array).set(composed.surface); this.surfaceTex.needsUpdate = true;
    drawCpuAtlasPreview(this.atlasCanvas, this.atlasImage, composed, this.atlas.mask, overlay, this.face, this.regions.version(this.look));
    this.snapshot.strokes = this.look.strokes.length; this.snapshot.canUndo = this.hasHistory(); this.snapshot.canRedo = !!this.redoStack.length;
    this.snapshot.mass = this.atlas.mass(); this.snapshot.materialTotals = this.atlas.materialTotals();
    this.snapshot.textureBytes = ATLAS.width * ATLAS.height * (8 + this.atlas.fields.size * 4 + this.atlas.materialFields.size * 16) + this.atlas.workspaceBytes + this.atlas.brushFields.size * 32;
    this.snapshot.lastComposeMs = performance.now() - started;
    this.dirty = false; this.emit();
  }
  private inspectGPU(force = false) {
    const gpu = this.gpu;
    if (!gpu || this.disposed || this.snapshot.error || this.inspectionPending) return;
    if (!force && (this.inspectedRevision === this.gpuRevision || performance.now() - this.lastInspection < 250)) return;
    const revision = this.gpuRevision;
    this.inspectionPending = true; this.snapshot.gpuInspectionPending = true; this.lastInspection = performance.now();
    void Promise.all([gpu.readback(), gpu.preview(), gpu.readbackMaterial(), gpu.readbackTools()]).then(([values, pixels, materials, tools]) => {
      if (this.disposed || this.gpu !== gpu) return;
      // Tiles of atlas-density-v1 have their own resolution: integrate each at its cell area.
      const scalar = sumScalarTiles(values, gpu.layout);
      this.snapshot.materialTotals = sumMaterialTiles(materials, gpu.layout);
      this.inspectedTools = tools;
      this.snapshot.mass = scalar + this.snapshot.materialTotals.pigment + this.snapshot.materialTotals.binder + this.snapshot.materialTotals.vehicle;
      drawGpuAtlasPreview(this.atlasCanvas, pixels, gpu.previewSize, this.face, this.regions.version(this.look)); this.inspectedRevision = revision;
    }).catch(error => {
      if (!this.disposed && this.gpu === gpu && !this.snapshot.error) this.fail(error instanceof Error ? error.message : String(error));
    }).finally(() => {
      this.inspectionPending = false; this.snapshot.gpuInspectionPending = false;
      if (!this.disposed) { this.emit(); if (this.inspectedRevision !== this.gpuRevision) this.inspectGPU(); }
    });
  }
  private frame(time: number) {
    if (this.disposed || this.snapshot.error) return;
    try {
      if (!this.ioLocks && this.simulationFrame && this.simulationPlaying && !document.hidden && 'simulation' in this.look && this.look.strokes.some(stroke => 'material' in stroke && stroke.material)) {
        this.simulationRemainder += Math.min(.1, Math.max(0, (time - this.simulationFrame) / 1000)) * FILM_HZ;
        const ticks = Math.floor(this.simulationRemainder);
        if (ticks) { this.simulationRemainder -= ticks; this.advanceTicks(ticks); }
      }
      this.simulationFrame = time;
      this.surface.animateHair(this.hairClock.step(time, this.snapshot.hairMotionEnabled && !document.hidden && this.surface.hairTriangles > 0));
      if (this.dirty) this.refresh();
      const highlight = this.options.view === 'material' && !this.options.before && this.hovering ? this.pointerId === null ? 1 : .45 : 0;
      this.highlightStrength.value = easeHighlight(this.highlightStrength.value, highlight, this.frameStats.elapsed(time));
      const azimuth = this.lookdev.step(time, { orbit: !!this.options.lightOrbit, turntable: !!this.options.turntable },
        this.pointerId !== null || this.userOrbiting, document.hidden);
      this.lighting!.setRotation(lightRotation(this.options.lightAngle, this.lookdev.lightPhase));
      if (azimuth !== null) this.setAzimuth(azimuth);
      this.controls.update(); this.renderHairShadow(); this.lighting!.render();
      // A change made during the readback throttle window must still be inspected later.
      // In particular, undo/redo can change the GPU without generating another pointer event.
      this.inspectGPU();
      const report = this.frameStats.record(time, document.hidden);
      if (report) { Object.assign(this.snapshot, report); this.emit(); }
    } catch (error) { this.fail(error instanceof Error ? error.message : String(error)); }
  }
  /** Turntable of lookdev-v1: the camera turns around the target at its distance and height, lights fixed. */
  private setAzimuth(azimuth: number) {
    const offset = this.camera.position.clone().sub(this.controls.target), spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta = azimuth;
    this.camera.position.copy(this.controls.target).add(offset.setFromSpherical(spherical));
  }
  setOptions(options: StudioOptions) {
    if (options.turntable && !this.options.turntable && this.controls) this.lookdev.resumeFrom(this.controls.getAzimuthalAngle());
    if (this.options.tool !== options.tool || this.options.productId !== options.productId || this.options.flow !== options.flow) this.finishStroke();
    const changedView = this.options.view !== options.view;
    const changedHair = this.options.hairStyle !== options.hairStyle;
    const changedBrows = (this.options.brows ?? 'natural') !== (options.brows ?? 'natural');
    this.options = options;
    this.updateHairMotionPreference();
    if (!this.mesh) return;
    this.surface.setSkinDetails(options.skinDetails ?? true);
    this.surface.setSkinShading(options.skinShading ?? true);
    this.surface.setSkinTransmission(options.skinTransmission ?? true);
    this.surface.setSkinType(options.skinType ?? 'normal');
    this.surface.setEyeShading(options.eyeShading ?? true);
    this.surface.setEyeColor(options.eyeColor ?? 'natural');
    this.surface.setEyelashes(options.eyelashes ?? true);
    // Rebuilds only when the lash geometry changes; triangles follow.
    this.surface.setLashStyle(options.lashStyle ?? DEFAULT_LASHES); this.snapshot.triangles = this.surface.triangles;
    this.updateHairShading();
    if (changedHair) { this.finishStroke(); this.updateHair(); this.cursor.visible = false; }
    if (changedBrows) this.updateBrows();
    this.updateControls();
    this.updateHighlightMask();
    if (options.tool === 'orbit') { this.cursor.visible = false; this.hovering = false; this.snapshot.hover = null; }
    this.mesh.material.wireframe = options.view === 'wireframe';
    if (changedView) {
      if (options.view === 'regions' || options.view === 'uv') {
        (this.debugTex.image.data as Uint8Array).set(regionDebugPixels(this.atlas.mask, options.view)); this.debugTex.needsUpdate = true;
      }
      this.connectPaintMaterial();
    }
    this.lighting?.apply(lightingSettings(this.options));
    if (this.gpu) { this.gpu.sync(this.look, options.before, this.pigmentModel()); this.gpuRevision++; }
    this.dirty = true;
  }
  private pigmentModel(): PigmentModel { return this.options.pigmentModel ?? 'pigment-km-v1'; }
  /** Left drag paints; right drag, two fingers or a held Space key always rotate; the wheel zooms. */
  private updateControls() {
    if (!this.controls) return;
    const orbit = this.options.tool === 'orbit' || this.temporaryOrbit;
    this.controls.enableRotate = true;
    this.controls.mouseButtons = { LEFT: orbit ? THREE.MOUSE.ROTATE : null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: orbit ? THREE.TOUCH.ROTATE : null, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.renderer.domElement.style.cursor = this.temporaryOrbit ? 'grab' : '';
  }
  setTemporaryOrbit(active: boolean) {
    if (active === this.temporaryOrbit) return;
    this.temporaryOrbit = active;
    if (active) { this.finishStroke(); this.pointerId = null; this.cursor.visible = false; this.hovering = false; this.snapshot.hover = null; this.emit(); }
    this.updateControls();
  }
  private updateHighlightMask() {
    if (!this.highlightTex || !this.atlas) return;
    const product = this.look.products.find(p => p.id === this.options.productId);
    const key = product ? product.allowedRegions.join() : '';
    if (key === this.highlightKey) return;
    this.highlightKey = key;
    const coverage = allowedCoverage(this.atlas.mask, ATLAS.width, product?.allowedRegions ?? []);
    const bytes = this.highlightTex.image.data as Uint8Array;
    for (let i = 0; i < coverage.length; i++) bytes.fill(coverage[i]!, i * 4, i * 4 + 4);
    this.highlightTex.needsUpdate = true;
  }
  private updateHover(region: ReturnType<typeof regionAt>) {
    const product = this.look.products.find(p => p.id === this.options.productId);
    if (!this.hovering || !product) { this.snapshot.hover = null; return; }
    const allowed = !!region && product.allowedRegions.includes(region);
    const empty = allowed && this.options.tool === 'deposit' && this.brushReserve(product.id) <= 0;
    this.snapshot.hover = { label: region ? REGION_LABELS[region] : 'Hors des zones maquillables', allowed };
    (this.cursor.material as THREE.MeshBasicMaterial).color.set(empty ? '#b7791f' : allowed ? '#8b4056' : '#8a8a86');
    (this.cursor.material as THREE.MeshBasicMaterial).opacity = allowed ? .9 : .55;
  }
  view(angle: 'front' | 'left' | 'right' | 'lips') {
    if (!this.controls) return;
    this.cursor.visible = false;
    this.finishStroke();
    const lips = this.surface.worldPoint({ u: .5, v: .30 });
    const avatarScale = this.surface.id === 'metahuman' ? 1.6 : 1;
    const portraitY = this.surface.id === 'metahuman' ? 2 : -.6;
    this.camera.position.set((angle === 'left' ? 24 : angle === 'right' ? -24 : 0) * avatarScale, angle === 'lips' ? lips?.y ?? -4 : portraitY, angle === 'lips' ? (lips?.z ?? 5) + 14 : (angle === 'front' ? 39 : 30) * avatarScale);
    this.controls.target.set(0, angle === 'lips' ? lips?.y ?? -4 : portraitY, angle === 'lips' ? lips?.z ?? 5 : 2); this.controls.update();
    this.lookdev.resumeFrom(this.controls.getAzimuthalAngle());
  }
  async undo() {
    if (!this.canMutate()) return;
    this.simulationPlaying = false;
    if (hasFlow(this.look)) {
      if (!this.hasHistory()) return;
      return this.withProjectIO(async () => {
        const next = structuredClone(this.look);
        if (hasPickup(next)) {
          const clean = next.toolCleanEvents.at(-1);
          if (clean && clean.afterStrokeId === (next.strokes.at(-1)?.id ?? null)) {
            next.toolCleanEvents.pop(); await this.replaceFlowJournal(next, 'undo'); this.redoStack.push(clean); this.emit(); return;
          }
        }
        const stroke = next.strokes.pop()!;
        if ('transfer' in stroke && stroke.transfer && next.schemaVersion !== '0.1.0') {
          const layer = next.layers.find(layer => layer.id === stroke.layerId)!; next.brushReserves[layer.productId] = stroke.load;
        }
        await this.replaceFlowJournal(next, 'undo'); this.redoStack.push(stroke); this.emit();
      });
    }
    this.finishStroke(); const stroke = this.look.strokes.pop(); if (stroke) this.redoStack.push(stroke);
    if (stroke && 'transfer' in stroke && stroke.transfer && this.look.schemaVersion !== '0.1.0') {
      const layer = this.look.layers.find(layer => layer.id === stroke.layerId)!;
      this.look.brushReserves[layer.productId] = stroke.load;
    }
    this.replayPaint(); this.dirty = true;
  }
  async redo() {
    if (!this.canMutate()) return;
    this.simulationPlaying = false;
    if (hasFlow(this.look)) {
      const action = this.redoStack.at(-1); if (!action) return;
      return this.withProjectIO(async () => {
        const next = structuredClone(this.look);
        if ('samples' in action) next.strokes.push(action);
        else if (hasPickup(next)) next.toolCleanEvents.push(action);
        else throw new Error('Action d’historique incompatible.');
        await this.replaceFlowJournal(next, 'redo'); this.redoStack.pop(); if ('samples' in action) this.updateBrushAfter(action); this.emit();
      });
    }
    this.finishStroke(); const action = this.redoStack.pop(), stroke = action && 'samples' in action ? action : undefined; if (stroke) this.look.strokes.push(stroke);
    this.replayPaint(); this.dirty = true;
    if (stroke) this.updateBrushAfter(stroke);
  }
  private replayPaint() {
    if (this.gpu) { this.gpu.replay(this.look); this.gpuRevision++; } else this.atlas.replay(this.look);
  }
  /** Erases every gesture. Refused (false) during IO or a replay, whose result would bring the gestures back, and after a failure. */
  clear() {
    if (!this.canMutate()) return false;
    const wasFlowEnabled = flowEnabled(flowEvents(this.look), 'simulation' in this.look ? this.look.simulation.tick : 0);
    this.finishStroke(); this.look.strokes = []; this.redoStack = []; this.replayCache.clear(); this.atlas.reset();
    this.look = finiteBrushLook(this.look);
    if ('simulation' in this.look) this.look.simulation.tick = 0;
    if (hasFlow(this.look)) this.look.simulation.flowEvents = [{ tick: 0, enabled: wasFlowEnabled }];
    if (hasPickup(this.look)) this.look.toolCleanEvents = [];
    this.inspectedTools = new Float32Array();
    this.atlas.configureSimulation(this.look);
    for (const product of this.look.products) this.look.brushReserves[product.id] = this.options.brushLoad ?? .65;
    if (this.gpu) { this.gpu.reset(); this.gpu.configureSimulation(this.look); this.gpuRevision++; } this.snapshot.mass = 0; this.dirty = true;
    return true;
  }
  /** Replaces the study. Rejected while the look may not change; IO already holding the lock uses `loadLook()`. */
  async load(look: MakeupLook) {
    if (!this.canMutate()) throw new Error(this.refusal());
    await this.loadLook(look);
  }
  private loadLook(look: MakeupLook) {
    if (hasFlow(look)) return this.withProjectIO(async () => {
      this.replayCache.clear(); await this.replaceFlowJournal(look, 'load'); this.redoStack = []; this.simulationPlaying = false; this.simulationRemainder = 0;
    });
    this.finishStroke(); this.replayCache.clear(); this.look = structuredClone(look); this.redoStack = []; this.inspectedTools = new Float32Array(); this.simulationPlaying = false; this.simulationRemainder = 0;
    this.adoptMask(this.look);
    if (this.gpu) {
      const previous = this.gpu;
      this.gpu = new GPUPaintAtlas(this.renderer, ATLAS.width, this.atlas.mask, this.look, undefined, this.regions.gridsFor(this.look)); previous.dispose();
      this.connectPaintMaterial();
    }
    this.replayPaint(); this.dirty = true;
  }
  /** Moves the CPU atlas, the zone highlight and the region view to the mask of the shown look. */
  private adoptMask(look: MakeupLook) {
    const mask = this.regions.mask(look);
    if (this.atlas.mask !== mask) this.atlas = new PaintAtlas(ATLAS.width, mask, this.regions.gridsFor(look));
    this.atlas.configureSimulation(look);
    this.highlightKey = ''; this.updateHighlightMask();
    if (this.debugTex && (this.options.view === 'regions' || this.options.view === 'uv')) {
      (this.debugTex.image.data as Uint8Array).set(regionDebugPixels(this.atlas.mask, this.options.view)); this.debugTex.needsUpdate = true;
    }
  }
  /** True when nothing would be lost by replacing the look: no gesture, clean or redo action. */
  canChangeKit() {
    return this.look.strokes.length === 0 && !this.redoStack.length && !(hasPickup(this.look) && this.look.toolCleanEvents.length);
  }
  /** Starts a fresh study with another kit. Only on an empty study: saved products are never rewritten. */
  async setKit(products: CosmeticProduct[]) {
    if (!this.snapshot.ready || this.snapshot.error || this.ioLocks) return;
    if (!this.canChangeKit()) throw new Error('Effacez l’étude avant de changer de trousse.');
    const flow = flowEnabled(flowEvents(this.look), 'simulation' in this.look ? this.look.simulation.tick : 0);
    const look = setLookFlow(createStudyLook(products), flow);
    look.title = this.look.title;
    for (const product of look.products) look.brushReserves[product.id] = this.options.brushLoad ?? .65;
    this.highlightKey = '';
    await this.load(look);
    this.updateHighlightMask(); this.emit();
  }
  private yieldPhysics = () => yieldForReplay(this.replayScheduler);
  /**
   * Rebuilds the fields of a v0.4/v0.5 journal in a replacement engine. Resumes from the furthest
   * exact boundary checkpoint, then replays only the suffix; the result has the bits of a full replay.
   */
  private async replaceFlowJournal(look: MakeupLook, reason: ReplayReport['reason']): Promise<void> {
    const started = performance.now(), start = this.replayCache.nearest(look), from = start.entry?.boundary ?? 0;
    const fromTick = start.entry?.tick ?? 0;
    let replacement: GPUPaintAtlas | null = null;
    try {
      const mask = this.regions.mask(look);
      replacement = this.gpu ? new GPUPaintAtlas(this.renderer, ATLAS.width, mask, start.prefix ?? look, start.entry?.checkpoint, this.regions.gridsFor(look)) : null;
      const cpu = replacement ? null : new PaintAtlas(ATLAS.width, mask, this.regions.gridsFor(look)), target = replacement ?? cpu!;
      if (replacement) await replacement.warmup();
      else if (start.entry) cpu!.restoreCheckpoint(start.prefix!, start.entry.checkpoint);
      const { captured, failures } = await replaySuffix(look, this.replayCache, start, target,
        prefix => replacement ? replacement.checkpoint(prefix) : cpu!.checkpoint(prefix), this.yieldPhysics, () => this.disposed);
      this.replayCaptureErrors += failures;
      if (this.disposed) { replacement?.dispose(); return; }
      this.look = structuredClone(look);
      if (replacement) { const previous = this.gpu; this.gpu = replacement; this.inspectedTools = new Float32Array(); this.gpuRevision++; this.connectPaintMaterial(); previous?.dispose(); this.adoptMask(look); }
      else { this.atlas = cpu!; this.adoptMask(look); }
      this.lastReplay = { reason, fromBoundary: from, strokes: look.strokes.length, replayedStrokes: look.strokes.length - from,
        ticks: ('simulation' in look ? look.simulation.tick : 0) - fromTick, ms: performance.now() - started, captured };
      this.dirty = true;
    } catch (error) {
      replacement?.dispose();
      // A cached start is an optimization only: drop the cache and fall back to the full replay once.
      if (start.entry && !this.disposed) { this.replayCache.clear(); this.replayCaptureErrors++; return this.replaceFlowJournal(look, reason); }
      throw error;
    }
  }
  /** Harness and diagnostics only: cache budget (0 disables it) and replay yield strategy. */
  configureReplay(settings: { cacheBytes?: number; scheduler?: ReplayScheduler }) {
    if (settings.cacheBytes !== undefined) {
      this.replayCache = new ReplayCheckpointCache(Math.max(0, settings.cacheBytes));
    }
    if (settings.scheduler) this.replayScheduler = settings.scheduler;
  }
  /** Freeze only the logical state while IO runs; rendering remains responsive. */
  async withProjectIO<T>(work: () => Promise<T>): Promise<T> {
    this.finishStroke(); this.pointerId = null; this.ioLocks++; this.simulationFrame = 0; this.emit();
    try { return await work(); }
    finally { this.ioLocks--; this.simulationFrame = 0; if (!this.disposed) this.emit(); }
  }
  async captureProject(): Promise<MakeupProject> {
    this.commitFaceEdit();
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error) throw new Error('Le rendu doit être disponible pour enregistrer ses champs. Exportez les gestes JSON.');
      const look = this.exportLook();
      const checkpoint = this.gpu ? await this.gpu.checkpoint(look) : this.atlas.checkpoint(look);
      const { sha256 } = await import('../../../packages/project-io/src/archive');
      return { look, checkpoint, maskSha256: await sha256(this.atlas.mask), faceProfile: structuredClone(this.faceProfile) };
    });
  }
  async loadProject(project: OpenedProject) {
    const profile = project.faceProfile ? parseFaceProfile(project.faceProfile) : project.checkpoint ? neutralFaceProfile() : null;
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error) throw new Error(this.refusal());
      const { checkpoint, look } = project;
      if (!checkpoint) { await this.loadLook(look); if (profile) this.applyFaceProfile(profile); return; }
      const { sha256 } = await import('../../../packages/project-io/src/archive');
      const mask = this.regions.mask(look);
      if (project.maskSha256 !== await sha256(mask)) throw new Error('Ce checkpoint utilise un autre masque anatomique.');
      validateCheckpoint(checkpoint, look, buildPaintLayout(ATLAS.width, mask, look.layers, atlasMasks(look, ATLAS.width, mask, this.regions.gridsFor(look)).density));
      // Build and warm the replacement before releasing the current resources.
      const replacement = this.gpu ? new GPUPaintAtlas(this.renderer, ATLAS.width, mask, look, checkpoint, this.regions.gridsFor(look)) : null;
      if (replacement) {
        try { await replacement.warmup(); } catch (error) { replacement.dispose(); throw error; }
      }
      if (this.disposed) { replacement?.dispose(); return; }
      try { if (profile) this.applyFaceProfile(profile); } catch (error) { replacement?.dispose(); throw error; }
      if (replacement) { const previous = this.gpu; this.gpu = replacement; this.inspectedTools = new Float32Array(); this.gpuRevision++; this.connectPaintMaterial(); previous?.dispose(); this.adoptMask(look); }
      else { this.adoptMask(look); this.atlas.restoreCheckpoint(look, checkpoint); }
      this.look = structuredClone(look); this.redoStack = []; this.replayCache.clear(); this.simulationPlaying = false; this.simulationRemainder = 0;
      this.faceHistory.reset(); this.emitFaceHistory();
      this.dirty = true; this.emit();
    });
  }
  exportLook() { return structuredClone(this.look); }
  private brushReserve(productId: string) {
    return this.look.schemaVersion !== '0.1.0' ? this.look.brushReserves[productId] ?? .65 : .65;
  }
  private updateBrushAfter(stroke: BrushStroke) {
    if (!stroke.transfer || this.look.schemaVersion === '0.1.0') return;
    const report = this.gpu ? this.gpu.lastTransfer : this.atlas.lastTransfer;
    const layer = this.look.layers.find(layer => layer.id === stroke.layerId)!;
    if (report?.strokeId === stroke.id) this.look.brushReserves[layer.productId] = report.remaining;
  }
  refillBrush() {
    if (!this.canMutate()) return false;
    this.finishStroke();
    this.look = finiteBrushLook(this.look);
    const product = this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
    this.look.brushReserves[product.id] = this.options.brushLoad ?? .65;
    this.emit(); return true;
  }
  private advanceTicks(ticks: number) {
    if (!('simulation' in this.look)) return;
    this.look.simulation.tick = Math.min(108000, this.look.simulation.tick + ticks);
    if (this.look.simulation.tick === 108000) this.simulationPlaying = false;
    if (this.gpu) { this.gpu.advanceToTick(this.look.simulation.tick); this.gpuRevision++; }
    else this.atlas.advanceToTick(this.look.simulation.tick);
    this.dirty = true;
  }
  async advanceSimulation(seconds: number) {
    if (!this.snapshot.ready || this.snapshot.error || this.ioLocks) return;
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Durée de simulation invalide.');
    this.finishStroke(); this.look = filmLook(this.look); this.simulationPlaying = false;
    if (hasFlow(this.look)) {
      return this.withProjectIO(async () => {
        const target = this.gpu ?? this.atlas;
        await advanceTimelineAsync(target, Math.min(108000, target.tick + Math.round(seconds * FILM_HZ)), flowEvents(this.look), this.yieldPhysics);
        if ('simulation' in this.look) this.look.simulation.tick = target.tick;
        if (this.gpu) this.gpuRevision++; this.dirty = true; this.emit();
      });
    }
    this.advanceTicks(Math.round(seconds * FILM_HZ)); this.emit();
  }
  async setSurfaceFlow(enabled: boolean) {
    if (!this.snapshot.ready || this.snapshot.error || this.ioLocks) return;
    return this.withProjectIO(async () => {
      const next = setLookFlow(this.look, enabled);
      try { this.gpu?.configureSimulation(next); if (this.gpu) await this.gpu.warmup(); this.atlas.configureSimulation(next); }
      catch (error) { this.gpu?.configureSimulation(this.look); this.atlas.configureSimulation(this.look); throw error; }
      this.look = next; this.dirty = true; this.emit();
    });
  }
  async cleanBlender() {
    if (!this.snapshot.ready || this.snapshot.error || this.ioLocks || !hasPickup(this.look)) return;
    return this.withProjectIO(async () => {
      if (!hasPickup(this.look)) return;
      if (this.look.toolCleanEvents.length >= 2000) throw new Error('Limite de nettoyages atteinte. Exportez votre étude.');
      const product = this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
      const event: ToolCleanEvent = { id: crypto.randomUUID(), productId: product.id, afterStrokeId: this.look.strokes.at(-1)?.id ?? null, tick: this.look.simulation.tick };
      if (this.gpu) { this.gpu.cleanTool(product.id); this.gpuRevision++; } else this.atlas.cleanTool(product.id);
      this.look.toolCleanEvents.push(event); this.redoStack = []; this.dirty = true;
    });
  }
  private hasHistory() { return this.look.strokes.length > 0 || hasPickup(this.look) && this.look.toolCleanEvents.length > 0; }
  toggleSimulation() {
    if (!this.canMutate()) return;
    this.look = filmLook(this.look); this.simulationPlaying = !this.simulationPlaying; this.simulationFrame = 0; this.emit();
  }
  getLayers() { return this.look.layers; }
  getProducts() { return structuredClone(this.look.products); }
  toggleLayer(id: string) { if (!this.canMutate()) return false; const layer = this.look.layers.find(l => l.id === id); if (layer) layer.visible = !layer.visible; if (this.gpu) this.gpuRevision++; this.dirty = true; return true; }
  screenshot() { this.renderHairShadow(); this.lighting!.render(); return this.renderer.domElement.toDataURL('image/png'); }
  diagnostics() { return { ...this.snapshot, interactive: this.canMutate(), gpuInspectionPending: !!this.gpu && (this.inspectionPending || this.inspectedRevision !== this.gpuRevision),
    paintRevision: this.gpu ? this.gpuRevision : null, inspectedPaintRevision: this.gpu ? this.inspectedRevision : null,
    faceShapeBytes: this.surface?.shapeBytes ?? 0,
    replay: { last: this.lastReplay, cacheEntries: this.replayCache.size, cacheBytes: this.replayCache.bytes, cacheBudget: this.replayCache.budgetBytes,
      cacheEvictions: this.replayCache.evictions, captureErrors: this.replayCaptureErrors, scheduler: this.replayScheduler },
    date: new Date().toISOString(), browser: navigator.userAgent, three: THREE.REVISION, atlas: ATLAS, frameTimesMs: [...this.frameStats.times], gpuCells: this.gpu?.layout.count ?? null, cpuPaintFields: (this.atlas?.fields.size ?? 0) + (this.atlas?.materialFields.size ?? 0) * 4, measures: this.gpu ? 'lastPaintMs = préparation et soumission CPU, pas durée GPU. Composition du visage sur GPU ; aperçu et quantité relus à cadence limitée.' : 'FPS et durées de frames via requestAnimationFrame ; lastPaintMs = CPU avant composition, pas latence écran.' }; }
  screenPoint(uv: CanonicalUV) {
    const point = this.surface.worldPoint(uv); if (!point) return null;
    const projected = point.project(this.camera), rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (projected.x + 1) / 2 * rect.width, y: rect.top + (1 - projected.y) / 2 * rect.height };
  }
  /** The look may change: rendering works and no IO, replay or avatar change is in flight. */
  canMutate() { return this.snapshot.ready && !this.snapshot.error && !this.ioLocks && !this.disposed; }
  /** Why `canMutate()` is false, for the notices of refused actions. */
  refusal() {
    if (this.snapshot.error) return 'Le rendu est interrompu : exportez les gestes JSON puis rechargez le studio.';
    return this.ioLocks ? 'Une opération est en cours ; réessayez lorsqu’elle sera terminée.' : 'Le studio n’est pas prêt.';
  }
  private fail(error: string) { this.snapshot.error = error; this.simulationPlaying = false; this.renderer?.setAnimationLoop(null); this.emit(); }
  private emit() {
    this.snapshot.skinDetailsAvailable = this.surface?.skinDetailsAvailable ?? false;
    this.snapshot.skinDetailsEnabled = this.snapshot.skinDetailsAvailable && (this.options.skinDetails ?? true);
    this.snapshot.skinShadingAvailable = this.surface?.skinShadingAvailable ?? false;
    this.snapshot.skinShadingEnabled = this.snapshot.skinShadingAvailable && (this.options.skinShading ?? true);
    this.snapshot.skinTypeAvailable = this.surface?.skinTypeAvailable ?? false;
    this.snapshot.eyeShadingAvailable = this.surface?.eyeShadingAvailable ?? false;
    this.snapshot.eyeShadingEnabled = this.snapshot.eyeShadingAvailable && (this.options.eyeShading ?? true);
    this.snapshot.eyelashesAvailable = this.surface?.eyelashesAvailable ?? false;
    this.snapshot.browStyle = this.surface?.browStyle ?? 'none'; this.snapshot.browError = this.surface?.browError ?? null;
    this.snapshot.busy = this.ioLocks > 0; this.snapshot.interactive = this.canMutate();
    this.snapshot.canChangeKit = this.canChangeKit();
    this.snapshot.simulationTick = 'simulation' in this.look ? this.look.simulation.tick : 0;
    this.snapshot.simulationPlaying = 'simulation' in this.look && this.simulationPlaying;
    this.snapshot.surfaceFlowEnabled = flowEnabled(flowEvents(this.look), this.snapshot.simulationTick);
    const product = this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
    this.snapshot.brushReserve = this.brushReserve(product.id); this.snapshot.brushCapacity = brushCapacity(product);
    const productIndex = this.look.products.indexOf(product), tool = this.gpu ? this.inspectedTools.subarray(productIndex * 8, productIndex * 8 + 8) : this.atlas?.brushFields.get(product.id);
    this.snapshot.blenderReserve = tool?.length === 8 ? Math.min(1, Math.max(0, toolAmount(tool) / brushCapacity(product))) : 0;
    this.snapshot.blenderRemoved = tool?.length === 8 ? toolAmount(tool, 4) : 0;
    this.snapshot.gpuInspectionPending = !!this.gpu && (this.inspectionPending || this.inspectedRevision !== this.gpuRevision);
    this.onChange({ ...this.snapshot });
  }
  dispose() {
    this.disposed = true; this.observer.disconnect(); this.releaseListeners.forEach(fn => fn());
    this.controls?.dispose(); this.renderer?.setAnimationLoop(null);
    if (this.surface) { this.scene.remove(this.surface.root); this.surface.dispose(); }
    this.scene.traverse(obj => { const mesh = obj as THREE.Mesh; if (mesh.isMesh) { mesh.geometry.dispose(); const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; materials.forEach(m => m.dispose()); } });
    this.colorTex?.dispose(); this.surfaceTex?.dispose(); this.transmitTex?.dispose(); this.debugTex?.dispose(); this.highlightTex?.dispose();
    this.gpu?.dispose();
    this.hairShadow?.dispose(); this.lighting?.dispose(); this.keyLight.dispose();
    this.renderer?.dispose(); this.renderer?.domElement.remove();
  }
}
