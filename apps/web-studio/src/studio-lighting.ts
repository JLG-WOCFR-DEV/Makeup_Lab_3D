import * as THREE from 'three/webgpu';
import { builtinAOContext, mrt, normalView, pass, screenUV, uniform, vec4 } from 'three/tsl';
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
  if (panel.shape === 'ring') group.add(new THREE.Mesh(new THREE.TorusGeometry(panel.width / 2, panel.width * .07, 12, 64), material));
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
  private pipeline: THREE.RenderPipeline;
  private illuminant = uniform(new THREE.Vector3(1, 1, 1));
  private backdrop = uniform(new THREE.Vector3(BACKDROP.r, BACKDROP.g, BACKDROP.b));
  private withAO: THREE.Node;
  private withoutAO: THREE.Node;
  private aoNode: ReturnType<typeof ao>;
  private applied: LightingSettings | null = null;
  /** Key direction of the preset, before the lookdev-v1 rotation. */
  private keyDirection = new THREE.Vector3(0, 0, 1);
  private rotation = 0;

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, camera: THREE.Camera, private keyLight: THREE.DirectionalLight) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // The backdrop is divided by the output gains, so tone mapping leaves it close to the page colour.
    scene.backgroundNode = this.backdrop;
    const prePass = pass(scene, camera, { samples: 0 });
    prePass.transparent = false;
    prePass.setMRT(mrt({ output: normalView }));
    this.aoNode = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera);
    // Studio units: 18 units for the face height, about 1.1 cm per unit.
    this.aoNode.radius.value = 1.8; this.aoNode.thickness.value = 1.2; this.aoNode.distanceExponent.value = 1.4;
    this.aoNode.resolutionScale = .5;
    const scenePass = pass(scene, camera);
    const aoPass = pass(scene, camera);
    aoPass.contextNode = builtinAOContext(this.aoNode.getTextureNode().sample(screenUV).r);
    const lit = (node: ReturnType<typeof pass>) => vec4(node.getTextureNode().rgb.mul(this.illuminant), 1);
    this.withoutAO = lit(scenePass); this.withAO = lit(aoPass);
    this.pipeline = new THREE.RenderPipeline(renderer, this.withAO);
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
      this.keyLight.color.setRGB(1, 1, 1);
      this.keyLight.intensity = preset.key.intensity;
      this.keyDirection.set(...normalize(preset.key.direction));
      this.placeKey();
    }
    const [r, g, b] = illuminantMultiplier(settings.kelvin);
    this.illuminant.value.set(r, g, b);
    const exposure = 2 ** (preset.exposureEV + settings.exposureEV);
    this.renderer.toneMappingExposure = exposure;
    this.backdrop.value.set(BACKDROP.r / (r * exposure), BACKDROP.g / (g * exposure), BACKDROP.b / (b * exposure));
    if (this.renderer.toneMapping !== TONE_MAPPING[settings.toneMapping]) {
      this.renderer.toneMapping = TONE_MAPPING[settings.toneMapping]; this.pipeline.needsUpdate = true;
    }
    const output = settings.ambientOcclusion ? this.withAO : this.withoutAO;
    if (this.pipeline.outputNode !== output) { this.pipeline.outputNode = output; this.pipeline.needsUpdate = true; }
    this.applied = { ...settings };
  }

  /**
   * Turns the whole lighting around the vertical axis (lookdev-v1): the environment through
   * `scene.environmentRotation`, sampled along Rᵀ·v, and the shadowed key along R·d, so that
   * the key stays aligned with its panel.
   */
  setRotation(angle: number) {
    if (angle === this.rotation) return;
    this.rotation = angle; this.scene.environmentRotation.set(0, angle, 0);
    this.placeKey();
  }

  private placeKey() {
    this.keyLight.position.copy(this.keyDirection).applyEuler(this.scene.environmentRotation).multiplyScalar(30);
  }

  render() { this.pipeline.render(); }

  dispose() {
    this.pipeline.dispose(); this.aoNode.dispose(); this.pmrem.dispose();
    for (const target of this.environments.values()) target.dispose();
    this.environments.clear(); this.scene.environment = null; this.scene.backgroundNode = null; this.scene.environmentRotation.set(0, 0, 0);
  }
}
