import { isPigmentModel, type PigmentModel } from '../../../packages/paint-engine/src/optics';

const STORAGE_KEY = 'makeup-lab.pigments.v1';
export const PIGMENT_MODEL_LABELS: Record<PigmentModel, { label: string; hint: string }> = {
  'pigment-km-v1': { label: 'Mélange · Kubelka-Munk', hint: 'Les produits superposés mélangent leurs pigments. Non calibré.' },
  alpha: { label: 'Superposition · historique', hint: 'Chaque produit recouvre le précédent par transparence.' },
};
/** Rendering choice per viewer, like the lighting: never part of a look or a project. */
export function preferredPigmentModel(): PigmentModel {
  try { const saved = localStorage.getItem(STORAGE_KEY); if (isPigmentModel(saved)) return saved; } catch { /* storage unavailable */ }
  return 'pigment-km-v1';
}
export function rememberPigmentModel(model: PigmentModel) {
  try { localStorage.setItem(STORAGE_KEY, model); } catch { /* storage unavailable: choice stays for this session */ }
}
