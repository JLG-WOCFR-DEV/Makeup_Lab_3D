import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
  applyPortrait,
  PORTRAIT_BASES,
  portraitBase,
  selectedStudioPortrait,
} from '../apps/web-studio/src/portrait-selection';
import { facePortrait } from '../packages/domain/src/face-portraits';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import type { MetaHumanFaceId } from '../apps/web-studio/src/metahuman-faces';

it('associe quatre vrais maillages et quatre textures de peau différents', () => {
  const faces = Object.values(PORTRAIT_BASES.faces),
    geometry = new Set<string>(),
    skins = new Set<string>();
  expect(new Set(faces).size).toBe(4);
  const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
  for (const face of faces) {
    const root = `apps/web-studio/public/assets/avatars/${face}/`,
      manifest = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'));
    geometry.add(hash(readFileSync(root + manifest.geometry)));
    skins.add(hash(readFileSync(root + manifest.textures.skinColor.file)));
  }
  expect(geometry.size).toBe(4);
  expect(skins.size).toBe(4);
});
it.each(Object.keys(PORTRAIT_BASES.faces))('%s : reconnaît aussi le personnage de départ', id => {
  const base = portraitBase(id)!,
    profile = facePortrait(id);
  expect(selectedStudioPortrait(profile, { avatar: 'metahuman', metahumanFace: base })).toBe(id);
  expect(selectedStudioPortrait(profile, { avatar: 'metahuman', metahumanFace: 'tuya' })).toBe('custom');
  expect(selectedStudioPortrait(profile, { avatar: 'canonical', metahumanFace: base })).toBe('custom');
  expect(
    selectedStudioPortrait(withFaceParameter(profile, 'headWidth', 0.8), { avatar: 'metahuman', metahumanFace: base }),
  ).toBe('custom');
});
const fakeStudio = () => {
  const state = {
    interactive: true,
    avatar: 'metahuman' as 'metahuman' | 'canonical',
    metahumanFace: 'makeup-neutral' as MetaHumanFaceId,
  };
  const studio = {
    diagnostics: () => state,
    refusal: () => 'Chargement en cours.',
    commitFaceEdit: vi.fn(),
    setFaceProfile: vi.fn(),
    switchAvatar: vi.fn(async (_id: 'metahuman', face: MetaHumanFaceId): Promise<string | null> => {
      state.metahumanFace = face;
      return null;
    }),
  };
  return { studio, state };
};
it('attend le chargement avant la forme et prépare les préférences seulement après le succès', async () => {
  const { studio, state } = fakeStudio();
  let finish!: (error: string | null) => void;
  studio.switchAvatar.mockImplementation(
    () =>
      new Promise(resolve => {
        state.interactive = false;
        finish = resolve;
      }),
  );
  const pending = applyPortrait(studio, 'maelle', () => ({ hairShading: 'hair-shading-v5' }));
  expect(studio.setFaceProfile).not.toHaveBeenCalled();
  state.interactive = true;
  state.metahumanFace = 'aera';
  finish(null);
  const result = await pending;
  expect(studio.setFaceProfile).toHaveBeenCalledWith(facePortrait('maelle'));
  expect(result.patch).toMatchObject({ metahumanFace: 'aera', hairStyle: 'bob', eyeColor: 'grey' });
  expect(result.patch).not.toHaveProperty('hairShading');
});
it('conserve la forme précédente lorsque la nouvelle base est indisponible', async () => {
  const { studio, state } = fakeStudio();
  studio.switchAvatar.mockResolvedValue('Avatar indisponible (503).');
  await expect(applyPortrait(studio, 'ines', () => ({}))).rejects.toThrow('503');
  expect(studio.setFaceProfile).not.toHaveBeenCalled();
  expect(state.metahumanFace).toBe('makeup-neutral');
});
it('ne relance pas le chargement quand le bon personnage est déjà présent', async () => {
  const { studio } = fakeStudio();
  await applyPortrait(studio, 'elise', () => ({}));
  expect(studio.switchAvatar).not.toHaveBeenCalled();
  expect(studio.setFaceProfile).toHaveBeenCalledWith(facePortrait('elise'));
});
it('quitte le canonique même si la préférence de personnage correspond déjà', async () => {
  const { studio, state } = fakeStudio();
  state.avatar = 'canonical';
  studio.switchAvatar.mockImplementation(async () => {
    state.avatar = 'metahuman';
    return null;
  });
  await applyPortrait(studio, 'elise', () => ({}));
  expect(studio.switchAvatar).toHaveBeenCalledWith('metahuman', 'makeup-neutral');
});
it('refuse un nouveau choix pendant un chargement et ne poursuit pas un chargement interrompu', async () => {
  const { studio, state } = fakeStudio();
  state.interactive = false;
  await expect(applyPortrait(studio, 'clara', () => ({}))).rejects.toThrow('Chargement en cours');
  expect(studio.commitFaceEdit).not.toHaveBeenCalled();
  expect(studio.switchAvatar).not.toHaveBeenCalled();
  state.interactive = true;
  studio.switchAvatar.mockImplementation(async () => null);
  await expect(applyPortrait(studio, 'clara', () => ({}))).rejects.toThrow('interrompu');
  expect(studio.setFaceProfile).not.toHaveBeenCalled();
});
it('garde la base et l’apparence lors du retour à la forme d’origine', async () => {
  const { studio } = fakeStudio();
  const result = await applyPortrait(studio, 'neutral', () => ({}));
  expect(result.patch).toEqual({});
  expect(studio.switchAvatar).not.toHaveBeenCalled();
  expect(studio.setFaceProfile).toHaveBeenCalledWith(neutralFaceProfile());
});
it('fixe Vivian pour Sydney et ne donne pas de base implicite aux autres identifiants', async () => {
  for (const id of ['scarlett-2010', 'neutral', 'custom', '__proto__']) expect(portraitBase(id)).toBeNull();
  const { studio } = fakeStudio();
  await applyPortrait(studio, 'sydney-2026', () => ({}));
  expect(studio.switchAvatar).toHaveBeenCalledWith('metahuman', 'vivian');
  studio.setFaceProfile.mockClear();
  await expect(applyPortrait(studio, '__proto__', () => ({}))).rejects.toThrow();
  expect(studio.setFaceProfile).not.toHaveBeenCalled();
});
