import { expect, it } from 'vitest';
import {
  MAX_STUDY_STROKES,
  STROKE_BUDGET_CRITICAL,
  STROKE_BUDGET_WARN,
  strokeBudgetStatus,
  workingCopyTitle,
} from '../apps/web-studio/src/stroke-budget';

it('signale progressivement les seuils avant la limite de 2 000 tracés', () => {
  expect(strokeBudgetStatus(0)).toBeNull();
  expect(strokeBudgetStatus(STROKE_BUDGET_WARN - 1)).toBeNull();

  const warn = strokeBudgetStatus(STROKE_BUDGET_WARN);
  expect(warn?.level).toBe('approaching');
  expect(warn?.blocking).toBe(false);
  expect(warn?.remaining).toBe(MAX_STUDY_STROKES - STROKE_BUDGET_WARN);

  const beforeCritical = strokeBudgetStatus(STROKE_BUDGET_CRITICAL - 1);
  expect(beforeCritical?.level).toBe('approaching');

  const critical = strokeBudgetStatus(STROKE_BUDGET_CRITICAL);
  expect(critical?.level).toBe('critical');
  expect(critical?.blocking).toBe(false);
  expect(critical?.remaining).toBe(100);

  const almost = strokeBudgetStatus(1999);
  expect(almost?.level).toBe('critical');
  expect(almost?.remaining).toBe(1);

  const reached = strokeBudgetStatus(2000);
  expect(reached?.level).toBe('reached');
  expect(reached?.blocking).toBe(true);
  expect(reached?.remaining).toBe(0);

  const over = strokeBudgetStatus(2050);
  expect(over?.level).toBe('reached');
  expect(over?.blocking).toBe(true);
  expect(over?.remaining).toBe(0);
});

it('génère un titre de copie de travail propre sans empiler les suffixes', () => {
  expect(workingCopyTitle('Étude soirée', 1950)).toBe('Étude soirée (copie 1950 tracés)');
  expect(workingCopyTitle('Étude soirée (copie 1900 tracés)', 2000)).toBe('Étude soirée (copie 2000 tracés)');
  expect(workingCopyTitle('   ', 1600)).toBe('Étude de maquillage (copie 1600 tracés)');
  const long = 'Très long titre personnalisé '.repeat(5);
  expect(Array.from(workingCopyTitle(long, 1990)).length).toBeLessThanOrEqual(80);
});
