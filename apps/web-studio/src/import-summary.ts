import { MAX_PROJECT_BYTES, openProject, type OpenedProject } from '../../../packages/project-io/src/archive';

export interface ImportSummary {
  fileName: string;
  fileBytes: number;
  format: 'Projet .makeup' | 'Gestes JSON';
  title: string;
  schemaVersion: string;
  strokeCount: number;
  productCount: number;
  layerCount: number;
  hasCheckpoint: boolean;
  hasFaceProfile: boolean;
  warnings: string[];
}

export type ImportInspection =
  | {
      ok: false;
      fileName: string;
      fileBytes: number;
      error: string;
    }
  | {
      ok: true;
      canImport: false;
      incompatibility: string;
      project: OpenedProject;
      summary: ImportSummary;
    }
  | {
      ok: true;
      canImport: true;
      project: OpenedProject;
      summary: ImportSummary;
    };

export interface InspectImportOptions {
  fileName: string;
  bytes: Uint8Array;
  current?: { title: string; strokes: number; hasUnsavedDraft: boolean };
  checkCompatibility?: (project: OpenedProject) => Promise<string | null>;
}

function compareSchemaVersion(a: string, b: string) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * C08 · Valide et résume un projet `.makeup` ou `.look.json` en lecture seule avant toute mutation du studio.
 */
export async function inspectImportedProject({
  fileName,
  bytes,
  current,
  checkCompatibility,
}: InspectImportOptions): Promise<ImportInspection> {
  if (bytes.length > MAX_PROJECT_BYTES) {
    return {
      ok: false,
      fileName,
      fileBytes: bytes.length,
      error: `Le fichier dépasse ${MAX_PROJECT_BYTES / 1024 / 1024} Mio.`,
    };
  }
  let project: OpenedProject;
  try {
    project = await openProject(bytes);
  } catch (error) {
    return {
      ok: false,
      fileName,
      fileBytes: bytes.length,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const incompatibility = checkCompatibility ? await checkCompatibility(project) : null;
  const warnings: string[] = [];
  if (!project.checkpoint) {
    warnings.push('Fichier de gestes JSON : les gestes seront rejoués (sans la forme du visage ni les champs exacts).');
  }
  if (
    compareSchemaVersion(project.look.schemaVersion, '0.21.0') < 0 ||
    project.look.products.some(product => !('application' in product && product.application))
  ) {
    warnings.push(
      `Format historique (v${project.look.schemaVersion}) : certaines fonctions récentes restent inactives.`,
    );
  }
  if (current && (current.strokes > 0 || current.hasUnsavedDraft)) {
    warnings.push(
      `L’étude affichée (« ${current.title} ») sera remplacée. Enregistrez-la ou exportez-la d’abord si besoin.`,
    );
  }

  const summary: ImportSummary = {
    fileName,
    fileBytes: bytes.length,
    format: project.checkpoint ? 'Projet .makeup' : 'Gestes JSON',
    title: project.look.title,
    schemaVersion: project.look.schemaVersion,
    strokeCount: project.look.strokes.length,
    productCount: project.look.products.length,
    layerCount: project.look.layers.length,
    hasCheckpoint: !!project.checkpoint,
    hasFaceProfile: !!project.faceProfile,
    warnings,
  };

  if (incompatibility) {
    return { ok: true, canImport: false, incompatibility, project, summary };
  }
  return { ok: true, canImport: true, project, summary };
}
