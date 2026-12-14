export const MAX_STUDY_STROKES = 2000;
export const STROKE_BUDGET_WARN = 1600;
export const STROKE_BUDGET_CRITICAL = 1900;

export type StrokeBudgetLevel = 'approaching' | 'critical' | 'reached';

export interface StrokeBudgetStatus {
  level: StrokeBudgetLevel;
  strokes: number;
  max: number;
  remaining: number;
  blocking: boolean;
  title: string;
  detail: string;
}

const FR_INT = new Intl.NumberFormat('fr-FR');

/** E02 · Statut progressif de la capacité du journal de tracés (avertissement avant la limite ferme à 2 000). */
export function strokeBudgetStatus(strokes: number, max = MAX_STUDY_STROKES): StrokeBudgetStatus | null {
  const safeStrokes = Math.max(0, Math.floor(strokes));
  if (safeStrokes < STROKE_BUDGET_WARN) return null;
  const remaining = Math.max(0, max - safeStrokes);
  if (safeStrokes >= max) {
    return {
      level: 'reached',
      strokes: safeStrokes,
      max,
      remaining: 0,
      blocking: true,
      title: `Limite de ${FR_INT.format(max)} tracés atteinte`,
      detail:
        'Votre historique est conservé intégralement, sans suppression. Exportez un .makeup ou enregistrez une copie dans Mes looks pour continuer sereinement.',
    };
  }
  if (safeStrokes >= STROKE_BUDGET_CRITICAL) {
    return {
      level: 'critical',
      strokes: safeStrokes,
      max,
      remaining,
      blocking: false,
      title: `Limite proche · ${FR_INT.format(safeStrokes)} / ${FR_INT.format(max)} tracés`,
      detail: `Plus que ${FR_INT.format(remaining)} tracé${remaining > 1 ? 's' : ''} avant blocage. Exportez votre projet ou créez une copie de travail sans perte.`,
    };
  }
  return {
    level: 'approaching',
    strokes: safeStrokes,
    max,
    remaining,
    blocking: false,
    title: `${FR_INT.format(safeStrokes)} / ${FR_INT.format(max)} tracés`,
    detail: `Il reste ${FR_INT.format(remaining)} tracé${remaining > 1 ? 's' : ''} dans cette étude. Pensez à exporter un fichier .makeup ou enregistrer une copie dans Mes looks.`,
  };
}

/** Titre propre d'une copie de travail, sans accumuler plusieurs suffixes `(copie ...)`. */
export function workingCopyTitle(currentTitle: string, strokes: number): string {
  const cleaned = currentTitle.replace(/\s*\(copie\b[^)]*\)\s*$/i, '').trim();
  const base = cleaned || 'Étude de maquillage';
  const suffix = ` (copie ${Math.max(0, Math.floor(strokes))} tracés)`;
  const maxBaseLength = Math.max(12, 80 - suffix.length);
  const chars = Array.from(base);
  const clipped =
    chars.length > maxBaseLength
      ? `${chars
          .slice(0, maxBaseLength - 1)
          .join('')
          .trimEnd()}…`
      : base;
  return `${clipped}${suffix}`;
}
