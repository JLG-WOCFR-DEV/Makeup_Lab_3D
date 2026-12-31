// Ce que le studio en ligne propose. Ni mèches Epic, ni coupes SAFE-Hair (recherche non commerciale) : elles restent locales.
/** Visages dont les modèles sont des ressources à part, lues par le relais. Les quatre premiers visages sont des fichiers de la page. */
export const RELAYED_FACES = ['aoi', 'lani', 'zuri', 'ada', 'tuya'];
export const FACES = ['makeup-neutral', 'vivian', 'aera', 'asha', ...RELAYED_FACES];
/** Coupes en cartes, dont une relayée, puis toutes les coupes dessinées ici. */
export const RELAYED_CARDS = ['bob-curly'];
export const CARDS = ['bob', 'pixie', 'waves', 'long-straight', 'long-side-waves', 'bun', ...RELAYED_CARDS];
export const DRAWN = `ponytail low-bun french-twist curly-crop pixie bixie textured-crop afro bob bob-french bob-angled
  bob-italian bob-micro lob shag wolf-cut rachel mullet long-layers butterfly hime hollywood`
  .split(/\s+/)
  .map(cut => `atelier-${cut}`);
/** Images les plus lourdes, relayées aussi : une version de la page ne peut pas dépasser 256 Mio en tout. */
export const RELAYED_IMAGES = /\/hair\/[\w-]+-attribute\.lossless\.webp$|\/head_srmf\.[0-9a-f]{12}\.lossless\.webp$/;
/** Petites fiches de chaque visage, écrites dans le relais lui-même : une version ne peut pas dépasser 512 fichiers. */
export const RELAYED_SHEETS = ['skin-wrinkles', 'eyelashes', 'neck-mapping', 'skin-thickness'];
/** Fiches lues à chaque ouverture d'un visage, réunies dans un seul `sheets.json` par visage : une demande au lieu de sept. */
export const BUNDLED_SHEETS = [
  'manifest',
  'lossless.v1',
  'face-motion',
  'hair-fit',
  'lid-fold',
  'paint-uv-repair',
  'brows/brows.v3',
];
export const HAIR = [...CARDS, ...DRAWN];
