/**
 * A08 · Rapport de diagnostic local expurgé (`makeup-diagnostic-v1`).
 * Construction stricte par liste blanche : aucun portrait, aucun repère facial, aucun chemin privé,
 * aucun contenu du look ni aucune chaîne de navigateur brute.
 */

export const DIAGNOSTIC_FORMAT = 'makeup-diagnostic-v1' as const;

export interface DiagnosticReportInput {
  snapshot: {
    backend: string;
    paintingBackend: string;
    adapter: string;
    compute: { status: string; detail: string };
    resolution: string;
    dpr: number;
    triangles: number;
    textureBytes: number;
    avatarBytes: number;
    fps: number;
    p95FrameMs: number;
    p99FrameMs?: number;
    maxFrameMs?: number;
    lastPaintMs: number;
    lastComposeMs: number;
    renderIdle?: boolean;
    ready: boolean;
    strokes: number;
    error: string | null;
    browError?: string | null;
    paintMapping?: string;
  };
  rawDiagnostics?: {
    three?: string;
    interactive?: boolean;
    gpuCells?: number | null;
    cpuPaintFields?: number;
    replay?: {
      cacheEntries: number;
      cacheBytes: number;
      cacheBudget: number;
      cacheEvictions: number;
      captureErrors: number;
      scheduler: string;
    } | null;
  } | null;
  step: string;
  mobile: boolean;
  graphics: string;
  pigmentModel: string;
  lookSchemaVersion: string | null;
  draft: { state: string; savedAt: number | null; unsaved: boolean; error?: string };
}

export interface DiagnosticReport {
  format: typeof DIAGNOSTIC_FORMAT;
  exportedAt: string;
  versions: {
    three: string | null;
    lookSchemaVersion: string | null;
    paintMapping: string | null;
    graphics: string;
    pigmentModel: string;
  };
  capabilities: {
    backend: string;
    paintingBackend: string;
    adapter: string | null;
    compute: { status: string; detail: string | null };
    resolution: string;
    dpr: number;
    triangles: number;
    gpuCells: number | null;
    cpuPaintFields: number | null;
    textureBytes: number;
    avatarBytes: number;
  };
  session: {
    step: string;
    layout: 'immersive';
    mobile: boolean;
    ready: boolean;
    interactive: boolean;
    strokesCount: number;
    draftState: string;
    draftSavedAt: string | null;
    hasUnsavedDraft: boolean;
  };
  performance: {
    fps: number;
    p95FrameMs: number;
    p99FrameMs: number | null;
    maxFrameMs: number | null;
    lastPaintMs: number;
    lastComposeMs: number;
    renderIdle: boolean;
    replay: {
      cacheEntries: number;
      cacheBytes: number;
      cacheBudget: number;
      cacheEvictions: number;
      captureErrors: number;
      scheduler: string;
    } | null;
  };
  errors: {
    studioError: string | null;
    browError: string | null;
    draftError: string | null;
  };
}

/** Masque URL, chemins locaux (POSIX / Windows), réduit les doubles points finaux et borne la longueur. */
export function sanitizeDiagnosticText(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/https?:\/\/[^\s'",)]+/gi, '[url-masquee]')
    .replace(/file:\/\/[^\s'",)]+/gi, '[url-masquee]')
    .replace(/\/(?:Users|Volumes|home|private|var|tmp|opt|etc)\/[^\s'",)]+/g, '[chemin-masque]')
    .replace(/[A-Za-z]:\\[^\s'",)]+/g, '[chemin-masque]')
    .replace(/\.{2,}/g, '.');
  return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
}

export function buildDiagnosticReport(input: DiagnosticReportInput): DiagnosticReport {
  const { snapshot, rawDiagnostics, step, mobile, graphics, pigmentModel, lookSchemaVersion, draft } = input;
  const replay = rawDiagnostics?.replay
    ? {
        cacheEntries: rawDiagnostics.replay.cacheEntries,
        cacheBytes: rawDiagnostics.replay.cacheBytes,
        cacheBudget: rawDiagnostics.replay.cacheBudget,
        cacheEvictions: rawDiagnostics.replay.cacheEvictions,
        captureErrors: rawDiagnostics.replay.captureErrors,
        scheduler: rawDiagnostics.replay.scheduler,
      }
    : null;
  return {
    format: DIAGNOSTIC_FORMAT,
    exportedAt: new Date().toISOString(),
    versions: {
      three: rawDiagnostics?.three ? String(rawDiagnostics.three) : null,
      lookSchemaVersion,
      paintMapping: snapshot.paintMapping ?? null,
      graphics,
      pigmentModel,
    },
    capabilities: {
      backend: snapshot.backend,
      paintingBackend: snapshot.paintingBackend,
      adapter: sanitizeDiagnosticText(snapshot.adapter),
      compute: {
        status: snapshot.compute.status,
        detail: sanitizeDiagnosticText(snapshot.compute.detail),
      },
      resolution: snapshot.resolution,
      dpr: snapshot.dpr,
      triangles: snapshot.triangles,
      gpuCells: rawDiagnostics?.gpuCells ?? null,
      cpuPaintFields: rawDiagnostics?.cpuPaintFields ?? null,
      textureBytes: snapshot.textureBytes,
      avatarBytes: snapshot.avatarBytes,
    },
    session: {
      step,
      layout: 'immersive',
      mobile,
      ready: snapshot.ready,
      interactive: rawDiagnostics?.interactive ?? false,
      strokesCount: snapshot.strokes,
      draftState: draft.state,
      draftSavedAt: draft.savedAt !== null ? new Date(draft.savedAt).toISOString() : null,
      hasUnsavedDraft: draft.unsaved,
    },
    performance: {
      fps: snapshot.fps,
      p95FrameMs: snapshot.p95FrameMs,
      p99FrameMs: snapshot.p99FrameMs ?? null,
      maxFrameMs: snapshot.maxFrameMs ?? null,
      lastPaintMs: snapshot.lastPaintMs,
      lastComposeMs: snapshot.lastComposeMs,
      renderIdle: !!snapshot.renderIdle,
      replay,
    },
    errors: {
      studioError: sanitizeDiagnosticText(snapshot.error),
      browError: sanitizeDiagnosticText(snapshot.browError),
      draftError: sanitizeDiagnosticText(draft.error),
    },
  };
}
