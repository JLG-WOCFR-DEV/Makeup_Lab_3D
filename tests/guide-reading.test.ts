import { describe, expect, it } from 'vitest';
import { bareStudio } from './bare-studio';

describe('skinAt, lecture des points de guide', () => {
  const studio = () =>
    bareStudio({
      snapshot: { ready: true, error: null },
      hit: () => ({}),
      surface: { paintUV: () => ({ u: 0.3, v: 0.6 }) },
    });
  it('lit la peau pendant l’enregistrement du brouillon, une opération ou un tracé', () => {
    const lab = studio(),
      { gate } = lab.intake;
    gate.draft = true;
    gate.operations = 1;
    expect(lab.canMutate()).toBe(false);
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
    gate.draft = false;
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
    gate.operations = 0;
    gate.guide = true;
    expect(lab.skinAt(10, 10)).toEqual({ u: 0.3, v: 0.6 });
  });
  it('ne lit rien sans visage affiché, ni après une erreur', () => {
    const lab = studio();
    lab.snapshot.ready = false;
    expect(lab.skinAt(10, 10)).toBeNull();
    lab.snapshot = { ready: true, error: 'perdu' };
    expect(lab.skinAt(10, 10)).toBeNull();
  });
});
