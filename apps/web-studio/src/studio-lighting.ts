import * as THREE from 'three/webgpu';
import { builtinAOContext, context, float, Fn, mrt, normalView, output, pass, positionView, screenUV, uniform, vec4 } from 'three/tsl';
import { HairNodeMaterial } from './hair-shading';
import { HairTemporalNode, HairTemporalState } from './hair-temporal';
import { HairCameraState, HairCameraTemporalNode } from './hair-camera-temporal';
import { StudioShadowCache } from './studio-shadow-cache';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { illuminantMultiplier, lightingPreset, normalize, type EnvironmentPanel, type LightingDefinition, type LightingPreset, type LightingSettings, type ToneMappingId } from './lighting';

const TONE_MAPPING: Record<ToneMappingId, THREE.ToneMapping> = {
  neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping,
};
const ROOM_SIZE = 40, PANEL_DISTANCE = 14;
/** Backdrop of the stage, in linear sRGB; kept stable whatever the light or exposure. */
const BACKDROP = new THREE.Color('#e7e7e3');

function emissive(intensity: number, tint: [number, number, number] = [1, 1, 1]) {
  // Emissive-only material, as in RoomEnvironment (three.js #31348).
  return new THREE.MeshLambertMaterial({ color: 0x000000, emissive: new THREE.Color(...tint), emissiveIntensity: intensity, side: THREE.DoubleSide });
}

function panelObject(panel: EnvironmentPanel) {
  const material = emissive(panel.intensity, panel.tint);
  const group = new THREE.Group();
  if (panel.shape === 'dish') group.add(new THREE.Mesh(new THREE.RingGeometry(panel.width * .1, panel.width / 2, 48), material));
  else if (panel.shape === 'disc') group.add(new THREE.Mesh(new THREE.CircleGeometry(panel.width / 2, 32), material));
  else if (panel.shape === 'ring') group.add(new THREE.Mesh(new THREE.TorusGeometry(panel.width / 2, panel.width * .07, 12, 64), material));
  else if (panel.shape === 'bulbs') {
    // Bulbs around a mirror frame: three per side, four on top.
    const bulb = new THREE.SphereGeometry(.45, 12, 8);
    const points: [number, number][] = [];
    for (let i = 0; i < 4; i++) points.push([-panel.width / 2 + (i + .5) * panel.width / 4, panel.height / 2]);
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) points.push([side * panel.width / 2, panel.height / 2 - (i + 1) * panel.height / 4]);
    for (const [x, y] of points) { const mesh = new THREE.Mesh(bulb, material); mesh.position.set(x, y, 0); group.add(mesh); }
  } else group.add(new THREE.Mesh(new THREE.PlaneGeometry(panel.width, panel.height), material));
  const direction = new THREE.Vector3(...normalize(panel.direction));
  group.position.copy(direction.multiplyScalar(PANEL_DISTANCE));
  group.lookAt(0, 0, 0);
  return group;
}

/** Procedural studio environment: walls, floor and emissive sources, rendered in relative white. */
export function environmentScene(preset: LightingDefinition) {
  const scene = new THREE.Scene();
  const tint = preset.room.tint ?? [1, 1, 1];
  const half = ROOM_SIZE / 2;
  const walls = new THREE.Mesh(new THREE.BoxGeometry(ROOM_SIZE, ROOM_SIZE, ROOM_SIZE), emissive(preset.room.walls, tint));
  (walls.material as THREE.Material).side = THREE.BackSide;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_SIZE, ROOM_SIZE), emissive(preset.room.floor, tint));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -half + .01;
  scene.add(walls, floor, ...preset.panels.map(panelObject));
  return scene;
}

function disposeScene(scene: THREE.Scene) {
  const resources = new Set<{ dispose(): void }>();
  scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) { resources.add(mesh.geometry); resources.add(mesh.material as THREE.Material); } });
  for (const resource of resources) resource.dispose();
}

/**
 * Image-based lighting, shadow-casting key, GTAO on indirect light only, and the output
 * transform (illuminant, exposure, tone mapping). Owns the render pipeline of the studio.
 */
