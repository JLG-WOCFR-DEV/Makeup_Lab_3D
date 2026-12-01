import { describe, expect, it } from 'vitest';
import { startupProgress, startupSteps } from '../apps/web-studio/src/StartupProgress';

const phase = (patch: Partial<Parameters<typeof startupSteps>[0]>) => ({
  ready: false,
  completingStartup: false,
  preparingShaders: false,
  retainingFrame: false,
  interactive: false,
  ...patch,
});
const stages = (steps: ReturnType<typeof startupSteps>) => steps.map(step => step.stage).join(' ');

describe('startup-progress-v1 : étapes réelles du démarrage', () => {
  it('suit visage, coiffure et sourcils, puis rendu et pinceau, avec une progression croissante', () => {
    const sequence = [
      phase({}),
      phase({ ready: true, completingStartup: true, retainingFrame: true }),
      phase({ ready: true, preparingShaders: true, retainingFrame: true }),
      phase({ ready: true, interactive: true }),
    ].map(p => startupSteps(p, 'carré court', 'naturels'));
    expect(sequence.map(stages)).toEqual([
      'active waiting waiting',
      'done active waiting',
      'done done active',
      'done done done',
    ]);
    const values = sequence.map(startupProgress);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.at(-1)).toBe(1);
    expect(sequence[1]![1]).toMatchObject({
      label: 'Coiffure et sourcils',
      detail: 'coiffure carré court · sourcils naturels',
    });
  });
  it('nomme ce qui se prépare réellement', () => {
    expect(startupSteps(phase({ ready: true, completingStartup: true }), null, 'naturels')[1]!.label).toBe('Sourcils');
    expect(startupSteps(phase({ ready: true, completingStartup: true }), 'pixie', null)[1]!.label).toBe('Coiffure');
    expect(startupSteps(phase({ ready: true, completingStartup: true }), null, null)[1]).toMatchObject({
      label: 'Traits du visage',
      detail: 'préchauffage des formes',
    });
  });
});
