import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * Records du mode Défi (lot 29) : préférence locale `makeup-lab.challenges.v1`, hors MakeupLook et hors projet. Une
 * entrée par cible (style et carnation, ou fichier de référence) : meilleur score, temps de ce meilleur score si le
 * chronomètre tournait, nombre d'essais et dernier score. Au plus `CHALLENGE_RECORD_LIMIT` cibles, les plus récentes.
 */
const KEY = 'makeup-lab.challenges.v1';
export const CHALLENGE_RECORD_LIMIT = 40;
export interface ChallengeRecord {
  label: string;
  best: number;
  /** Durée de l'essai qui détient le record, si le chronomètre était actif. */
  bestTimeMs?: number;
  last: number;
  attempts: number;
  /** Date ISO du dernier essai. */
  at: string;
}
export type ChallengeRecords = Record<string, ChallengeRecord>;

const score = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
/** Lecture tolérante : toute entrée invalide est ignorée, jamais réécrite à la lecture. */
export function normalizeChallengeRecords(value: unknown): ChallengeRecords {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const records: ChallengeRecords = {};
  for (const [target, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const { label, best, bestTimeMs, last, attempts, at } = entry as Record<string, unknown>;
    if (typeof label !== 'string' || !score(best) || !score(last) || typeof at !== 'string') continue;
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 1) continue;
    records[target] = {
      label,
      best: best as number,
      last: last as number,
      attempts,
      at,
      ...(typeof bestTimeMs === 'number' && Number.isFinite(bestTimeMs) && bestTimeMs >= 0 ? { bestTimeMs } : {}),
    };
  }
  return records;
}
export function readChallengeRecords(): ChallengeRecords {
  return readJSONPreference(KEY, normalizeChallengeRecords, () => ({}));
}

/** Nouvel essai : renvoie les records mis à jour et s'il bat le précédent (meilleur score, ou même score plus vite). */
export function addChallengeAttempt(
  records: ChallengeRecords,
  target: string,
  label: string,
  total: number,
  elapsedMs: number | null,
  at = new Date().toISOString(),
) {
  const previous = records[target];
  const faster =
    previous !== undefined &&
    total === previous.best &&
    elapsedMs !== null &&
    (previous.bestTimeMs === undefined || elapsedMs < previous.bestTimeMs);
  const record = !previous || total > previous.best || faster;
  const entry: ChallengeRecord = {
    label,
    best: record ? total : previous.best,
    last: total,
    attempts: (previous?.attempts ?? 0) + 1,
    at,
    ...(record
      ? elapsedMs !== null
        ? { bestTimeMs: elapsedMs }
        : {}
      : previous.bestTimeMs !== undefined
        ? { bestTimeMs: previous.bestTimeMs }
        : {}),
  };
  const next = Object.fromEntries(
    Object.entries({ ...records, [target]: entry })
      .sort(([, a], [, b]) => b.at.localeCompare(a.at))
      .slice(0, CHALLENGE_RECORD_LIMIT),
  );
  return { records: next, record: record && previous !== undefined, first: previous === undefined };
}
export function rememberChallengeRecords(records: ChallengeRecords) {
  writeJSONPreference(KEY, records);
}
