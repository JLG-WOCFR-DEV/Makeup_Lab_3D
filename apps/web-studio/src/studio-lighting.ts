import { ringEnvironmentTarget } from './ring-environment';
import type { EyeLightState } from './eye-pupil';
import type { MoodRig } from './fx-mood';
import * as THREE from 'three/webgpu';
import {
  builtinAOContext,
  context,
  float,
  Fn,
  mrt,
  normalView,
  output,
  pass,
  positionView,
  screenUV,
  uniform,
  vec4,
} from 'three/tsl';
import { HairNodeMaterial } from './hair-shading';
import { HairTemporalNode, HairTemporalState } from './hair-temporal';
import { HairCameraState, HairCameraTemporalNode } from './hair-camera-temporal';
import { StudioShadowCache } from './studio-shadow-cache';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { clampDirectLight, directLightDirection, directionToDirectLight, type DirectLightAngles } from './liquid-glass';
import {
  fillDirection,
  illuminantMultiplier,
  keyPanel,
  LIGHT_RIG,
  LIGHT_TOUCH,
  lightingPreset,
  lightTouch,
  movedDirection,
  NO_TOUCH,
  normalize,
  onlySources,
  panelArea,
  sourceSpread,
  touchScale,
  type EnvironmentPanel,
  type LightingDefinition,
  type LightingPreset,
  type LightingSettings,
  type LightSources,
  type LightTouch,
  type ToneMappingId,
} from './lighting';

/**
 * makeup-fx-halo-v1 : posée sur `scene.userData.makeupFxHalo` par la scène FX (chargée à la demande) quand l'étude porte
 * un fini FX visible. Sans elle, la sortie reste exactement celle d'avant. `node()` reçoit la scène, la caméra et la pré-passe
 * d'occlusion (sa profondeur cache les éclats derrière une surface plus proche) et rend le halo linéaire, ajouté avant l'illuminant et le tone mapping.
 */
export interface FxHaloSource {
  active: boolean;
  node(scene: THREE.Scene, camera: THREE.Camera, prepass: THREE.PassNode): ReturnType<typeof vec4>;
}

const TONE_MAPPING: Record<ToneMappingId, THREE.ToneMapping> = {
  neutral: THREE.NeutralToneMapping,
  agx: THREE.AgXToneMapping,
  aces: THREE.ACESFilmicToneMapping,
};
const ROOM_SIZE = 40,
  PANEL_DISTANCE = 14;
/** Backdrop of the stage, in linear sRGB; kept stable whatever the light or exposure. */
const BACKDROP = new THREE.Color('#e7e7e3');
/** fx-mood-v2 : environnements d'ambiance gardés en mémoire (un PMREM chacun). */
const RIG_ENVIRONMENTS = 4;

/** face-shadow-v1 (`face-shadow.ts`) : filtre d'ombre de remplacement, posé par le studio quand l'option est active. */
export interface FaceShadow {
  attach(light: THREE.DirectionalLight): void;
  detach(light: THREE.DirectionalLight): void;
  update(light: THREE.DirectionalLight, spread: number): void;
  /** glint-shadow-v1 : part de la lampe reçue par les paillettes du fragment. */
  glints(light: THREE.DirectionalLight): THREE.Node<'float'>;
}

/** État privé de Three lu par la précompilation ; vérifié par le compteur de pipelines inutilisés du pilote de chargement. */
const internals = (renderer: THREE.Renderer) => renderer as unknown as { _callDepth: number };
/**
 * Lance `run()` (un `compileAsync`) et résout `built` dès que Three a construit les nœuds et demandé les pipelines de
 * chacun de ses éléments : il ne reste alors que des compilations de pipelines en vol, sans état de précompilation actif.
 * Repose sur deux méthodes privées de Three 0.187 ; sans elles, `built` attend la fin de `run()` (ancien comportement).
 */
function trackBuilds(renderer: THREE.Renderer, run: () => Promise<void>) {
  const r = renderer as unknown as {
    _createObjectPipeline?: (...a: unknown[]) => unknown;
    _compilationPromises: unknown[] | null;
    _pipelines?: { getForRender?: (...a: unknown[]) => unknown };
  };
  const create = r._createObjectPipeline,
    pipelines = r._pipelines,
    getForRender = pipelines?.getForRender;
  if (
    typeof create !== 'function' ||
    !pipelines ||
    typeof getForRender !== 'function' ||
    Object.hasOwn(r, '_createObjectPipeline') ||
    Object.hasOwn(pipelines, 'getForRender')
  ) {
    const done = run();
    return { built: done, done };
  }
  let queued = 0,
    requested = 0,
    enumerated = false,
    release!: () => void;
  const built = new Promise<void>(resolve => {
    release = resolve;
  });
  const restore = () => {
    delete (r as { _createObjectPipeline?: unknown })._createObjectPipeline;
    delete (pipelines as { getForRender?: unknown }).getForRender;
    release();
  };
  r._createObjectPipeline = function (this: typeof r, ...a: unknown[]) {
    if (this._compilationPromises !== null) queued++;
    return create.apply(this, a);
  };
  pipelines.getForRender = function (this: unknown, ...a: unknown[]) {
    const out = getForRender.apply(this, a);
    if (enumerated && ++requested >= queued) restore();
    return out;
  };
  let done: Promise<void>;
  try {
    done = run();
  } catch (error) {
    restore();
    throw error;
  }
  // La partie synchrone a tout mis en file. Sans élément en file (ou si elle a attendu), on attend la fin.
  enumerated = queued > 0;
  if (!enumerated) void done.finally(restore).catch(() => {});
  return {
    built: Promise.race([
      built,
      done.then(
        () => {},
        () => {},
      ),
    ]).finally(restore),
    done,
  };
}

