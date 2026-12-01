import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

interface CanvasPointerHandlers {
  down(event: PointerEvent): void;
  move(event: PointerEvent): void;
  end(event: PointerEvent): void;
  leave(): void;
  orbit(active: boolean): void;
}

/** Un seul cycle d'abonnement par canevas, y compris la fin d'une capture hors de la fenêtre. */
export function bindCanvasPointer(canvas: HTMLCanvasElement, controls: OrbitControls, handlers: CanvasPointerHandlers) {
  const scope = new AbortController();
  const options = { signal: scope.signal };
  canvas.addEventListener('pointerdown', handlers.down, options);
  canvas.addEventListener('pointermove', handlers.move, options);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(event, handlers.end, options);
  }
  canvas.addEventListener('pointerleave', handlers.leave, options);
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
  const start = () => handlers.orbit(true),
    end = () => handlers.orbit(false);
  controls.addEventListener('start', start);
  controls.addEventListener('end', end);
  return () => {
    scope.abort();
    controls.removeEventListener('start', start);
    controls.removeEventListener('end', end);
  };
}
