import type { MakeupLook } from '../../../packages/domain/src';
import { paintedLayerIds } from './layer-edits';
import { productSwatch } from './kit';

/** Format Reel / Story 9:16 (lot 32) : plan chronologique pur, 100 % local et testable sans GPU. */
export type ReelResolutionId = '720p' | '1080p';

export interface ReelPreset {
  readonly id: ReelResolutionId;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly bitrate: number;
  readonly label: string;
}

export const REEL_PRESETS: Readonly<Record<ReelResolutionId, ReelPreset>> = {
  '720p': { id: '720p', width: 720, height: 1280, fps: 24, bitrate: 3_500_000, label: '720 × 1280 · Story HD' },
  '1080p': { id: '1080p', width: 1080, height: 1920, fps: 24, bitrate: 6_000_000, label: '1080 × 1920 · Reel Full HD' },
};

export const REEL_TIMELINE = {
  bareSeconds: 0.8,
  timelapseSeconds: 3.0,
  revealSeconds: 2.0,
  totalSeconds: 5.8,
  flashDecaySeconds: 0.36,
  revealKeyframes: 16,
  maxTimelapseSteps: 12,
} as const;

export type ReelSegment = 'bare' | 'timelapse' | 'reveal';

export interface ReelFrameSpec {
  readonly frame: number;
  readonly time: number;
  readonly segment: ReelSegment;
  /** Index dans `captureCounts` (0 = visage nu, dernier = look complet). */
  readonly stepIndex: number;
  /** Index dans `revealAngles` pendant le segment `reveal` (-1 hors reveal). */
  readonly revealIndex: number;
  readonly headYaw: number;
  readonly headPitch: number;
  readonly flashAlpha: number;
  readonly bannerAlpha: number;
}

export interface ReelPlan {
  readonly preset: ReelPreset;
  readonly totalFrames: number;
  readonly totalSeconds: number;
  readonly captureCounts: readonly number[];
  readonly revealPoses: readonly { yaw: number; pitch: number }[];
  readonly frames: readonly ReelFrameSpec[];
}

