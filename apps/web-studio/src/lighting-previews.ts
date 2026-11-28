import { LIGHTING_PRESETS, lightingPreset, type LightingPreset, type LightingSettings } from './lighting';

export interface LightingPreviewRequest {
  signal: AbortSignal;
  onPreview: (preset: LightingPreset, image: string) => void;
  presets?: readonly LightingPreset[];
  height?: 480 | 960;
  onFraming?: (framing: LightingFraming) => void;
}
export interface PortraitPoint { x: number; y: number }
export type LightingFraming = Partial<Record<'eyes' | 'lips', PortraitPoint>>;
export type CaptureLightingPreviews = (request: LightingPreviewRequest) => Promise<void>;
export type LightingPortraits = Partial<Record<LightingPreset, string>>;

/** The current light keeps its adjustments; another choice matches the guide's Apply action. */
export function previewLightingSettings(current: LightingSettings, preset: LightingPreset): LightingSettings {
  return preset === current.preset ? { ...current }
    : { ...current, preset, kelvin: lightingPreset(preset).kelvin, exposureEV: 0 };
}

/** Keep the current camera/zoom; remove empty stage sides without cropping the image vertically. */
export function portraitCrop(width: number, height: number, aspect = 4 / 5) {
  const cropWidth = Math.min(width, height * aspect);
  return { x: (width - cropWidth) / 2, width: cropWidth, height };
}

/** Projection in the saved portrait, including side cropping or narrow-stage padding. */
export function portraitPoint(point: PortraitPoint, sourceWidth: number, sourceHeight: number): PortraitPoint | undefined {
  const x = .5 + (point.x - .5) * sourceWidth / sourceHeight / .8;
  return Number.isFinite(x) && x >= 0 && x <= 1 && point.y >= 0 && point.y <= 1 ? { x, y: point.y } : undefined;
}

/** Ambiances à visiter, l'ambiance courante en premier (sorti de `Studio.captureLightingPreviews`, lot 5.4 suite). */
export function previewPresetOrder(current: LightingPreset, only?: readonly LightingPreset[]) {
  return LIGHTING_PRESETS.filter(preset => !only || only.includes(preset.id))
    .sort((a, b) => Number(b.id === current) - Number(a.id === current));
}

/** Image fixe de la scène, posée par-dessus pendant que le même moteur visite les ambiances. `render` rafraîchit la source. */
export function previewStillCover(source: HTMLCanvasElement, render: () => void): HTMLCanvasElement {
  const cover = document.createElement('canvas');
  cover.width = source.width; cover.height = source.height;
  render(); cover.getContext('2d')!.drawImage(source, 0, 0);
  Object.assign(cover.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' });
  cover.setAttribute('aria-hidden', 'true');
  return cover;
}

/** Recadre la scène rendue dans le portrait 4:5, fond neutre derrière les bandes latérales éventuelles. */
export function drawPreviewPortrait(context: CanvasRenderingContext2D, portrait: HTMLCanvasElement, source: HTMLCanvasElement) {
  const crop = portraitCrop(source.width, source.height);
  const height = portrait.height, width = height * crop.width / crop.height;
  context.fillStyle = '#e7e7e3'; context.fillRect(0, 0, portrait.width, height);
  context.drawImage(source, crop.x, 0, crop.width, crop.height, (portrait.width - width) / 2, 0, width, height);
}
