import { describe, expect, it } from 'vitest';
import {
  clearSettings,
  RESET_KEYS,
  resetToDefaults,
  shelvedTitle,
  worthKeeping,
  type ResetPorts,
} from '../apps/web-studio/src/reset-defaults';
import { LEGACY_STORAGE_KEY } from '../apps/web-studio/src/project-storage';
import { STORAGE_KEYS, USER_CREATIONS } from '../apps/web-studio/src/storage-keys';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import type { MakeupProject } from '../packages/project-io/src/archive';

const study = (id: string, strokes = 1, faceProfile?: MakeupProject['faceProfile']) =>
  ({
    look: { id, title: `Look ${id}`, schemaVersion: '0.24', strokes: Array.from({ length: strokes }, () => ({})) },
    faceProfile,
  }) as unknown as MakeupProject;
const memory = (entries: Record<string, string>) => {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => void map.delete(key),
  };
};
/** Studio simulé : `journal` garde l'ordre exact des opérations. */
const setup = (current: MakeupProject, saved: MakeupProject | null, entries: Record<string, string> = {}) => {
  const journal: string[] = [],
    storage = memory({ 'makeup-lab.lighting.v1': 'soir', 'makeup-lab.my-brushes.v1': '[1]', ...entries });
  const ports: ResetPorts<string> = {
    capture: async () => ({ project: current, thumbnail: 'image' }),
    saved: async () => saved && { project: saved, bytes: new Uint8Array([1]) },
    shelve: async title => {
      expect(storage.map.has('makeup-lab.lighting.v1')).toBe(true);
      journal.push(title);
    },
    removeSaved: async () => void journal.push('retrait'),
    storage,
  };
  return { journal, storage, ports };
};

describe('reset-defaults-v1', () => {
  it('garde les créations, efface tous les autres réglages et leurs anciennes clés', () => {
    expect([...USER_CREATIONS].sort()).toEqual([
      'makeup-lab.beauty-profile.v1',
      'makeup-lab.challenges.v1',
      'makeup-lab.my-brushes.v1',
      'makeup-lab.shades.v1',
    ]);
    const storage = memory(Object.fromEntries([...Object.keys(STORAGE_KEYS), 'autre-site'].map(key => [key, 'x'])));
    clearSettings(storage);
    const databases = Object.entries(STORAGE_KEYS).filter(([, { kind }]) => kind === 'database');
    expect([...storage.map.keys()].sort()).toEqual(
      [...USER_CREATIONS, LEGACY_STORAGE_KEY, 'autre-site', ...databases.map(([key]) => key)].sort(),
    );
    expect(RESET_KEYS).toContain('makeup-lab.hair-shading.v1');
    expect(RESET_KEYS).toContain('makeup-lab.jewelry.v1');
  });
  it('range l’étude en cours avant le moindre effacement', async () => {
    const { journal, storage, ports } = setup(study('a'), null);
    expect(await resetToDefaults(ports)).toBe(1);
    expect(journal).toEqual([shelvedTitle('Look a')]);
    expect([...storage.map.keys()]).toEqual(['makeup-lab.my-brushes.v1']);
  });
  it('range aussi l’étude enregistrée, qui se rouvrirait au démarrage, mais jamais deux fois la même', async () => {
    const two = setup(study('a', 2), study('b'));
    expect(await resetToDefaults(two.ports)).toBe(2);
    expect(two.journal).toEqual([shelvedTitle('Look b', true), shelvedTitle('Look a'), 'retrait']);
    const same = setup(study('a'), study('a', 1, neutralFaceProfile()));
    expect(await resetToDefaults(same.ports)).toBe(1);
    expect(same.journal).toEqual([shelvedTitle('Look a'), 'retrait']);
  });
  it('n’encombre pas Mes looks d’une étude vide, mais garde un visage modifié', async () => {
    const empty = setup(study('a', 0), study('b', 0));
    expect(await resetToDefaults(empty.ports)).toBe(0);
    expect(empty.journal).toEqual(['retrait']);
    expect(worthKeeping(study('a', 0, withFaceParameter(neutralFaceProfile(), 'jawWidth', 0.4)))).toBe(true);
  });
  it.each(['capture', 'shelve', 'removeSaved'] as const)('ne touche à aucun réglage si %s échoue', async step => {
    const { storage, ports } = setup(study('a'), study('b')),
      before = [...storage.map.keys()];
    ports[step] = async () => {
      throw new Error('plein');
    };
    await expect(resetToDefaults(ports)).rejects.toThrow('plein');
    expect([...storage.map.keys()]).toEqual(before);
  });
  it('ne retire l’ancien look JSON que si c’est lui qui vient d’être rangé', async () => {
    const other = setup(study('a'), null, { [LEGACY_STORAGE_KEY]: '{"id":"z"}' });
    await resetToDefaults(other.ports);
    expect(other.storage.map.has(LEGACY_STORAGE_KEY)).toBe(true);
    const own = setup(study('a'), null, { [LEGACY_STORAGE_KEY]: '{"id":"a"}' });
    await resetToDefaults(own.ports);
    expect(own.storage.map.has(LEGACY_STORAGE_KEY)).toBe(false);
  });
});
