import { Vector2, type WebGPURenderer } from 'three/webgpu';
import type { MakeupLook } from '../../../packages/domain/src';
import {
  copyLookImage,
  imagePixelRatio,
  lookSheetProducts,
  type LookImageMode,
  type LookImagePair,
} from './look-images';

interface CaptureScene {
  renderer: Pick<WebGPURenderer, 'getSize' | 'getPixelRatio' | 'setPixelRatio' | 'domElement'>;
  look: MakeupLook;
  before: boolean;
  indicators: { visible: boolean }[];
  prepareView(): void;
  restoreView(): void;
  compose(before: boolean): void;
  syncOutlines(): void;
  render(): void;
  canRender(): boolean;
}

export function captureLookScene(mode: 'thumbnail', scene: CaptureScene): HTMLCanvasElement;
export function captureLookScene(
  mode: LookImageMode,
  scene: CaptureScene,
): HTMLCanvasElement | LookImagePair | (LookImagePair & { title: string; products: string[] });
export function captureLookScene(mode: LookImageMode, scene: CaptureScene) {
  const { renderer, indicators, before } = scene;
  const size = renderer.getSize(new Vector2()),
    originalRatio = renderer.getPixelRatio();
  const ratio = imagePixelRatio(size.x, size.y, originalRatio, mode);
  const visibility = indicators.map(indicator => indicator.visible);
  let shownBefore = before;
  const capture = (next: boolean) => {
    if (shownBefore !== next) {
      shownBefore = next;
      scene.compose(next);
    }
    scene.render();
    return copyLookImage(renderer.domElement);
  };
  try {
    // La même tâche conserve la pose, le cadrage et la matière pour toute la série.
    if (ratio !== originalRatio) renderer.setPixelRatio(ratio);
    for (const indicator of indicators) indicator.visible = false;
    scene.prepareView();
    if (mode === 'photo') return capture(before);
    if (mode === 'thumbnail' || mode === 'video' || mode === 'variant') return capture(false);
    const pair = { before: capture(true), after: capture(false) };
    return mode === 'sheet' ? { ...pair, title: scene.look.title, products: lookSheetProducts(scene.look) } : pair;
  } finally {
    if (ratio !== originalRatio) renderer.setPixelRatio(originalRatio);
    scene.restoreView();
    if (shownBefore !== before) scene.compose(before);
    scene.syncOutlines();
    indicators.forEach((indicator, i) => {
      indicator.visible = visibility[i]!;
    });
    if (scene.canRender()) scene.render();
  }
}