export interface ReelShade {
  readonly id: string;
  readonly label: string;
  readonly swatch: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Calcule le tour de tête fluide sur 2 s (gauche → droite → face). */
export function reelHeadPose(localTime: number) {
  const u = clamp01(localTime / REEL_TIMELINE.revealSeconds);
  const env = smooth(u / 0.15) * (1 - smooth((u - 0.82) / 0.18));
  const yaw = Math.sin(u * Math.PI * 2) * 0.34 * env;
  const pitch = -0.04 * Math.sin(u * Math.PI) * env;
  return { yaw, pitch };
}

/** Construit la chronologie complète du montage Reel 9:16 (0,8 s nu → 3 s timelapse → 2 s flash + tour de tête). */
export function planReelTimeline(strokeCount: number, resolution: ReelResolutionId = '720p'): ReelPlan {
  const preset = REEL_PRESETS[resolution];
  const { bareSeconds, timelapseSeconds, revealSeconds, totalSeconds, flashDecaySeconds } = REEL_TIMELINE;
  const totalFrames = Math.round(totalSeconds * preset.fps);
  const steps = strokeCount <= 0 ? 1 : Math.max(1, Math.min(REEL_TIMELINE.maxTimelapseSteps, strokeCount));
  const captureCounts: number[] = [];
  for (let i = 0; i <= steps; i++) captureCounts.push(Math.round((strokeCount * i) / steps));

  const revealPoses: { yaw: number; pitch: number }[] = [];
  for (let i = 0; i < REEL_TIMELINE.revealKeyframes; i++) {
    const t = (i / (REEL_TIMELINE.revealKeyframes - 1)) * revealSeconds;
    revealPoses.push(reelHeadPose(t));
  }

  const frames: ReelFrameSpec[] = [];
  const bareFrames = Math.round(bareSeconds * preset.fps);
  const revealStartFrame = Math.round((bareSeconds + timelapseSeconds) * preset.fps);
  const timelapseFrames = Math.max(1, revealStartFrame - bareFrames);
  const revealFramesCount = Math.max(1, totalFrames - revealStartFrame);
  for (let frame = 0; frame < totalFrames; frame++) {
    const time = frame / preset.fps;
    if (frame < bareFrames) {
      frames.push({
        frame,
        time,
        segment: 'bare',
        stepIndex: 0,
        revealIndex: -1,
        headYaw: 0,
        headPitch: 0,
        flashAlpha: 0,
        bannerAlpha: 0,
      });
    } else if (frame < revealStartFrame) {
      const progress = clamp01((frame - bareFrames) / Math.max(1, timelapseFrames - 1));
      const stepIndex = Math.min(steps, Math.max(0, Math.round(progress * steps)));
      frames.push({
        frame,
        time,
        segment: 'timelapse',
        stepIndex,
        revealIndex: -1,
        headYaw: 0,
        headPitch: 0,
        flashAlpha: 0,
        bannerAlpha: 0,
      });
    } else {
      const localFrame = frame - revealStartFrame;
      const local = localFrame / preset.fps;
      const revealIndex = Math.min(
        revealPoses.length - 1,
        Math.max(0, Math.round((localFrame / Math.max(1, revealFramesCount - 1)) * (revealPoses.length - 1))),
      );
      const pose = revealPoses[revealIndex]!;
      const flashAlpha = local < flashDecaySeconds ? 0.85 * Math.pow(1 - local / flashDecaySeconds, 2) : 0;
      const bannerAlpha = smooth((local - 0.18) / 0.32);
      frames.push({
        frame,
        time,
        segment: 'reveal',
        stepIndex: steps,
        revealIndex,
        headYaw: pose.yaw,
        headPitch: pose.pitch,
        flashAlpha,
        bannerAlpha,
      });
    }
  }
  return { preset, totalFrames, totalSeconds, captureCounts, revealPoses, frames };
}

/** Liste propre des teintes visibles utilisées dans le look (pour le bandeau éditorial du Reel). */
export function reelShadeItems(look: MakeupLook): ReelShade[] {
  const painted = paintedLayerIds(look);
  const visibleProducts = new Set(
    look.layers
      .filter(layer => layer.visible && layer.opacity > 0 && painted.has(layer.id))
      .map(layer => layer.productId),
  );
  const seen = new Set<string>();
  const shades: ReelShade[] = [];
  for (const product of look.products) {
    if (!visibleProducts.has(product.id) || seen.has(product.label)) continue;
    seen.add(product.label);
    shades.push({
      id: product.id,
      label: product.label,
      swatch: productSwatch(product) ?? '#f5efe8',
    });
  }
  return shades;
}

/** Compose une image 9:16 (recadrage cover, transition flash et bandeau de teintes utilisées). */
export function drawReelFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource & { width: number; height: number },
  width: number,
  height: number,
  overlay: { title: string; shades: readonly ReelShade[]; flashAlpha: number; bannerAlpha: number },
) {
  const srcRatio = source.width / Math.max(1, source.height),
    dstRatio = width / height;
  let sx = 0,
    sy = 0,
    sw = source.width,
    sh = source.height;
  if (srcRatio > dstRatio) {
    sw = source.height * dstRatio;
    sx = (source.width - sw) / 2;
  } else {
    sh = source.width / dstRatio;
    sy = (source.height - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);

  if (overlay.flashAlpha > 0.005) {
    const a = clamp01(overlay.flashAlpha);
    ctx.save();
    ctx.fillStyle = `rgba(255,252,246,${a.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (overlay.bannerAlpha > 0.01) {
    const s = width / 720;
    const pad = Math.round(28 * s),
      shown = overlay.shades.slice(0, 6),
      extra = Math.max(0, overlay.shades.length - shown.length);
    const chipH = Math.round(34 * s),
      cols = 2,
      rows = Math.max(1, Math.ceil(shown.length / cols));
    const boxH = Math.round(74 * s + rows * (chipH + 10 * s) + (extra ? 24 * s : 0));
    const boxY = height - boxH - pad;
    ctx.save();
    ctx.globalAlpha = clamp01(overlay.bannerAlpha);
    ctx.fillStyle = 'rgba(20, 17, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect?.(pad, boxY, width - pad * 2, boxH, Math.round(18 * s));
    if (!ctx.roundRect) ctx.rect(pad, boxY, width - pad * 2, boxH);
    ctx.fill();

    ctx.fillStyle = '#faf6f0';
    ctx.font = `600 ${Math.round(24 * s)}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(
      overlay.title || 'Makeup Lab 3D',
      pad + Math.round(20 * s),
      boxY + Math.round(18 * s),
      width - pad * 4,
    );

    ctx.font = `500 ${Math.round(16 * s)}px system-ui, sans-serif`;
    const innerW = width - pad * 2 - Math.round(40 * s),
      colW = innerW / cols;
    if (!shown.length) {
      ctx.fillStyle = '#d7cfc6';
      ctx.fillText('Visage naturel · aucune teinte posée', pad + Math.round(20 * s), boxY + Math.round(56 * s), innerW);
    } else {
      shown.forEach((shade, index) => {
        const col = index % cols,
          row = Math.floor(index / cols);
        const x = pad + Math.round(20 * s + col * colW);
        const y = boxY + Math.round(58 * s + row * (chipH + 10 * s));
        const r = Math.round(10 * s);
        ctx.fillStyle = shade.swatch;
        ctx.beginPath();
        ctx.arc(x + r, y + r + Math.round(3 * s), r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = Math.max(1, s);
        ctx.stroke();
        ctx.fillStyle = '#f3eee8';
        ctx.fillText(shade.label, x + Math.round(28 * s), y + Math.round(4 * s), colW - Math.round(36 * s));
      });
      if (extra) {
        ctx.fillStyle = '#d7cfc6';
        ctx.fillText(
          `+ ${extra} autre${extra > 1 ? 's' : ''} teinte${extra > 1 ? 's' : ''}`,
          pad + Math.round(20 * s),
          boxY + Math.round(58 * s + rows * (chipH + 10 * s)),
          innerW,
        );
      }
    }
    ctx.restore();
  }
}
