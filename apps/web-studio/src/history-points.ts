import type { MakeupLook } from '../../../packages/domain/src';
import { journalActions } from './history-rewind';
import { replayChapters } from './style-replay';

/** Point de la frise : l'étude après `count` gestes (et les actions ancrées juste après eux). */
export interface HistoryPoint {
  count: number;
  label: string;
  detail: string;
  key: string;
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

/**
 * Points de l'historique visuel : le visage nu, puis la fin de chaque étape du parcours (Teint, Sculpter, Yeux…), dans
 * l'ordre des gestes. La clé résume tout ce qui précède le point (gestes, nettoyages, changements de teinte) : une
 * vignette reste valable tant que ce préfixe ne change pas, même après une annulation ou un retour.
 */
export function historyPoints(look: MakeupLook): HistoryPoint[] {
  const actions = journalActions(look);
  // Empreinte FNV-1a des identifiants du préfixe : une clé courte même pour 2 000 gestes.
  const key = (count: number) => {
    let a = 2166136261,
      b = 3735928559;
    const absorb = (text: string) => {
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        a = Math.imul(a ^ code, 16777619);
        b = Math.imul(b ^ code, 2246822519);
      }
    };
    for (const { action, strokesBefore } of actions) {
      if ('samples' in action && strokesBefore >= count) break;
      absorb(`${action.id}|`);
    }
    return `${count}:${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
  };
  return [
    { count: 0, label: 'Visage nu', detail: 'Avant le premier geste', key: key(0) },
    ...replayChapters(look).map(chapter => ({
      count: chapter.to,
      label: chapter.label,
      detail: `${plural(chapter.to - chapter.from, 'geste')} · ${chapter.to} au total`,
      key: key(chapter.to),
    })),
  ];
}
