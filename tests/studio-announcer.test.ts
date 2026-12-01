import { describe, expect, it } from 'vitest';
import { studioAnnouncement } from '../apps/web-studio/src/StudioAnnouncer';

const base = {
  ready: false,
  interactive: false,
  preparingShaders: false,
  error: null as string | null,
  startupDone: false,
  brushReady: false,
};
describe('studio-announcer-v1 : annonces des états du studio', () => {
  it('annonce le visage, puis le pinceau prêt, puis les préparations ultérieures du rendu', () => {
    const steps = [
      base,
      { ...base, ready: true },
      { ...base, ready: true, preparingShaders: true },
      // Fin du démarrage pendant l'ouverture d'une étude : rien tant que le pinceau n'est pas prêt.
      { ...base, ready: true, startupDone: true },
      { ...base, ready: true, interactive: true, startupDone: true, brushReady: true },
      { ...base, ready: true, preparingShaders: true, startupDone: true, brushReady: true },
      { ...base, ready: true, interactive: true, startupDone: true, brushReady: true },
    ];
    const said = steps.slice(1).map((next, i) => studioAnnouncement(steps[i]!, next).polite ?? '');
    expect(said).toEqual([
      'Visage affiché. Le pinceau se prépare ; vous pouvez déjà choisir une étape et une teinte.',
      '',
      '',
      'Pinceau prêt : vous pouvez peindre.',
      'Préparation du rendu…',
      'Rendu prêt.',
    ]);
  });
  it('une erreur GPU passe par la région assertive, une seule fois', () => {
    const failed = { ...base, ready: true, error: 'Connexion au GPU perdue.' };
    expect(studioAnnouncement({ ...base, ready: true }, failed)).toEqual({
      assertive: 'Le rendu est interrompu. Connexion au GPU perdue.',
    });
    expect(studioAnnouncement(failed, { ...failed, preparingShaders: true })).toEqual({});
  });
});
