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
export const JEWELRY_PATH = {
  reset: 'Bijoux.Retirer',
  motion: 'Bijoux.Physique des bijoux',
  nacre: 'Bijoux.Nacre des perles',
};
type Field = 'style' | 'metal' | 'size';
const fields = { style: 'Modèle', metal: 'Métal', size: 'Taille · %' } as const;
/**
 * Bilan UX du 8 décembre : les 19 emplacements sont rangés par zone (dossier replié par zone), avec un nom court dans
 * leur zone. Les identifiants, préférences et réglages ne changent pas ; seuls les chemins DialKit changent.
 */
const ZONES: readonly { label: string; slots: readonly (readonly [JewelrySlot, string])[] }[] = [
  {
    label: 'Oreille gauche',
    slots: [
      ['leftLobe1', 'Lobe 1'],
      ['leftLobe2', 'Lobe 2'],
      ['leftLobe3', 'Lobe 3'],
      ['leftHelix', 'Hélix'],
      ['leftTragus', 'Tragus'],
    ],
  },
  {
    label: 'Oreille droite',
    slots: [
      ['rightLobe1', 'Lobe 1'],
      ['rightLobe2', 'Lobe 2'],
      ['rightLobe3', 'Lobe 3'],
      ['rightHelix', 'Hélix'],
      ['rightTragus', 'Tragus'],
    ],
  },
  {
    label: 'Nez',
    slots: [
      ['leftNostril', 'Narine gauche'],
      ['rightNostril', 'Narine droite'],
      ['septum', 'Septum'],
    ],
  },
  {
    label: 'Arcades',
    slots: [
      ['leftEyebrow', 'Arcade gauche'],
      ['rightEyebrow', 'Arcade droite'],
    ],
  },
  {
    label: 'Bouche',
    slots: [
      ['labret', 'Labret central'],
      ['leftLip', 'Labret gauche'],
      ['rightLip', 'Labret droit'],
      ['medusa', 'Médusa'],
    ],
  },
];
const placeOf = new Map(
  ZONES.flatMap(zone => zone.slots.map(([slot, label]) => [slot, `${zone.label}.${label}`] as const)),
);
export const jewelryPath = (slot: JewelrySlot, field: Field) =>
  `Bijoux.${placeOf.get(slot) ?? JEWELRY_SLOTS.find(value => value.id === slot)?.label}.${fields[field]}`;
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
function slotConfig(settings: JewelrySettings, id: JewelrySlot) {
  const appearance = jewelryAppearance(settings, id);
  return {
    _collapsed: true,
    Modèle: { type: 'select' as const, options: jewelryStyles(id), default: settings.slots[id] },
    Métal: {
      type: 'select' as const,
      options: JEWELRY_METALS.map(({ id, label }) => ({ value: id, label })),
      default: appearance.metal,
    },
    'Taille · %': [
      Math.round(appearance.size * 100),
      JEWELRY_SIZE.min * 100,
      JEWELRY_SIZE.max * 100,
      JEWELRY_SIZE.step * 100,
    ] as [number, number, number, number],
  };
}
export function jewelryDialConfig(
  settings: JewelrySettings,
  motion = false,
  collapsed = true,
  nacre = false,
): DialConfig {
  // Replié parmi d'autres groupes ; ouvert quand l'étape Bijoux le montre seul.
  return {
    _collapsed: collapsed,
    'Physique des bijoux': motion,
    'Nacre des perles': nacre,
    ...Object.fromEntries(
      ZONES.map(zone => [
        zone.label,
        {
          _collapsed: true,
          ...Object.fromEntries(zone.slots.map(([id, label]) => [label, slotConfig(settings, id)])),
        },
      ]),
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
