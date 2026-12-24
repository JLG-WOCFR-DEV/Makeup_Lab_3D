// Ce que le studio en ligne propose. Ni mèches Epic, ni coupes SAFE-Hair (recherche non commerciale) : elles restent locales.
export const FACES = ['makeup-neutral', 'vivian', 'aera', 'asha'];
/** Coupes en cartes déjà en ligne, puis toutes les coupes dessinées ici. */
export const CARDS = ['bob', 'pixie', 'waves', 'long-straight', 'long-side-waves', 'bun'];
export const DRAWN = `ponytail low-bun french-twist curly-crop pixie bixie textured-crop afro bob bob-french bob-angled
  bob-italian bob-micro lob shag wolf-cut rachel mullet long-layers butterfly hime hollywood`
  .split(/\s+/)
  .map(cut => `atelier-${cut}`);
export const HAIR = [...CARDS, ...DRAWN];
