export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}
export interface ZoomFrame {
  width: number;
  height: number;
}
export interface ZoomPoint {
  x: number;
  y: number;
}
export const FULL_PORTRAIT: ZoomView = { scale: 1, x: 0.5, y: 0.5 };
export const MAX_PORTRAIT_ZOOM = 4;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const zoomScale = (scale: number) => clamp(scale, 1, MAX_PORTRAIT_ZOOM);

export function fittedPortrait(frame: ZoomFrame): ZoomFrame {
  const width = Math.min(frame.width, frame.height * 0.8);
  return { width, height: width / 0.8 };
}

export function boundZoom(view: ZoomView, frame: ZoomFrame): ZoomView {
  const scale = zoomScale(view.scale),
    image = fittedPortrait(frame);
  const bound = (center: number, visible: number, length: number) => {
    const margin = Math.min(0.5, visible / (2 * length * scale));
    return clamp(center, margin, 1 - margin);
  };
  if (!image.width || !image.height) return { ...FULL_PORTRAIT, scale };
  return { scale, x: bound(view.x, frame.width, image.width), y: bound(view.y, frame.height, image.height) };
}

/** Keeps the image point under `from` under `to`: dragging, wheel and pinch share one transform. */
export function moveZoom(
  view: ZoomView,
  frame: ZoomFrame,
  from: ZoomPoint,
  to: ZoomPoint,
  requestedScale = view.scale,
): ZoomView {
  const previous = boundZoom(view, frame),
    image = fittedPortrait(frame),
    scale = zoomScale(requestedScale);
  if (!image.width || !image.height) return previous;
  return boundZoom(
    {
      scale,
      x:
        previous.x +
        (from.x - frame.width / 2) / (image.width * previous.scale) -
        (to.x - frame.width / 2) / (image.width * scale),
      y:
        previous.y +
        (from.y - frame.height / 2) / (image.height * previous.scale) -
        (to.y - frame.height / 2) / (image.height * scale),
    },
    frame,
  );
}

export function pointerGesture(points: readonly ZoomPoint[]) {
  const a = points[0],
    b = points[1];
  if (!a) return null;
  return b
    ? { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) }
    : { center: a, distance: 0 };
}
