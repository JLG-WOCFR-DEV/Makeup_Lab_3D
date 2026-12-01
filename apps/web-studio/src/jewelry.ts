import { readJSONPreference, writeJSONPreference } from './preference-store';
/** Bijoux de rendu : emplacements anatomiques, indépendants du look et de ses champs. */
export const JEWELRY_MODEL_V1 = 'face-jewelry-v1';
export const JEWELRY_MODEL = 'face-jewelry-v2';
export const JEWELRY_EARRINGS = 'ear-jewelry-v1';
export const JEWELRY_SIZE = { min: 0.6, max: 1.5, step: 0.05 } as const;
/** Extension additive : les neuf emplacements et dimensions du premier lot restent inchangés. */
export const JEWELRY_EXTENSION = 'face-jewelry-extension-v1';
export const JEWELRY_SLOTS = [
  { id: 'leftLobe1', label: 'Lobe gauche 1', kind: 'lobe' },
  { id: 'leftLobe2', label: 'Lobe gauche 2', kind: 'lobe' },
  { id: 'leftLobe3', label: 'Lobe gauche 3', kind: 'lobe' },
  { id: 'rightLobe1', label: 'Lobe droit 1', kind: 'lobe' },
  { id: 'rightLobe2', label: 'Lobe droit 2', kind: 'lobe' },
  { id: 'rightLobe3', label: 'Lobe droit 3', kind: 'lobe' },
  { id: 'leftNostril', label: 'Narine gauche', kind: 'nostril' },
  { id: 'rightNostril', label: 'Narine droite', kind: 'nostril' },
  { id: 'septum', label: 'Septum', kind: 'septum' },
  { id: 'leftHelix', label: 'Hélix gauche', kind: 'helix' },
  { id: 'rightHelix', label: 'Hélix droit', kind: 'helix' },
  { id: 'leftTragus', label: 'Tragus gauche', kind: 'tragus' },
  { id: 'rightTragus', label: 'Tragus droit', kind: 'tragus' },
  { id: 'leftEyebrow', label: 'Arcade gauche', kind: 'eyebrow' },
  { id: 'rightEyebrow', label: 'Arcade droite', kind: 'eyebrow' },
  { id: 'labret', label: 'Labret central', kind: 'lip' },
  { id: 'leftLip', label: 'Labret gauche', kind: 'lip' },
  { id: 'rightLip', label: 'Labret droit', kind: 'lip' },
  { id: 'medusa', label: 'Médusa', kind: 'philtrum' },
] as const;
export type JewelrySlot = (typeof JEWELRY_SLOTS)[number]['id'];
export type JewelryStyle =
  | 'none'
  | 'stud'
  | 'hoop'
  | 'horseshoe'
  | 'disc'
  | 'curved-barbell'
  | 'curved-spikes'
  | 'large-hoop'
  | 'drop'
  | 'bar-drop'
  | 'grab3d-drop'
  | 'atelier-pear'
  | 'atelier-crossover'
  | 'atelier-links'
  | 'atelier-blossom'
  | 'atelier-fan'
  | 'atelier-twist'
  | 'atelier-pearl-chain';
