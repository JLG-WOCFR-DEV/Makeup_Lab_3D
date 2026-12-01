import {
  faceParameter,
  parseFaceProfile,
  withFaceParameter,
  type AnyFaceControl,
  type FaceProfile,
} from './face-profile';
import { FACE_PRESETS_V1, type ShapeCategory } from './face-presets-v1';

export { FACE_PRESETS_V1 };

/** v2 associe chaque contour aux proportions du crâne, sans changer le déformeur v3.
 * Les projets sauvegardent leurs coefficients : aucun ancien profil n'est migré. */
export const FACE_PRESET_MODEL = 'face-feature-presets-v2' as const;
const CRANIAL_PROPORTIONS: Record<
  string,
  Pick<Record<AnyFaceControl, number>, 'headWidth' | 'headHeight' | 'headDepth'>
> = {
  neutral: { headWidth: 0, headHeight: 0, headDepth: 0 },
  round: { headWidth: 0.65, headHeight: -0.65, headDepth: 0.35 },
  oval: { headWidth: -0.2, headHeight: 0.35, headDepth: 0.15 },
  square: { headWidth: 0.55, headHeight: -0.25, headDepth: 0.25 },
  long: { headWidth: -0.5, headHeight: 0.8, headDepth: 0.45 },
  heart: { headWidth: 0.4, headHeight: 0.1, headDepth: -0.25 },
};
export const FACE_PRESETS: readonly ShapeCategory[] = FACE_PRESETS_V1.map(category =>
  category.id !== 'face-outline'
    ? category
    : {
        ...category,
        choices: category.choices.map(choice => ({
          ...choice,
          values: { ...choice.values, ...CRANIAL_PROPORTIONS[choice.id]! },
        })),
      },
);

export function selectedFacePreset(profile: FaceProfile, category: ShapeCategory): string {
  return (
    category.choices.find(choice =>
      Object.entries(choice.values).every(
        ([id, value]) => Math.abs(faceParameter(profile, id as AnyFaceControl) - value) < 1e-8,
      ),
    )?.id ?? 'custom'
  );
}
export function applyFacePreset(source: FaceProfile, categoryId: string, choiceId: string): FaceProfile {
  const choice = FACE_PRESETS.find(category => category.id === categoryId)?.choices.find(
    entry => entry.id === choiceId,
  );
  if (!choice) throw new Error('Forme de visage inconnue.');
  let profile = parseFaceProfile(source);
  for (const [id, value] of Object.entries(choice.values))
    profile = withFaceParameter(profile, id as AnyFaceControl, value);
  return profile;
}
