import { facePortrait, selectedFacePortrait } from '../../../packages/domain/src/face-portraits';
import { neutralFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { rememberMetaHumanFace, type MetaHumanFaceId } from './metahuman-faces';
import { portraitAppearancePatch, rememberPortraitAppearance } from './portrait-appearance';
import type { StudioOptions, StudioSnapshot } from './studio-types';

/** Géométries et textures natives distinctes ; aucun changement des gains de morphologie. */
export const PORTRAIT_BASES_V1 = {
  model: 'portrait-bases-v1',
  faces: {
    elise: 'makeup-neutral',
    clara: 'vivian',
    maelle: 'aera',
    ines: 'asha',
  },
} as const satisfies { model: string; faces: Record<string, MetaHumanFaceId> };
export const PORTRAIT_BASES = {
  model: 'portrait-bases-v2',
  faces: {
    ...PORTRAIT_BASES_V1.faces,
    'sydney-2026': 'vivian',
  },
} as const satisfies { model: string; faces: Record<string, MetaHumanFaceId> };
export function portraitBase(id: string): MetaHumanFaceId | null {
  return Object.hasOwn(PORTRAIT_BASES.faces, id) ? PORTRAIT_BASES.faces[id as keyof typeof PORTRAIT_BASES.faces] : null;
}
type PortraitContext = Pick<StudioSnapshot, 'avatar' | 'metahumanFace'>;
/** Une forme identique sur un autre personnage est une variante personnalisée. */
export function selectedStudioPortrait(profile: FaceProfile, context: PortraitContext) {
  const id = selectedFacePortrait(profile),
    base = portraitBase(id);
  return base && (context.avatar !== 'metahuman' || context.metahumanFace !== base) ? 'custom' : id;
}
interface PortraitStudio {
  diagnostics(): PortraitContext & Pick<StudioSnapshot, 'interactive'>;
  refusal(): string;
  commitFaceEdit(): void;
  switchAvatar(id: 'metahuman', face: MetaHumanFaceId): Promise<string | null>;
  setFaceProfile(profile: FaceProfile): void;
}
/** Le chargement doit réussir avant de remplacer la forme ou les préférences. */
export async function applyPortrait(
  studio: PortraitStudio,
  id: string,
  options: () => Pick<StudioOptions, 'hairShading'>,
) {
  const profile = id === 'neutral' ? neutralFaceProfile() : facePortrait(id),
    base = portraitBase(id);
  const current = studio.diagnostics();
  if (!current.interactive) throw new Error(studio.refusal());
  studio.commitFaceEdit();
  if (base && (current.avatar !== 'metahuman' || current.metahumanFace !== base)) {
    const error = await studio.switchAvatar('metahuman', base);
    if (error) throw new Error(error);
    const loaded = studio.diagnostics();
    if (!loaded.interactive || loaded.avatar !== 'metahuman' || loaded.metahumanFace !== base)
      throw new Error('Le chargement du personnage a été interrompu.');
  }
  studio.setFaceProfile(profile);
  const appearance = portraitAppearancePatch(id, options());
  const patch: Partial<StudioOptions> = { ...appearance, ...(base ? { metahumanFace: base } : {}) };
  return { base, appearance, patch };
}
/** Uniquement après une sélection réussie, jamais lors d’un import ou d’un réglage fin. */
export function rememberPortraitSelection(selection: Awaited<ReturnType<typeof applyPortrait>>) {
  if (selection.base) rememberMetaHumanFace(selection.base);
  if (selection.appearance) rememberPortraitAppearance(selection.appearance);
}