function emissive(intensity: number, tint: [number, number, number] = [1, 1, 1]) {
  // Emissive-only material, as in RoomEnvironment (three.js #31348).
  return new THREE.MeshLambertMaterial({
    color: 0x000000,
    emissive: new THREE.Color(...tint),
    emissiveIntensity: intensity,
    side: THREE.DoubleSide,
  });
}

function panelObject(panel: EnvironmentPanel) {
  const material = emissive(panel.intensity, panel.tint);
  const group = new THREE.Group();
  if (panel.shape === 'dish')
    group.add(new THREE.Mesh(new THREE.RingGeometry(panel.width * 0.1, panel.width / 2, 48), material));
  else if (panel.shape === 'disc') group.add(new THREE.Mesh(new THREE.CircleGeometry(panel.width / 2, 32), material));
  else if (panel.shape === 'ring')
    group.add(new THREE.Mesh(new THREE.TorusGeometry(panel.width / 2, panel.width * 0.07, 12, 64), material));
  else if (panel.shape === 'bulbs') {
    // Bulbs around a mirror frame: three per side, four on top.
    const bulb = new THREE.SphereGeometry(0.45, 12, 8);
    const points: [number, number][] = [];
    for (let i = 0; i < 4; i++) points.push([-panel.width / 2 + ((i + 0.5) * panel.width) / 4, panel.height / 2]);
    for (let i = 0; i < 3; i++)
      for (const side of [-1, 1])
        points.push([(side * panel.width) / 2, panel.height / 2 - ((i + 1) * panel.height) / 4]);
    for (const [x, y] of points) {
      const mesh = new THREE.Mesh(bulb, material);
      mesh.position.set(x, y, 0);
      group.add(mesh);
    }
  } else group.add(new THREE.Mesh(new THREE.PlaneGeometry(panel.width, panel.height), material));
  placePanel(group, panel.direction);
  return group;
}
function placePanel(group: THREE.Object3D, direction: EnvironmentPanel['direction'], distance = PANEL_DISTANCE) {
  group.position.copy(new THREE.Vector3(...normalize(direction)).multiplyScalar(distance));
  group.lookAt(0, 0, 0);
}

/** Procedural studio environment: walls, floor and emissive sources, rendered in relative white. */
export function environmentScene(preset: Pick<LightingDefinition, 'room' | 'panels'>) {
  const scene = new THREE.Scene();
  const tint = preset.room.tint ?? [1, 1, 1];
  const half = ROOM_SIZE / 2;
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(ROOM_SIZE, ROOM_SIZE, ROOM_SIZE),
    emissive(preset.room.walls, tint),
  );
  (walls.material as THREE.Material).side = THREE.BackSide;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_SIZE, ROOM_SIZE), emissive(preset.room.floor, tint));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -half + 0.01;
  const panels = preset.panels.map(panelObject);
  scene.add(walls, floor, ...panels);
  scene.userData.panels = panels;
  return scene;
}

