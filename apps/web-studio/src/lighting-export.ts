import type { ZoomFrame, ZoomView } from './lighting-zoom';
import { LIGHTING_PRESETS } from './lighting';
import type { LightingPortraits } from './lighting-previews';

/** Fixed contact sheet: all live portraits, in the catalogue order, at their capture resolution. */
export async function renderLightingGrid(portraits: LightingPortraits, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  const sources = LIGHTING_PRESETS.map(preset => {
    const image = portraits[preset.id];
    if (!image) throw new Error(`Attendez les ${LIGHTING_PRESETS.length} aperçus avant d’exporter la grille.`);
    return { label: preset.label, image };
  });
  const images = await Promise.all(
    sources.map(async source => {
      const image = new Image();
      image.src = source.image;
      await image.decode();
      return image;
    }),
  );
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = 2064;
  canvas.height = 104 + Math.ceil(sources.length / 5) * 548;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossible de préparer la grille.');
  context.fillStyle = '#fdfdfb';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#292b26';
  context.font = '600 28px system-ui, sans-serif';
  context.fillText(`Makeup Lab · Votre look sous ${sources.length} éclairages`, 24, 40);
  context.fillStyle = '#686962';
  context.font = '18px system-ui, sans-serif';
  context.fillText('Même look, même angle · Vue d’ensemble des ambiances', 24, 72);
  images.forEach((image, index) => {
    const x = 24 + (index % 5) * 408,
      y = 104 + Math.floor(index / 5) * 548;
    context.drawImage(image, x, y, 384, 480);
    context.fillStyle = '#292b26';
    context.font = '600 20px system-ui, sans-serif';
    context.fillText(sources[index]!.label, x, y + 510, 384);
  });
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(value => (value ? resolve(value) : reject(new Error('La création du PNG a échoué.'))), 'image/png'),
  );
  signal.throwIfAborted();
  return blob;
}

export interface ComparisonImage {
  label: string;
  image: string;
}
export interface ComparisonExport {
  images: readonly [ComparisonImage, ComparisonImage];
  view: ZoomView;
  frame: ZoomFrame;
  placement: ZoomFrame & { x: number; y: number };
}

/** Preserve the visible viewport's aspect, with each panel bounded to 768 × 960. */
export function comparisonLayout(frame: ZoomFrame) {
  if (![frame.width, frame.height].every(value => Number.isFinite(value) && value > 0))
    throw new Error('Le cadrage des aperçus est indisponible.');
  const ratio = Math.min(768 / frame.width, 960 / frame.height);
  const width = Math.max(1, Math.round(frame.width * ratio)),
    height = Math.max(1, Math.round(frame.height * ratio));
  return {
    width: width * 2 + 72,
    height: height + 156,
    panel: { width, height },
    left: [24, width + 48] as const,
    top: 132,
  };
}

/** Read the actual CSS crop, preserving fractional grid widths and layout rounding on mobile. */
export function comparisonViewport(viewport: HTMLElement) {
  const image = viewport.querySelector('img');
  if (!image) throw new Error('Les aperçus sont indisponibles.');
  const box = viewport.getBoundingClientRect(),
    portrait = image.getBoundingClientRect();
  return {
    frame: { width: box.width - viewport.clientLeft * 2, height: box.height - viewport.clientTop * 2 },
    placement: {
      x: portrait.left - box.left - viewport.clientLeft,
      y: portrait.top - box.top - viewport.clientTop,
      width: portrait.width,
      height: portrait.height,
    },
  };
}

/** Compose only the cached portraits; no Studio render, camera change or project mutation. */
export async function renderLightingComparison(request: ComparisonExport, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  const layout = comparisonLayout(request.frame);
  const images = await Promise.all(
    request.images.map(async item => {
      const image = new Image();
      image.src = item.image;
      await image.decode();
      return image;
    }),
  );
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossible de préparer l’image de comparaison.');
  context.fillStyle = '#fdfdfb';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#292b26';
  context.font = '600 24px system-ui, sans-serif';
  context.fillText('Makeup Lab · Comparaison des éclairages', 24, 38, canvas.width - 48);
  context.fillStyle = '#686962';
  context.font = '16px system-ui, sans-serif';
  context.fillText(`Même look · Zoom synchronisé ${Math.round(request.view.scale * 100)} %`, 24, 68, canvas.width - 48);
  const placement = request.placement;
  images.forEach((image, index) => {
    const left = layout.left[index]!;
    context.fillStyle = '#292b26';
    context.font = '600 20px system-ui, sans-serif';
    context.fillText(`${index === 0 ? 'A' : 'B'} · ${request.images[index]!.label}`, left, 112, layout.panel.width);
    context.save();
    context.translate(left, layout.top);
    context.scale(layout.panel.width / request.frame.width, layout.panel.height / request.frame.height);
    context.beginPath();
    context.rect(0, 0, request.frame.width, request.frame.height);
    context.clip();
    context.fillStyle = '#e7e7e3';
    context.fillRect(0, 0, request.frame.width, request.frame.height);
    context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    context.restore();
  });
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(value => (value ? resolve(value) : reject(new Error('La création du PNG a échoué.'))), 'image/png'),
  );
  signal.throwIfAborted();
  return blob;
}

export function downloadLightingComparison(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