export const JEWELRY_METALS = [
  { id: 'silver', label: 'Argenté', color: '#e8e9ed' },
  { id: 'gold', label: 'Or jaune', color: '#e8bc69' },
  { id: 'rose', label: 'Or rose', color: '#dfa68f' },
  { id: 'black', label: 'Titane noir', color: '#454951' },
] as const;
export type JewelryMetal = (typeof JEWELRY_METALS)[number]['id'];
export interface JewelryAppearance {
  metal: JewelryMetal;
  size: number;
}
export interface JewelrySettings {
  model: typeof JEWELRY_MODEL;
  slots: Record<JewelrySlot, JewelryStyle>;
  /** Valeurs héritées de v1, conservées pour les emplacements sans personnalisation. */
  metal: JewelryMetal;
  size: number;
  individual: Partial<Record<JewelrySlot, JewelryAppearance>>;
}
export function jewelryAppearance(settings: JewelrySettings, slot: JewelrySlot): JewelryAppearance {
  return settings.individual[slot] ?? { metal: settings.metal, size: settings.size };
}
export function jewelryStyles(id: JewelrySlot): { value: JewelryStyle; label: string }[] {
  const kind = JEWELRY_SLOTS.find(slot => slot.id === id)?.kind;
  if (!kind) return [{ value: 'none', label: 'Aucun' }];
  if (kind === 'lobe')
    return [
      { value: 'none', label: 'Aucun' },
      { value: 'stud', label: 'Puce' },
      { value: 'hoop', label: 'Petite créole' },
      { value: 'large-hoop', label: 'Grande créole' },
      { value: 'drop', label: 'Pendante · goutte' },
      { value: 'bar-drop', label: 'Pendante · barrette' },
      { value: 'grab3d-drop', label: 'Perle et pierre · Grab3D' },
      { value: 'atelier-pear', label: 'Pendante · cristal poire' },
      { value: 'atelier-crossover', label: 'Créole · croisée pavée' },
      { value: 'atelier-twist', label: 'Créole · torsadée' },
      { value: 'atelier-pearl-chain', label: 'Pendante · chaîne et perle' },
      { value: 'atelier-links', label: 'Pendante · maillons ovales' },
      { value: 'atelier-blossom', label: 'Fleur · cristaux roses' },
      { value: 'atelier-fan', label: 'Pendante · éventail' },
    ];
  if (kind === 'eyebrow')
    return [
      { value: 'none', label: 'Aucun' },
      { value: 'curved-barbell', label: 'Barre courbe · boules' },
      { value: 'curved-spikes', label: 'Barre courbe · pointes' },
    ];
  if (kind === 'helix' || kind === 'tragus' || kind === 'lip' || kind === 'philtrum')
    return [
      { value: 'none', label: 'Aucun' },
      { value: 'stud', label: 'Puce ronde' },
      { value: 'disc', label: 'Disque plat' },
      ...(kind === 'philtrum'
        ? []
        : [{ value: 'hoop' as const, label: kind === 'helix' ? 'Petite créole' : 'Anneau fin' }]),
    ];
  return [
    { value: 'none', label: 'Aucun' },
    ...(id === 'septum'
      ? [
          { value: 'hoop' as const, label: 'Anneau' },
          { value: 'horseshoe' as const, label: 'Fer à cheval' },
        ]
      : [
          { value: 'stud' as const, label: 'Puce' },
          { value: 'hoop' as const, label: id.includes('Lobe') ? 'Petite créole' : 'Anneau fin' },
        ]),
  ];
}
/** Préférence tolérante : jamais NaN ni géométrie démesurée issue du stockage local. */
export function jewelrySettings(source?: unknown): JewelrySettings {
  const input =
    source && typeof source === 'object'
      ? (source as Omit<Partial<JewelrySettings>, 'model'> & { model?: string })
      : {};
  const value = input.model === JEWELRY_MODEL || input.model === JEWELRY_MODEL_V1 ? input : {};
  const metal = JEWELRY_METALS.some(m => m.id === value.metal) ? value.metal! : 'silver';
  const size =
    typeof value.size === 'number' && Number.isFinite(value.size) ? Math.max(0.8, Math.min(1.2, value.size)) : 1;
  const individual: JewelrySettings['individual'] = {};
  if (value.model === JEWELRY_MODEL)
    for (const { id } of JEWELRY_SLOTS) {
      const item = value.individual?.[id];
      if (!item || typeof item !== 'object') continue;
      individual[id] = {
        metal: JEWELRY_METALS.some(m => m.id === item.metal) ? item.metal : metal,
        size:
          typeof item.size === 'number' && Number.isFinite(item.size)
            ? Math.max(JEWELRY_SIZE.min, Math.min(JEWELRY_SIZE.max, item.size))
            : size,
      };
    }
  return {
    model: JEWELRY_MODEL,
    slots: Object.fromEntries(
      JEWELRY_SLOTS.map(({ id }) => [
        id,
        jewelryStyles(id).some(s => s.value === value.slots?.[id]) ? value.slots![id] : 'none',
      ]),
    ) as JewelrySettings['slots'],
    metal,
    size,
    individual,
  };
}
const KEY = 'makeup-lab.jewelry.v2',
  LEGACY_KEY = 'makeup-lab.jewelry.v1';
export function preferredJewelry() {
  return readJSONPreference(KEY, jewelrySettings, jewelrySettings, LEGACY_KEY);
}
export function rememberJewelry(value: JewelrySettings) {
  writeJSONPreference(KEY, jewelrySettings(value));
}