/** Matériau émissif d'une source du décor : le même pour toutes ses pièces. */
const panelLight = (group: THREE.Object3D) => (group.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial;

function disposeScene(scene: THREE.Scene) {
  const resources = new Set<{ dispose(): void }>();
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      resources.add(mesh.geometry);
      resources.add(mesh.material as THREE.Material);
    }
  });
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
  /** Orientation directe de la keyLight (lot 34) ; remise à null à chaque changement de préréglage. */
  private directLight: DirectLightAngles | null = null;
  /** light-rig-v1 : décor dont le panneau principal est déplacé, gardé d'un mouvement à l'autre, et sa cible unique. */
  private movedRig: { id: string; scene: THREE.Scene; panel: number; fill: THREE.Object3D } | null = null;
  private movedTarget: THREE.CubeRenderTarget | null = null;
  /** Les reflets attendent d'être recalculés : une fois par image au plus, juste avant elle. */
  private movedStale = false;
  private movedAt = -Infinity;
  /** light-touch-v1 : douceur et débouchage ; remis à zéro avec l'orientation, à chaque changement de préréglage. */
  private touch: LightTouch = NO_TOUCH;
  /** Un curseur qui repasse par zéro garde la cible déplacée : revenir au préréglage reconstruirait les matériaux. */
  private touched = false;
  /** light-solo-v1 : le temps d'un aperçu du guide, une source seule ou toutes sauf elle. */
  private sources: { id: string; definition: LightingDefinition } | null = null;
  /** face-shadow-v1 : ombres du visage sur lui-même, chargées à la demande. `null` rend exactement comme avant. */
  private faceShadow: FaceShadow | null = null;
  /** fx-mood-v1 : teinte de l'ambiance de l'Atelier FX, appliquée à l'illuminant ; `null` = éclairage du préréglage. */
  private moodLight: readonly [number, number, number] | null = null;
  /** fx-mood-v2 : éclairage de soirée qui remplace celui du préréglage tant qu'une ambiance est posée. */
  private rig: MoodRig | null = null;
  /** Environnements des ambiances, par `rig.id` (au centième de curseur), les plus récents en dernier. */
  private rigEnvironments = new Map<string, THREE.RenderTarget>();
  /**
   * fx-mood-v4 : contre-jour réel de l'ambiance, sans ombre. Ajouté à la scène seulement pendant une ambiance : une
   * lumière de plus coûte à tous les matériaux, même éteinte.
   */
  private backLight: THREE.DirectionalLight | null = null;
  private flash = 0;
  /** Profondeur d'appel du rendu de la pré-passe, imbriqué dans la passe principale ; relevée à chaque rendu réel. */
  private prepassDepth = 3;
  /** Idem pour la passe principale, rendue depuis le quad de sortie. */
  private beautyDepth = 1;
  /** Vrai pendant `prepare()` : ni la pré-passe ni l'occlusion ne sont rendues par la compilation des matériaux. */
  private compiling = false;
  /** Contexte de nœuds du moteur hors de toute passe, relevé au début de chaque rendu et de chaque préparation. */
  private baseContext: THREE.WebGPURenderer['contextNode'] | null = null;
  /**
   * studio-glass-v1 (lot 40c) : passe de verre posée par le studio quand des îlots la demandent. `null` (défaut) rend
   * exactement comme avant ; sinon la scène passe par sa cible avant d'atteindre le canevas.
   */
  glass: { render(scene: () => void): void } | null = null;
  /** makeup-fx-halo-v1 : sorties avec le halo des éclats FX, par sortie de base, pour la source courante. */
  private haloed = new Map<THREE.Node, THREE.Node>();
  private haloSource: FxHaloSource | null = null;

  constructor(
    private renderer: THREE.WebGPURenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private keyLight: THREE.DirectionalLight,
  ) {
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
    const preCamera = (camera as THREE.PerspectiveCamera).clone();
    prePass.camera = preCamera;
    const renderPrepass = prePass.updateBefore.bind(prePass);
    prePass.updateBefore = frame => {
      if (this.compiling) return;
      preCamera.copy(camera as THREE.PerspectiveCamera, false);
      // Profondeur d'imbrication réelle de ce rendu : `prepare()` précompile dans le même contexte de rendu.
      this.prepassDepth = internals(renderer)._callDepth + 1;
      // Rendue depuis la passe principale, la pré-passe héritait de son contexte : ses matériaux lisaient l'occlusion
      // qu'elle sert à calculer (sans effet sur la normale et la profondeur écrites). Les compiler déclenchait donc ce
      // rendu, et chaque variante de passe principale leur donnait un autre contexte. Elle garde celui du moteur.
      const nested = renderer.contextNode;
      renderer.contextNode = this.baseContext ?? nested;
      try {
        return this.withoutFibres(() => renderPrepass(frame));
      } finally {
        renderer.contextNode = nested;
      }
    };
    this.aoNode = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera);
    // GTAONode.setup() marque son matériau à reconstruire à chaque matériau de la scène qui lit l'occlusion : le même
    // shader, à la numérotation près, et son pipeline étaient recréés une trentaine de fois par chargement.
    const setupAO = this.aoNode.setup.bind(this.aoNode);
    let aoOutput: ReturnType<typeof setupAO> | undefined;
    this.aoNode.setup = builder => (aoOutput ??= setupAO(builder));
    // Compiler un matériau qui lit l'occlusion met à jour ses nœuds : sans cette garde, la pré-passe et l'occlusion
    // étaient rendues pour de bon au milieu de la compilation, à une autre profondeur d'appel qu'à l'image, donc avec
    // des objets de rendu à part et une compilation synchrone de plus pour la peau.
    const renderAO = this.aoNode.updateBefore.bind(this.aoNode);
    this.aoNode.updateBefore = frame => {
      if (!this.compiling) renderAO(frame);
    };
    // Studio units: 18 units for the face height, about 1.1 cm per unit.
    this.aoNode.radius.value = 1.8;
    this.aoNode.thickness.value = 1.2;
    this.aoNode.distanceExponent.value = 1.4;
    this.aoNode.resolutionScale = 0.5;
    const scenePass = pass(scene, camera);
    const aoPass = pass(scene, camera);
    this.basePasses = [prePass, scenePass, aoPass];
    aoPass.contextNode = builtinAOContext(this.aoNode.getTextureNode().sample(screenUV).r);
    const lit = (node: ReturnType<typeof pass>) => vec4(node.getTextureNode().rgb.mul(this.illuminant), 1);
    this.withoutAO = lit(scenePass);
    this.withAO = lit(aoPass);
    const temporal = (useAO: boolean, reproject = false) => {
      const beauty = pass(scene, camera);
      this.hairPasses.push(beauty);
      beauty.setMRT(
        mrt({
          output,
          hairMask: Fn((builder: THREE.NodeBuilder) => {
            const hair = builder.material instanceof HairNodeMaterial && builder.material.filterReflections;
            return reproject ? (hair ? vec4(1, positionView.z.negate(), 0, 0) : vec4(0)) : vec4(float(hair ? 1 : 0));
          })(),
        }),
      );
      const mask = beauty.getTexture('hairMask');
      mask.type = reproject ? THREE.HalfFloatType : THREE.UnsignedByteType;
      if (reproject) mask.format = THREE.RGFormat;
      if (useAO) beauty.contextNode = builtinAOContext(this.aoNode.getTextureNode().sample(screenUV).r);
      const resolve = reproject
        ? new HairCameraTemporalNode(beauty.getTextureNode(), beauty.getTextureNode('hairMask'))
        : new HairTemporalNode(beauty.getTextureNode(), beauty.getTextureNode('hairMask'));
      this.hairResolve.push(resolve);
      if (resolve instanceof HairCameraTemporalNode) this.cameraResolve.push(resolve);
      return vec4(resolve.rgb.mul(this.illuminant), 1);
    };
    this.withHairAO = temporal(true);
    this.withoutHairAO = temporal(false);
    this.withCameraAO = temporal(true, true);
    this.withoutCameraAO = temporal(false, true);
    for (const beauty of [scenePass, aoPass, ...this.hairPasses]) {
      const renderBeauty = beauty.updateBefore.bind(beauty);
      beauty.updateBefore = frame => {
        this.beautyDepth = internals(renderer)._callDepth + 1;
        return renderBeauty(frame);
      };
    }
    this.pipelines = [
      new THREE.RenderPipeline(renderer, this.withoutAO),
      new THREE.RenderPipeline(renderer, this.withAO),
    ];
  }

  installRingEnvironment(bytes: ArrayBuffer) {
    const target = ringEnvironmentTarget(this.renderer, bytes);
    if (target) {
      this.environments.get('ringlight')?.dispose();
      this.environments.set('ringlight', target);
    }
  }

  private environment(preset: LightingDefinition) {
    let target = this.environments.get(preset.id);
    if (!target) {
      const scene = environmentScene(preset);
      target = this.pmrem.fromScene(scene, 0.02, 0.1, 100);
      disposeScene(scene);
      this.environments.set(preset.id, target);
    }
    return target.texture;
  }

  private rigEnvironment(rig: MoodRig) {
    let target = this.rigEnvironments.get(rig.id);
    if (target) this.rigEnvironments.delete(rig.id);
    else {
      const scene = environmentScene(rig);
      target = this.pmrem.fromScene(scene, 0.02, 0.1, 100);
      disposeScene(scene);
    }
    this.rigEnvironments.set(rig.id, target);
    // Le curseur d'ambiance produit un environnement par centième : n'en garder que quelques-uns.
    for (const [id, old] of this.rigEnvironments) {
      if (this.rigEnvironments.size <= RIG_ENVIRONMENTS) break;
      old.dispose();
      this.rigEnvironments.delete(id);
    }
    return target.texture;
  }

  /** Éclairage effectif : celui de l'ambiance fx-mood-v2 si elle est posée, sinon celui du préréglage. */
  private lit(): Pick<LightingDefinition, 'exposureEV' | 'key' | 'environmentIntensity' | 'room' | 'panels'> & {
    id: string;
  } {
    return this.rig ?? this.sources?.definition ?? lightingPreset(this.applied?.preset ?? 'neutral');
  }
  /** eye-pupil-v1 : ce que reçoivent les yeux. L'exposition n'en fait pas partie. */
  get eyeLight(): EyeLightState {
    const { directLight } = this;
    return {
      lit: this.lit(),
      preset: lightingPreset(this.applied?.preset ?? 'neutral'),
      mood: !!this.rig,
      toward: directLight ? directLightDirection(directLight.azimuth, directLight.elevation) : null,
      touch: this.touch,
    };
  }
  /** Le décor du préréglage ne suffit plus : son environnement est recalculé, dans la cible de `light-rig-v1`. */
  private get adjusted() {
    return !!this.directLight || this.touched || (!!this.sources && !this.rig);
  }
  private presetEnvironment() {
    return this.rig
      ? this.rigEnvironment(this.rig)
      : this.environment(lightingPreset(this.applied?.preset ?? 'neutral'));
  }

  /** light-rig-v1 : reflets et lumière douce de la source déplacée. Sans déplacement, le préréglage est rendu tel quel. */
  private moveEnvironment() {
    this.movedStale = false;
    const { directLight, touch } = this,
      source = this.lit();
    if (!this.adjusted) return;
    const id = this.rig ? source.id : (this.sources?.id ?? source.id);
    if (this.movedRig?.id !== id) {
      if (this.movedRig) disposeScene(this.movedRig.scene);
      const scene = environmentScene(source),
        fill = panelObject({ direction: [0, 0, 1], width: 1, height: 1, intensity: 0 });
      scene.add(fill);
      this.movedRig = { id, scene, panel: keyPanel(source.panels, source.key.direction), fill };
    }
    const { scene, panel, fill } = this.movedRig,
      toward = directLight
        ? directLightDirection(directLight.azimuth, directLight.elevation)
        : normalize(source.key.direction);
    // Ciel couvert : aucune source à déplacer ni à élargir.
    if (panel < 0 && !touch.fill && (!this.sources || this.rig)) {
      this.scene.environment = this.presetEnvironment();
      return;
    }
    if (panel >= 0) {
      const group = (scene.userData.panels as THREE.Object3D[])[panel]!,
        own = source.panels[panel]!,
        scale = touchScale(touch);
      placePanel(group, directLight ? movedDirection(own.direction, source.key.direction, toward) : own.direction);
      // Plus grande mais moins vive : le visage reçoit la même quantité de lumière.
      group.scale.setScalar(scale);
      panelLight(group).emissiveIntensity = own.intensity / scale ** 2;
    }
    fill.visible = !!touch.fill;
    if (touch.fill) {
      const strongest = Math.max(...source.panels.map(p => p.intensity * panelArea(p)), 0),
        { reflector, flag, gain, distance } = LIGHT_TOUCH;
      placePanel(fill, fillDirection(toward), distance);
      fill.scale.setScalar(touch.fill > 0 ? reflector : flag * -touch.fill);
      panelLight(fill).emissiveIntensity = touch.fill > 0 ? (touch.fill * gain * strongest) / reflector ** 2 : 0;
    }
    // Même cible à chaque fois : la peau et les cheveux gardent leur texture, donc leurs shaders.
    this.movedTarget = this.pmrem.fromScene(scene, 0.02, 0.1, 100, { renderTarget: this.movedTarget });
    this.scene.environment = this.movedTarget.texture;
  }

  private placeKey() {
    const source = this.lit();
    this.movedStale = this.adjusted;
    this.scene.environment = this.presetEnvironment();
    this.scene.environmentIntensity = source.environmentIntensity;
    this.keyLight.color.setRGB(...(source.key.tint ?? [1, 1, 1]));
    const direction = this.directLight
      ? directLightDirection(this.directLight.azimuth, this.directLight.elevation)
      : normalize(source.key.direction);
    this.keyLight.position.set(...direction).multiplyScalar(30);
    this.placeBackLight(this.rig?.back ?? null);
  }

  private placeBackLight(back: MoodRig['back'] | null) {
    if (!back) {
      this.backLight?.target.removeFromParent();
      this.backLight?.removeFromParent();
      return;
    }
    if (!this.backLight) {
      this.backLight = new THREE.DirectionalLight(0xffffff, 0);
      this.backLight.name = 'fx-mood-back-light';
    }
    const light = this.backLight,
      parent = this.keyLight.parent ?? this.scene;
    // Même repère que la lumière clé (tête), cible à l'origine comme elle.
    if (light.parent !== parent) parent.add(light, light.target);
    light.color.setRGB(...back.tint);
    light.intensity = back.intensity;
    light.position.set(...normalize(back.direction)).multiplyScalar(30);
  }

  apply(settings: LightingSettings) {
    const previous = this.applied;
    const preset = lightingPreset(settings.preset);
    this.applied = { ...settings };
    if (previous?.preset !== preset.id) {
      this.directLight = null;
      this.touch = NO_TOUCH;
      this.touched = false;
      this.sources = null;
      this.placeKey();
    }
    this.setFlashBoost(0);
    if (this.renderer.toneMapping !== TONE_MAPPING[settings.toneMapping]) {
      this.renderer.toneMapping = TONE_MAPPING[settings.toneMapping];
    }
    this.temporalState.reset();
    this.cameraState.reset();
    this.hairResolve.forEach(node => node.reset());
  }

  /** Orientation directe de la keyLight (degrés) ; `null` rétablit exactement le préréglage courant. */
  setDirectLight(angles: DirectLightAngles | null) {
    const moved = this.adjusted;
    this.directLight = angles ? clampDirectLight(angles) : null;
    const direction = this.directLight
      ? directLightDirection(this.directLight.azimuth, this.directLight.elevation)
      : normalize(this.lit().key.direction);
    this.keyLight.position.set(...direction).multiplyScalar(30);
    this.settleMoved(moved);
  }
  private settleMoved(moved: boolean) {
    this.movedStale = this.adjusted;
    // Retour au préréglage : son propre environnement, jamais une copie recalculée.
    if (moved && !this.adjusted) this.placeKey();
    this.temporalState.reset();
    this.cameraState.reset();
    this.hairResolve.forEach(node => node.reset());
  }

  /** light-touch-v1 : douceur de la source et débouchage ; `null` rend exactement le préréglage. */
  setLightTouch(touch: Partial<LightTouch> | null) {
    const moved = this.adjusted;
    this.touch = lightTouch(touch);
    this.touched = !!touch;
    this.settleMoved(moved);
  }
  /** `null` tant que rien n'a été réglé. */
  get lightTouch(): LightTouch | null {
    return this.touched ? this.touch : null;
  }

  /** light-solo-v1 : une source seule, ou sans elle ; `null` rend toutes les sources. */
  setSources(sources: LightSources | null) {
    const moved = this.adjusted,
      preset = lightingPreset(this.applied?.preset ?? 'neutral');
    this.sources = sources
      ? { id: `${preset.id} ${JSON.stringify(sources)}`, definition: onlySources(preset, sources) }
      : null;
    this.settleMoved(moved);
    this.setFlashBoost(this.flash);
  }

  /** face-shadow-v1 : `null` rend le filtre d'ombre d'origine. Les matériaux éclairés se recompilent. */
  setFaceShadow(faceShadow: FaceShadow | null) {
    if (faceShadow === this.faceShadow) return false;
    this.faceShadow?.detach(this.keyLight);
    this.faceShadow = faceShadow;
    faceShadow?.attach(this.keyLight);
    this.hairResolve.forEach(node => node.reset());
    return true;
  }

  getDirectLightAngles(): DirectLightAngles {
    if (this.directLight) return { ...this.directLight };
    return directionToDirectLight(this.lit().key.direction);
  }

  get hasDirectLightOverride(): boolean {
    return this.directLight !== null;
  }

  /** Décor procédural du mode Shooting (lot 32) : `null` rétablit exactement le fond neutre du studio (`0/255`). */
  setShootingBackdrop(texture: THREE.Texture | null, blur = 0) {
    this.scene.backgroundNode = texture ? null : this.backdrop;
    this.scene.background = texture;
    this.scene.backgroundBlurriness = texture ? blur : 0;
    this.temporalState.reset();
    this.cameraState.reset();
    this.hairResolve.forEach(node => node.reset());
  }

  /**
   * fx-mood : multiplie la lumière par la teinte de l'ambiance (luminance 1) et, avec `rig` (fx-mood-v2), remplace
   * l'environnement, la lumière clé et l'exposition du préréglage. `null` rend exactement l'éclairage du préréglage
   * (une orientation directe de la lumière clé reste prioritaire dans les deux cas).
   */
  setMoodLight(light: readonly [number, number, number] | null, rig: MoodRig | null = null) {
    this.moodLight = light ? [light[0], light[1], light[2]] : null;
    const next = light ? rig : null;
    if (next?.id !== this.rig?.id) {
      this.rig = next;
      if (this.applied) this.placeKey();
      this.temporalState.reset();
      this.cameraState.reset();
      this.hairResolve.forEach(node => node.reset());
    }
    this.setFlashBoost(this.flash);
  }

  /** Éclat spéculaire bref du flash appareil photo (0 = aucun écart sur la lumière ni l'exposition). */
  setFlashBoost(amount: number) {
    const settings = this.applied;
    if (!settings) return;
    const source = this.lit(),
      boost = Math.max(0, Math.min(1, amount)),
      white = illuminantMultiplier(settings.kelvin),
      mood = this.moodLight,
      [r, g, b] = mood ? [white[0] * mood[0], white[1] * mood[1], white[2] * mood[2]] : white,
      exposure = 2 ** (source.exposureEV + settings.exposureEV) * (1 + boost * 0.42);
    this.flash = boost;
    this.illuminant.value.set(r, g, b);
    this.keyLight.intensity = source.key.intensity * (1 + boost * 1.45);
    this.renderer.toneMappingExposure = exposure;
    this.backdrop.value.set(BACKDROP.r / (r * exposure), BACKDROP.g / (g * exposure), BACKDROP.b / (b * exposure));
  }

  private outputFor(mode: false | 'fixed' | 'camera', ao: boolean) {
    if (mode === 'camera') return ao ? this.withCameraAO : this.withoutCameraAO;
    if (mode === 'fixed') return ao ? this.withHairAO : this.withoutHairAO;
    return ao ? this.withAO : this.withoutAO;
  }
  /** Repart d'une histoire vide, comme à l'activation du filtre : sert quand la coiffure attendue arrive enfin. */
  resetHairTemporal() {
    this.temporalState.reset();
    this.cameraState.reset();
    this.hairResolve.forEach(node => node.reset());
  }
  setHairTemporal(
    enabled: boolean,
    key: string,
    seconds: number,
    camera: THREE.Camera,
    hairTransform?: THREE.Matrix4,
    reproject = false,
    frameSeconds = performance.now() / 1000,
  ) {
    camera.updateMatrixWorld();
    const mode = enabled ? (reproject ? 'camera' : 'fixed') : false;
    if (mode !== this.hairTemporal) {
      this.temporalState.reset();
      this.cameraState.reset();
    }
    const weight =
      mode === 'camera'
        ? this.cameraState.step(key, seconds, camera, hairTransform, frameSeconds)
        : mode === 'fixed'
          ? this.temporalState.step(key, seconds, [
              ...camera.matrixWorld.elements,
              ...camera.projectionMatrix.elements,
              ...(hairTransform?.elements ?? []),
            ])
          : 0;
    if (!enabled) {
      this.temporalState.reset();
      this.cameraState.reset();
    }
    this.hairResolve.forEach(node => {
      node.weight.value = weight;
    });
    for (const node of this.cameraResolve) {
      node.cameraMoving.value = this.cameraState.moving;
      node.inverseProjection.value.copy(this.cameraState.inverseProjection);
      node.previousProjection.value.copy(this.cameraState.previousProjection);
      node.toPreviousView.value.copy(this.cameraState.toPreviousView);
    }
    if (mode !== this.hairTemporal) {
      this.hairTemporal = mode;
      this.hairResolve.forEach(node => node.reset());
    }
  }
  /** La pré-passe d'occlusion ne rend pas les fibres (`userData.skipAOPrepass`). */
  private withoutFibres<T>(run: () => T): T {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverseVisible(object => {
      if (object.userData.skipAOPrepass) hidden.push(object);
    });
    for (const object of hidden) object.visible = false;
    try {
      return run();
    } finally {
      for (const object of hidden) object.visible = true;
    }
  }
  /**
   * Compile les matériaux de la configuration active avec ses MRT et son contexte AO. Le rendu de préparation qui suit
   * chauffe aussi les quads.
   *
   * Un pipeline précompilé ne sert que si Three retrouve le même objet de rendu : même contexte de rendu (cible, MRT,
   * profondeur d'appel) et même nœud de contexte. La pré-passe est rendue depuis la passe principale ; compilée hors de
   * cette imbrication, aucun de ses pipelines ne servait, et tous étaient recompilés de façon synchrone au premier rendu.
   * `scripts/load-shaders-drive.mjs` compte les pipelines créés puis jamais utilisés : ce nombre doit rester nul.
   *
   * `arriving` (startup-early-brush-v1) : seul cet objet, encore masqué dans la scène, est compilé. Il n'est montré à
   * Three que le temps de l'inventaire ; les images présentées entre-temps ne le voient pas.
   */
  async prepare(ao = !!this.applied?.ambientOcclusion, arriving?: THREE.Object3D) {
    const beauty =
      this.hairTemporal === false
        ? this.basePasses[ao ? 2 : 1]!
        : this.hairPasses[(this.hairTemporal === 'camera' ? 2 : 0) + (ao ? 0 : 1)]!;
    const renderer = this.renderer,
      state = internals(renderer);
    const target = renderer.getRenderTarget(),
      mrt = renderer.getMRT(),
      previous = renderer.contextNode;
    const transparent = renderer.transparent,
      opaque = renderer.opaque;
    this.baseContext = previous;
    this.compiling = true;
    // Three mémorise la clé d'environnement (lumières, ombres) par numéro d'appel de rendu. La carte d'opacité des
    // cheveux vient d'être rendue sans lumières, sous ce même numéro : compilés avec sa clé, tous les objets de rendu
    // seraient jetés au premier rendu réel, pipelines compris.
    (renderer.info as { calls: number }).calls++;
    // Three choisit le contexte de rendu et les objets dans la partie synchrone de l'appel : mêmes objets et même
    // imbrication qu'au rendu. Il ajoute lui-même 1 à la profondeur d'appel : décalage relatif.
    // `PassNode.compileAsync()` est déroulé ici (cible, MRT, contexte) pour que la passe principale puisse construire ses
    // nœuds pendant que les pipelines de la pré-passe compilent encore (`startup-overlap-v1`) : Three ne lit le contexte
    // de nœuds qu'en construisant, jamais en attendant ses pipelines, et sa restauration ne vient qu'à la fin des deux.
    const size = new THREE.Vector2();
    const start = (p: THREE.PassNode, depth: number, prepass: boolean) => {
      p.renderTarget.samples = p.options.samples === undefined ? renderer.samples : p.options.samples;
      p.renderTarget.texture.type = renderer.getOutputBufferType();
      renderer.getDrawingBufferSize(size);
      p.setSize(size.width, size.height);
      renderer.setRenderTarget(p.renderTarget);
      renderer.setMRT(p.getMRT());
      renderer.contextNode = previous;
      if (p.contextNode !== null)
        renderer.contextNode = (
          p as unknown as { _getContextNode(r: THREE.Renderer): typeof previous }
        )._getContextNode(renderer);
      const shift = depth - 1 - state._callDepth;
      state._callDepth += shift;
      if (prepass) {
        renderer.transparent = p.transparent;
        renderer.opaque = p.opaque;
      }
      let job: ReturnType<typeof trackBuilds>;
      const compile = () =>
        arriving
          ? renderer.compileAsync(arriving, p.camera, p.scene as THREE.Scene)
          : renderer.compileAsync(p.scene, p.camera);
      try {
        if (arriving) arriving.visible = true;
        job = trackBuilds(renderer, () => (prepass ? this.withoutFibres(compile) : compile()));
      } finally {
        if (arriving) arriving.visible = false;
        renderer.transparent = transparent;
        renderer.opaque = opaque;
        // Three a noté cet état pour chaque objet mis en file et le remet lui-même : le studio peut présenter des images
        // pendant que les pipelines compilent.
        state._callDepth -= shift;
        renderer.contextNode = previous;
        renderer.setRenderTarget(target);
        renderer.setMRT(mrt);
      }
      const done = Promise.all([job.built, job.done]).then(() => {});
      void done.catch(() => {});
      return { built: job.built, done };
    };
    const pending: Promise<void>[] = [];
    try {
      if (ao) {
        const prePass = this.basePasses[0]!;
        (prePass.camera as THREE.PerspectiveCamera).copy(this.camera as THREE.PerspectiveCamera, false);
        const pre = start(prePass, this.prepassDepth, true);
        pending.push(pre.done);
        await pre.built;
      }
      const main = start(beauty, this.beautyDepth, false);
      pending.push(main.done);
      await main.built;
      await Promise.all(pending);
      await new Promise(resolve => setTimeout(resolve, 0));
    } finally {
      // Une passe échouée ne laisse pas l'autre compiler après la restauration.
      await Promise.allSettled(pending);
      this.compiling = false;
    }
  }
  /**
   * Rendu de la boucle d'image. La lumière et ses ombres suivent à chaque image ; les reflets, au rythme de `LIGHT_RIG`.
   * Vrai s'il en reste à calculer : une autre image est due.
   */
  renderPaced(time: number): boolean {
    const late = this.movedStale && time - this.movedAt < LIGHT_RIG.every && time >= this.movedAt;
    if (this.movedStale && !late) this.movedAt = time;
    if (late) this.movedStale = false;
    this.render();
    this.movedStale = late;
    return late;
  }
  /** Appelé avant chaque rendu (boucle d'image et rendu hors boucle) : met à jour les textures composées hors écran. */
  onBeforeRender: (() => void) | null = null;
  render(ao?: boolean) {
    // Une image présentée pendant une compilation en arrière-plan rend sa pré-passe et son occlusion pour de bon.
    const { compiling } = this;
    this.compiling = false;
    // Hors de la boucle d'image (`present`), toujours exact : un export ne montre jamais des reflets en retard.
    if (this.movedStale) this.moveEnvironment();
    this.onBeforeRender?.();
    try {
      this.present(ao);
    } finally {
      this.compiling = compiling;
    }
  }
  private present(ao = !!this.applied?.ambientOcclusion) {
    // Three 0.186 met les passes FRAME en cache au rythme de son Animation.
    // Un export/capture peut présenter plusieurs vues dans ce même tick. Leur
    // donner une identité distincte évite de réutiliser une image animée en pause.
    // Un seul incrément par présentation, jamais par sous-passe ou carte d'ombre.
    const nodes = (this.renderer as unknown as { _nodes: { nodeFrame: THREE.NodeFrame } })._nodes;
    this.baseContext = this.renderer.contextNode;
    nodes.nodeFrame.update();
    const pipeline = this.pipelines[ao ? 1 : 0];
    let output = this.outputFor(this.hairTemporal, ao);
    const halo = this.scene.userData?.makeupFxHalo as FxHaloSource | undefined;
    if (halo?.active) {
      if (halo !== this.haloSource) {
        this.haloed.clear();
        this.haloSource = halo;
      }
      let lit = this.haloed.get(output);
      if (!lit) {
        const glow = halo.node(this.scene, this.camera, this.basePasses[0]!);
        this.haloed.set(
          output,
          (lit = vec4((output as ReturnType<typeof vec4>).rgb.add(glow.mul(this.illuminant)), 1)),
        );
      }
      output = lit;
    }
    if (pipeline.outputNode !== output) {
      pipeline.outputNode = output;
      pipeline.needsUpdate = true;
    }
    this.shadowCache.update(this.scene, this.keyLight);
    this.faceShadow?.update(this.keyLight, sourceSpread(this.lit()) * touchScale(this.touch));
    if (this.glass) this.glass.render(() => pipeline.render());
    else pipeline.render();
  }

  dispose() {
    this.hairResolve.forEach(node => node.dispose());
    this.hairPasses.forEach(node => node.dispose());
    this.basePasses.forEach(node => node.dispose());
    this.pipelines.forEach(pipeline => pipeline.dispose());
    this.aoNode.dispose();
    this.pmrem.dispose();
    for (const target of this.environments.values()) target.dispose();
    this.environments.clear();
    for (const target of this.rigEnvironments.values()) target.dispose();
    this.rigEnvironments.clear();
    if (this.movedRig) disposeScene(this.movedRig.scene);
    this.movedTarget?.dispose();
    this.placeBackLight(null);
    this.backLight?.dispose();
    this.scene.environment = null;
    this.scene.background = null;
    this.scene.backgroundBlurriness = 0;
    this.scene.backgroundNode = null;
  }
}
