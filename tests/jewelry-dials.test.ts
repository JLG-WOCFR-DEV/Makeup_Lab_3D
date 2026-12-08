import { describe, expect, it } from 'vitest';
import { JEWELRY_SLOTS, jewelrySettings } from '../apps/web-studio/src/jewelry';
import { JEWELRY_PATHS, jewelryDialConfig, jewelryDialValues, jewelryPath } from '../apps/web-studio/src/jewelry-dials';

/** Bilan UX du 8 décembre : réglages des bijoux rangés par zone (oreilles, nez, arcades, bouche). */
describe('réglages des bijoux par zone', () => {
  it('range chaque emplacement une seule fois dans une zone', () => {
    const paths = JEWELRY_SLOTS.map(({ id }) => jewelryPath(id, 'style'));
    expect(new Set(paths).size).toBe(JEWELRY_SLOTS.length);
    for (const path of paths) expect(path.split('.')).toHaveLength(4);
    expect(jewelryPath('leftLobe1', 'style')).toBe('Bijoux.Oreille gauche.Lobe 1.Modèle');
    expect(jewelryPath('rightTragus', 'metal')).toBe('Bijoux.Oreille droite.Tragus.Métal');
    expect(jewelryPath('medusa', 'size')).toBe('Bijoux.Bouche.Médusa.Taille · %');
  });

  it('donne une configuration DialKit dont chaque chemin existe', () => {
    const config = jewelryDialConfig(jewelrySettings()) as Record<string, unknown>;
    const zones = Object.keys(config).filter(
      key => !key.startsWith('_') && typeof config[key] === 'object' && !('type' in (config[key] as object)),
    );
    expect(zones).toEqual(['Oreille gauche', 'Oreille droite', 'Nez', 'Arcades', 'Bouche']);
    for (const path of JEWELRY_PATHS) {
      const node = path
        .split('.')
        .slice(1)
        .reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], config);
      expect(node, path).toBeDefined();
    }
    expect(Object.keys(jewelryDialValues(jewelrySettings())).sort()).toEqual([...JEWELRY_PATHS].sort());
  });
});
