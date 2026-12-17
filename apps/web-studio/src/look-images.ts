import type { MakeupLook } from '../../../packages/domain/src';
import { paintedLayerIds } from './layer-edits';

export interface LookImagePair {
  before: HTMLCanvasElement;
  after: HTMLCanvasElement;
}
export type LookImageMode = 'photo' | 'comparison' | 'sheet' | 'thumbnail' | 'video' | 'variant';

export function imagePixelRatio(width: number, height: number, ratio: number, mode: LookImageMode) {
  const longest = Math.max(1, width, height);
  if (mode === 'thumbnail') return Math.min(ratio, 360 / longest);
  if (mode === 'video') return 720 / longest;
  // variant-compare-v1 : résolution fixe, indépendante du ratio courant (l'Auto le change entre deux captures).
  if (mode === 'variant') return 1280 / longest;
  return mode === 'comparison' ? Math.min(ratio, 1280 / longest) : 1920 / longest;
}

export function copyLookImage(source: HTMLCanvasElement) {
  const { canvas, context } = imageCanvas(source.width, source.height);
  context.drawImage(source, 0, 0);
  return canvas;
}

function imageCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('La création d’images PNG est indisponible.');
  return { canvas, context };
}

export function lookSheetProducts(look: MakeupLook): string[] {
  const painted = paintedLayerIds(look);
  const visible = new Set(
    look.layers
      .filter(layer => layer.visible && layer.opacity > 0 && painted.has(layer.id))
      .map(layer => layer.productId),
  );
  return [...new Set(look.products.filter(product => visible.has(product.id)).map(product => product.label))];
}

export function drawLookSheet(pair: LookImagePair, title: string, products: readonly string[]) {
  const width = 2048,
    margin = 64,
    gap = 24,
    imageWidth = (width - 2 * margin - gap) / 2;
  const scale = Math.min(imageWidth / pair.after.width, 1400 / pair.after.height);
  const imageHeight = Math.round(pair.after.height * scale),
    portraitWidth = Math.round(pair.after.width * scale);
  const { canvas, context } = imageCanvas(width, 1);
  const font = '32px system-ui, sans-serif';
  context.font = font;
  const lines: string[] = [];
  let line = '';
  for (const word of (products.join(' • ') || 'Aucun produit visible').split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width - 2 * margin) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const imageTop = 156,
    productTop = imageTop + imageHeight + 84;
  canvas.height = productTop + lines.length * 44 + margin;
  context.fillStyle = '#fdfdfb';
  context.fillRect(0, 0, width, canvas.height);
  context.fillStyle = '#292b26';
  context.textBaseline = 'top';
  context.font = '600 56px system-ui, sans-serif';
  context.fillText(title || 'Fiche look', margin, 42, width - 2 * margin);
  context.font = font;
  const portraits = [
    ['Avant', pair.before],
    ['Après', pair.after],
  ] as const;
  for (const [index, [label, image]] of portraits.entries()) {
    const x = margin + index * (imageWidth + gap);
    context.fillStyle = '#292b26';
    context.fillText(label, x, 112);
    context.fillStyle = '#e7e7e3';
    context.fillRect(x, imageTop, imageWidth, imageHeight);
    context.drawImage(image, x + (imageWidth - portraitWidth) / 2, imageTop, portraitWidth, imageHeight);
  }
  context.fillStyle = '#292b26';
  context.font = '600 32px system-ui, sans-serif';
  context.fillText('Produits visibles', margin, productTop - 46);
  context.font = font;
  lines.forEach((text, index) => context.fillText(text, margin, productTop + index * 44, width - 2 * margin));
  return canvas;
}

export function encodeLookPNG(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Le navigateur n’a pas pu encoder l’image PNG.'));
    }, 'image/png');
  });
}
