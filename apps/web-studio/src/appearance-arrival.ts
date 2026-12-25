import type { Object3D } from 'three/webgpu';
import type { ShadowHair } from './hair-shading';

/**
 * startup-early-brush-v1 : coiffure et sourcils arrivent pendant que l'on peint déjà. Le studio donne le rythme ; la
 * surface découpe son travail et ne montre une pièce qu'entièrement prête, entre deux traits.
 */
export interface AppearanceArrival {
  /** Rend la main au navigateur, puis attend la fin d'un trait en cours. */
  pace: () => Promise<void>;
  /** Compile un objet encore masqué, et ses passes d'ombre si c'est une coupe, sans interrompre les images. */
  compile: (root: Object3D, hair?: ShadowHair & { root: Object3D }) => Promise<void>;
  /** Une pièce vient de paraître. */
  shown: () => void;
}