export class StudioLighting {
  private pmrem: THREE.PMREMGenerator;
  private environments = new Map<LightingPreset, THREE.RenderTarget>();
  private pipelines: [THREE.RenderPipeline, THREE.RenderPipeline];
  private illuminant = uniform(new THREE.Vector3(1, 1, 1));
  private backdrop = uniform(new THREE.Vector3(BACKDROP.r, BACKDROP.g, BACKDROP.b));
  private withAO: THREE.Node;
  private withoutAO: THREE.Node;
  private aoNode: ReturnType<typeof ao>;
  private temporalState = new HairTemporalState();
  private hairResolve: HairTemporalNode[] = [];
  private hairPasses: THREE.PassNode[] = [];
  private basePasses: THREE.PassNode[] = [];
  private withHairAO: THREE.Node;
  private withoutHairAO: THREE.Node;
  private hairTemporal: false | 'fixed' | 'camera' = false;
  private cameraState = new HairCameraState();
  private cameraResolve: HairCameraTemporalNode[] = [];
  private withCameraAO: THREE.Node;
  private withoutCameraAO: THREE.Node;
  private shadowCache = new StudioShadowCache();
  private applied: LightingSettings | null = null;

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, camera: THREE.Camera, private keyLight: THREE.DirectionalLight) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // The backdrop is divided by the output gains, so tone mapping leaves it close to the page colour.
    scene.backgroundNode = this.backdrop;
    const prePass = pass(scene, camera, { samples: 0 });
    prePass.transparent = false;
    prePass.setMRT(mrt({ output: normalView }));
    // ao-prepass-v1 : les matériaux y omettent le détail que l'occlusion à demi-résolution ne restitue pas.
    prePass.contextNode = context({ aoPrepass: true });
    // Les fibres fines (plus de la moitié des triangles) n'apportent rien à une occlusion à demi-résolution : les cartes
    // restent. La pré-passe est imbriquée dans la passe principale ; sans caméra propre, les deux partageraient leur liste
    // de rendu et la différence d'objets l'arrêterait.
    const preCamera = (camera as THREE.PerspectiveCamera).clone(); prePass.camera = preCamera;
    const renderPrepass = prePass.updateBefore.bind(prePass);
    prePass.updateBefore = frame => {
      preCamera.copy(camera as THREE.PerspectiveCamera, false);
      const hidden: THREE.Object3D[] = [];
      scene.traverseVisible(object => { if (object.userData.skipAOPrepass) hidden.push(object); });
      for (const object of hidden) object.visible = false;
      try { return renderPrepass(frame); } finally { for (const object of hidden) object.visible = true; }
    };
    this.aoNode = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera);
    // Studio units: 18 units for the face height, about 1.1 cm per unit.
    this.aoNode.radius.value = 1.8; this.aoNode.thickness.value = 1.2; this.aoNode.distanceExponent.value = 1.4;
    this.aoNode.resolutionScale = .5;
    const scenePass = pass(scene, camera);
    const aoPass = pass(scene, camera);
    this.basePasses = [prePass, scenePass, aoPass];
    aoPass.contextNode = builtinAOContext(this.aoNode.getTextureNode().sample(screenUV).r);
    const lit = (node: ReturnType<typeof pass>) => vec4(node.getTextureNode().rgb.mul(this.illuminant), 1);
    this.withoutAO = lit(scenePass); this.withAO = lit(aoPass);
    const temporal = (useAO: boolean, reproject = false) => {
      const beauty = pass(scene, camera);
      this.hairPasses.push(beauty);
      beauty.setMRT(mrt({ output, hairMask: Fn((builder: THREE.NodeBuilder) => {
        const hair = builder.material instanceof HairNodeMaterial && builder.material.filterReflections;
        return reproject ? (hair ? vec4(1, positionView.z.negate(), 0, 0) : vec4(0)) : vec4(float(hair ? 1 : 0));
      })() }));
      const mask = beauty.getTexture('hairMask');
      mask.type = reproject ? THREE.HalfFloatType : THREE.UnsignedByteType;
      if (reproject) mask.format = THREE.RGFormat;
      if (useAO) beauty.contextNode = builtinAOContext(this.aoNode.getTextureNode().sample(screenUV).r);
      const resolve = reproject ? new HairCameraTemporalNode(beauty.getTextureNode(), beauty.getTextureNode('hairMask')) : new HairTemporalNode(beauty.getTextureNode(), beauty.getTextureNode('hairMask'));
      this.hairResolve.push(resolve);
      if (resolve instanceof HairCameraTemporalNode) this.cameraResolve.push(resolve);
      return vec4(resolve.rgb.mul(this.illuminant), 1);
    };
    this.withHairAO = temporal(true); this.withoutHairAO = temporal(false);
    this.withCameraAO = temporal(true, true); this.withoutCameraAO = temporal(false, true);
    this.pipelines = [new THREE.RenderPipeline(renderer, this.withoutAO), new THREE.RenderPipeline(renderer, this.withAO)];
  }

  private environment(preset: LightingDefinition) {
    let target = this.environments.get(preset.id);
    if (!target) {
      const scene = environmentScene(preset);
      target = this.pmrem.fromScene(scene, .02, .1, 100);
      disposeScene(scene);
      this.environments.set(preset.id, target);
    }
    return target.texture;
  }

  apply(settings: LightingSettings) {
    const previous = this.applied;
    const preset = lightingPreset(settings.preset);
    if (previous?.preset !== preset.id) {
      this.scene.environment = this.environment(preset);
      this.scene.environmentIntensity = preset.environmentIntensity;
      this.keyLight.color.setRGB(...preset.key.tint ?? [1, 1, 1]);
      this.keyLight.intensity = preset.key.intensity;
      this.keyLight.position.set(...normalize(preset.key.direction)).multiplyScalar(30);
    }
    const [r, g, b] = illuminantMultiplier(settings.kelvin);
    this.illuminant.value.set(r, g, b);
    const exposure = 2 ** (preset.exposureEV + settings.exposureEV);
    this.renderer.toneMappingExposure = exposure;
    this.backdrop.value.set(BACKDROP.r / (r * exposure), BACKDROP.g / (g * exposure), BACKDROP.b / (b * exposure));
    if (this.renderer.toneMapping !== TONE_MAPPING[settings.toneMapping]) {
      this.renderer.toneMapping = TONE_MAPPING[settings.toneMapping];
    }
    this.applied = { ...settings }; this.temporalState.reset(); this.cameraState.reset(); this.hairResolve.forEach(node => node.reset());
  }

  private outputFor(mode: false | 'fixed' | 'camera', ao: boolean) {
    if (mode === 'camera') return ao ? this.withCameraAO : this.withoutCameraAO;
    if (mode === 'fixed') return ao ? this.withHairAO : this.withoutHairAO;
    return ao ? this.withAO : this.withoutAO;
  }
  setHairTemporal(enabled: boolean, key: string, seconds: number, camera: THREE.Camera, hairTransform?: THREE.Matrix4, reproject = false, frameSeconds = performance.now() / 1000) {
    camera.updateMatrixWorld();
    const mode = enabled ? (reproject ? 'camera' : 'fixed') : false;
    if (mode !== this.hairTemporal) { this.temporalState.reset(); this.cameraState.reset(); }
    const weight = mode === 'camera'
      ? this.cameraState.step(key, seconds, camera, hairTransform, frameSeconds)
      : mode === 'fixed' ? this.temporalState.step(key, seconds, [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, ...(hairTransform?.elements ?? [])]) : 0;
    if (!enabled) { this.temporalState.reset(); this.cameraState.reset(); }
    this.hairResolve.forEach(node => { node.weight.value = weight; });
    for (const node of this.cameraResolve) {
      node.cameraMoving.value = this.cameraState.moving;
      node.inverseProjection.value.copy(this.cameraState.inverseProjection);
      node.previousProjection.value.copy(this.cameraState.previousProjection);
      node.toPreviousView.value.copy(this.cameraState.toPreviousView);
    }
    if (mode !== this.hairTemporal) {
      this.hairTemporal = mode; this.hairResolve.forEach(node => node.reset());
    }
  }
  /** Compile les matériaux de la configuration active avec ses MRT et son
   * contexte AO. Le rendu de préparation qui suit chauffe aussi les quads. */
  async prepare(ao = !!this.applied?.ambientOcclusion) {
    const beauty = this.hairTemporal === false ? this.basePasses[ao ? 2 : 1]!
      : this.hairPasses[(this.hairTemporal === 'camera' ? 2 : 0) + (ao ? 0 : 1)]!;
    for (const p of [...(ao ? [this.basePasses[0]!] : []), beauty]) {
      const target = this.renderer.getRenderTarget(), mrt = this.renderer.getMRT(), previous = this.renderer.contextNode;
      try {
        p.renderTarget.samples = p.options.samples === undefined ? this.renderer.samples : p.options.samples;
        p.renderTarget.texture.type = this.renderer.getOutputBufferType();
        // Méthode publique de Three 0.186, absente des déclarations @types.
        const flow = (node: THREE.ContextNode<unknown>) => (node as THREE.ContextNode<unknown> & { getFlowContextData(): Record<string, unknown> }).getFlowContextData();
        if (p.contextNode) this.renderer.contextNode = context({ ...flow(previous), ...flow(p.contextNode) });
        await p.compileAsync(this.renderer);
      } finally { this.renderer.contextNode = previous; this.renderer.setRenderTarget(target); this.renderer.setMRT(mrt); }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  render(ao = !!this.applied?.ambientOcclusion) {
    // Three 0.186 met les passes FRAME en cache au rythme de son Animation.
    // Un export/capture peut présenter plusieurs vues dans ce même tick. Leur
    // donner une identité distincte évite de réutiliser une image animée en pause.
    // Un seul incrément par présentation, jamais par sous-passe ou carte d'ombre.
    const nodes = (this.renderer as unknown as { _nodes: { nodeFrame: THREE.NodeFrame } })._nodes;
    nodes.nodeFrame.update();
    const pipeline = this.pipelines[ao ? 1 : 0], output = this.outputFor(this.hairTemporal, ao);
    if (pipeline.outputNode !== output) { pipeline.outputNode = output; pipeline.needsUpdate = true; }
    this.shadowCache.update(this.scene, this.keyLight); pipeline.render();
  }

  dispose() {
    this.hairResolve.forEach(node => node.dispose()); this.hairPasses.forEach(node => node.dispose()); this.basePasses.forEach(node => node.dispose());
    this.pipelines.forEach(pipeline => pipeline.dispose()); this.aoNode.dispose(); this.pmrem.dispose();
    for (const target of this.environments.values()) target.dispose();
    this.environments.clear(); this.scene.environment = null; this.scene.backgroundNode = null;
  }
}
