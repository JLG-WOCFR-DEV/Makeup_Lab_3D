import { lightingPreset, type LightingPreset, type LightingSettings } from './lighting';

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
