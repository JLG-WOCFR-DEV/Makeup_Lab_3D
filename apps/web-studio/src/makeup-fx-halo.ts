import * as THREE from 'three/webgpu';
import {
  cameraFar,
  cameraNear,
  context,
  float,
  pass,
  perspectiveDepthToViewZ,
  screenUV,
  uniform,
  vec3,
} from 'three/tsl';
import type { FxHaloSource } from './studio-lighting';

/**
 * makeup-fx-halo-v1 (10 décembre) : halo lumineux autour des éclats de paillettes et du reflet mouillé.
 *
 * La surimpression FX est rendue seule (couche `layer`), à demi-résolution, avec sa seule partie spéculaire au-delà du
 * seuil, cachée là où la pré-passe d'occlusion voit une surface plus proche (cheveux, nez, autre joue). Les mipmaps de
 * cette image donnent cinq flous de plus en plus larges, pondérés puis ajoutés à la scène avant l'illuminant et le tone
 * mapping. Sans fini FX, rien de ceci n'existe : sortie identique au pixel près.
 */
export const MAKEUP_FX_HALO = {
  model: 'makeup-fx-halo-v1',
  layer: 30,
  resolution: 0.5,
  /** Radiance linéaire retirée à chaque canal avant le flou : seuls les éclats débordent. */
  threshold: 0.1,
  /** Écart de profondeur vue (unités du studio, ≈ 1,1 cm) au-delà duquel un éclat est caché. */
  occlusion: 0.3,
  /** Poids des niveaux de mip 0 à 4 de l'image à demi-résolution (rayons ≈ 2 à 32 px). */
  levels: [0.3, 0.25, 0.2, 0.15, 0.1],
  strength: 3,
} as const;

export class MakeupFxHalo implements FxHaloSource {
  enabled = true;
  /** Seuil et intensité en uniformes : un réglage ne recompile rien (balayages du banc). */
  readonly threshold = uniform(MAKEUP_FX_HALO.threshold);
  readonly strength = uniform(MAKEUP_FX_HALO.strength);
  private glow: { pass: THREE.PassNode; node: ReturnType<FxHaloSource['node']>; camera: THREE.Camera } | null = null;
  /** Profondeur vue de la scène au fragment, lue par la branche halo du matériau FX. */
  sceneViewZ: THREE.Node | null = null;

  constructor(private shown: () => boolean) {}

  get active() {
    return this.enabled && this.shown();
  }

  node(scene: THREE.Scene, camera: THREE.Camera, prepass: THREE.PassNode) {
    // Lue au pixel de l'écran. `prepass.getViewZNode()` suppose un quad plein écran : dans le matériau de la peau, il
    // prend les UV du visage, donc un point sans rapport, presque toujours le fond, et rien n'est jamais caché.
    this.sceneViewZ = perspectiveDepthToViewZ(prepass.getTextureNode('depth').sample(screenUV), cameraNear, cameraFar);
    if (this.glow?.camera === camera) return this.glow.node;
    this.dispose();
    const { layer, resolution, levels } = MAKEUP_FX_HALO;
    const view = (camera as THREE.PerspectiveCamera).clone();
    const glowPass = pass(scene, view, { samples: 0 });
    glowPass.setResolutionScale(resolution);
    glowPass.contextNode = context({ fxHalo: true });
    const map = glowPass.renderTarget.texture;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    const render = glowPass.updateBefore.bind(glowPass);
    const clear = new THREE.Color();
    glowPass.updateBefore = frame => {
      // La pré-passe est lue par cette passe : rendue ici, elle hériterait du fond retiré et de l'effacement noir.
      frame.updateBeforeNode(prepass);
      view.copy(camera as THREE.PerspectiveCamera, false);
      view.layers.set(layer);
      const renderer = frame.renderer as THREE.WebGPURenderer,
        backdrop = scene.backgroundNode,
        background = scene.background,
        alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      scene.backgroundNode = null;
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      try {
        return render(frame);
      } finally {
        scene.backgroundNode = backdrop;
        scene.background = background;
        renderer.setClearColor(clear, alpha);
      }
    };
    const image = glowPass.getTextureNode();
    const halo = levels.reduce<THREE.Node<'vec3'>>(
      (sum, weight, level) => sum.add(image.sample(screenUV).level(float(level)).rgb.mul(weight)),
      vec3(0),
    );
    this.glow = {
      pass: glowPass,
      node: halo.mul(this.strength) as unknown as ReturnType<FxHaloSource['node']>,
      camera,
    };
    return this.glow.node;
  }

  dispose() {
    this.glow?.pass.dispose();
    this.glow = null;
  }
}
