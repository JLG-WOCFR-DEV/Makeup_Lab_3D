import type { DialConfig } from 'dialkit';
import {
  JEWELRY_METALS,
  JEWELRY_SIZE,
  JEWELRY_SLOTS,
  jewelryAppearance,
  jewelrySettings,
  jewelryStyles,
  type JewelrySettings,
  type JewelrySlot,
} from './jewelry';
export const JEWELRY_PATH = { reset: 'Bijoux.Retirer', motion: 'Bijoux.Physique des bijoux' };
type Field = 'style' | 'metal' | 'size';
const fields = { style: 'Modèle', metal: 'Métal', size: 'Taille · %' } as const;
export const jewelryPath = (slot: JewelrySlot, field: Field) =>
  `Bijoux.${JEWELRY_SLOTS.find(value => value.id === slot)?.label}.${fields[field]}`;
const controls = JEWELRY_SLOTS.flatMap(({ id }) =>
  (Object.keys(fields) as Field[]).map(field => ({ slot: id, field, path: jewelryPath(id, field) })),
);
const byPath = new Map(controls.map(control => [control.path, control]));
export const JEWELRY_PATHS = controls.map(control => control.path);
export function jewelryDialValues(settings: JewelrySettings) {
  return Object.fromEntries(
    controls.map(({ slot, field, path }) => {
      const appearance = jewelryAppearance(settings, slot);
      return [
        path,
        field === 'style'
          ? settings.slots[slot]
          : field === 'metal'
            ? appearance.metal
            : Math.round(appearance.size * 100),
      ];
    }),
  );
}
export function jewelryDialConfig(settings: JewelrySettings, motion = false, collapsed = true): DialConfig {
  // Replié parmi d'autres groupes ; ouvert quand l'étape Bijoux le montre seul.
  return {
    _collapsed: collapsed,
    'Physique des bijoux': motion,
    ...Object.fromEntries(
      JEWELRY_SLOTS.map(({ id, label }) => {
        const appearance = jewelryAppearance(settings, id);
        return [
          label,
          {
            _collapsed: true,
            Modèle: { type: 'select', options: jewelryStyles(id), default: settings.slots[id] },
            Métal: {
              type: 'select',
              options: JEWELRY_METALS.map(({ id, label }) => ({ value: id, label })),
              default: appearance.metal,
            },
            'Taille · %': [
              Math.round(appearance.size * 100),
              JEWELRY_SIZE.min * 100,
              JEWELRY_SIZE.max * 100,
              JEWELRY_SIZE.step * 100,
            ],
          },
        ];
      }),
    ),
    Retirer: { type: 'action', label: 'Retirer tous les bijoux' },
  };
}
export function editJewelryDial(settings: JewelrySettings, path: string, value: unknown): JewelrySettings | null {
  const control = byPath.get(path);
  if (!control) return null;
  const { slot, field } = control;
  if (field === 'style' && jewelryStyles(slot).some(style => style.value === value))
    return jewelrySettings({ ...settings, slots: { ...settings.slots, [slot]: value } });
  const appearance = jewelryAppearance(settings, slot);
  if (field === 'metal' && JEWELRY_METALS.some(m => m.id === value))
    return jewelrySettings({
      ...settings,
      individual: { ...settings.individual, [slot]: { ...appearance, metal: value } },
    });
  if (field === 'size' && typeof value === 'number' && Number.isFinite(value))
    return jewelrySettings({
      ...settings,
      individual: { ...settings.individual, [slot]: { ...appearance, size: value / 100 } },
    });
  return null;
}
