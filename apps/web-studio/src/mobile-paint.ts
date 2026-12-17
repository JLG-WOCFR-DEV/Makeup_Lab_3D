import { readJSONPreference, writeJSONPreference } from './preference-store';

const KEY = 'makeup-lab.mobile-paint.v1';
export type MobilePaintOptions = { left: boolean; loupe: boolean; brushes: boolean };

export function mobilePaintOptions(value: unknown): MobilePaintOptions {
  const input = value as Partial<MobilePaintOptions> | null;
  return { left: input?.left === true, loupe: input?.loupe === true, brushes: input?.brushes === true };
}
export const readMobilePaint = () => readJSONPreference(KEY, mobilePaintOptions, () => mobilePaintOptions(null));
export const saveMobilePaint = (options: MobilePaintOptions) => writeJSONPreference(KEY, options);

/** Le centre optique reste sous le doigt, même quand la fenêtre de la loupe bute contre le bord. */
export function loupePosition(x: number, y: number, width: number, height: number, left: boolean) {
  const side = left ? 1 : -1;
  const clamp = (v: number, limit: number) => Math.max(6, Math.min(v, limit - 110));
  return {
    x: clamp(x - 52 + side * (y < 146 ? 100 : 28), width),
    y: clamp(y < 146 ? y + 34 : y - 140, height),
  };
}

/** Copie locale du canevas présenté dans la même trame WebGPU. Aucune lecture des pixels par le CPU. */
export function drawLoupe(target: HTMLCanvasElement, source: HTMLCanvasElement, x: number, y: number, left: boolean) {
  const rect = source.getBoundingClientRect();
  const ctx = target.getContext('2d');
  if (!ctx || !rect.width || !rect.height) return;
  const sx = source.width / rect.width,
    sy = source.height / rect.height;
  const pos = loupePosition(x, y, innerWidth, innerHeight, left);
  target.style.transform = `translate3d(${pos.x}px,${pos.y}px,0)`;
  ctx.clearRect(0, 0, 208, 208);
  ctx.drawImage(source, (x - rect.left - 26) * sx, (y - rect.top - 26) * sy, 52 * sx, 52 * sy, 0, 0, 208, 208);
  ctx.beginPath();
  ctx.arc(104, 104, 7, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#191920';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  target.hidden = false;
}
