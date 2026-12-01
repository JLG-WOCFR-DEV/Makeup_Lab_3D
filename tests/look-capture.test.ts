import { expect, it, vi } from 'vitest';
import { createStudyLook } from '../packages/domain/src';
import { captureLookScene } from '../apps/web-studio/src/look-capture';

it('restaure la vue de travail et le pinceau si la copie du premier portrait échoue', () => {
  let ratio = 2,
    before = false,
    guides = true,
    renders = 0;
  const indicators = [{ visible: true }, { visible: false }, { visible: true }];
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  try {
    expect(() =>
      captureLookScene('sheet', {
        look: createStudyLook([]),
        before,
        indicators,
        renderer: {
          getSize: v => v.set(320, 640),
          getPixelRatio: () => ratio,
          setPixelRatio: value => {
            ratio = value ?? ratio;
          },
          domElement: { width: 960, height: 1920 } as HTMLCanvasElement,
        },
        compose: next => {
          before = next;
        },
        prepareView: () => {
          guides = false;
        },
        restoreView: () => {
          guides = true;
        },
        syncOutlines: () => {
          expect(guides).toBe(true);
        },
        canRender: () => true,
        render: () => {
          if (renders++ === 0) {
            expect(before).toBe(true);
            expect(ratio).toBe(3);
            expect(indicators.map(i => i.visible)).toEqual([false, false, false]);
          }
        },
      }),
    ).toThrow('La création d’images PNG est indisponible.');
    expect(before).toBe(false);
    expect(ratio).toBe(2);
    expect(renders).toBe(2);
    expect(indicators.map(i => i.visible)).toEqual([true, false, true]);
  } finally {
    vi.unstubAllGlobals();
  }
});
