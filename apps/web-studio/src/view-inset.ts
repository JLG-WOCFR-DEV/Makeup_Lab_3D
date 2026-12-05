/**
 * studio-view-inset-v1 (lot 40) : recadrage du visage par décalage de vue quand un tiroir, une feuille ou un îlot couvre
 * une partie de la scène plein écran. Le canevas et ses cibles de rendu ne changent jamais de taille : seule la
 * projection de la caméra se décale (fenêtre décentrée d'une image virtuelle, `PerspectiveCamera.setViewOffset`), avec
 * un léger recul quand la zone visible devient étroite. Sans couverture, la vue est effacée : pixels identiques.
 */
export interface ViewInset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_VIEW_INSET: ViewInset = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** Constantes versionnées : recul maximal et part de la réduction de la zone visible compensée par ce recul. */
export const VIEW_INSET = { maxScale: 1.6, compensation: 0.72, minVisible: 96 } as const;

export function sameViewInset(a: ViewInset, b: ViewInset, tolerance = 0.5) {
  return (
    Math.abs(a.top - b.top) <= tolerance &&
    Math.abs(a.right - b.right) <= tolerance &&
    Math.abs(a.bottom - b.bottom) <= tolerance &&
    Math.abs(a.left - b.left) <= tolerance
  );
}

export function isEmptyViewInset(inset: ViewInset) {
  return sameViewInset(inset, NO_VIEW_INSET, 0.5);
}

/** Couverture bornée à la scène : un tiroir plus large que l'écran ne retourne jamais la vue. */
export function clampViewInset(inset: Partial<ViewInset> | null | undefined, width: number, height: number): ViewInset {
  const value = (n: number | undefined, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, n!)) : 0);
  const maxX = Math.max(0, width - VIEW_INSET.minVisible),
    maxY = Math.max(0, height - VIEW_INSET.minVisible);
  const left = value(inset?.left, maxX),
    right = value(inset?.right, maxX - left),
    top = value(inset?.top, maxY),
    bottom = value(inset?.bottom, maxY - top);
  return { top, right, bottom, left };
}

export interface ViewOffset {
  fullWidth: number;
  fullHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fenêtre de vue qui place le centre de l'image au centre de la zone visible, reculée d'un facteur `scale`.
 * Un pixel d'écran p correspond au point x + p·scale de l'image virtuelle : le centre (W/2) tombe sur le centre visible.
 */
export function viewOffsetFor(width: number, height: number, inset: ViewInset): ViewOffset | null {
  if (!(width > 0 && height > 0)) return null;
  const clamped = clampViewInset(inset, width, height);
  if (isEmptyViewInset(clamped)) return null;
  const visibleWidth = width - clamped.left - clamped.right,
    visibleHeight = height - clamped.top - clamped.bottom;
  const shrink = Math.max(width / visibleWidth, height / visibleHeight);
  const scale = Math.min(VIEW_INSET.maxScale, Math.max(1, 1 + (shrink - 1) * VIEW_INSET.compensation));
  const cx = clamped.left + visibleWidth / 2,
    cy = clamped.top + visibleHeight / 2;
  return {
    fullWidth: width,
    fullHeight: height,
    x: width / 2 - cx * scale,
    y: height / 2 - cy * scale,
    width: width * scale,
    height: height * scale,
  };
}

/** Pas d'animation vers la couverture voulue : exponentiel par image, accroché sous un demi-pixel. */
export function stepViewInset(current: ViewInset, target: ViewInset, factor: number): ViewInset {
  if (sameViewInset(current, target)) return target;
  const step = (a: number, b: number) => (Math.abs(b - a) <= 0.5 ? b : a + (b - a) * factor);
  return {
    top: step(current.top, target.top),
    right: step(current.right, target.right),
    bottom: step(current.bottom, target.bottom),
    left: step(current.left, target.left),
  };
}
