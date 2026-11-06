import type { AnyFaceControl } from './face-profile';

/** Interprétations artistiques sur le déformeur v3, pas des reconstructions d’identité.
 * Références et limites : benchmarks/2026-11-03-portraits-inspirations-rapport.md.
 * Aucun asset, photo ou ID de personne n’entre dans les projets : seules les valeurs y sont copiées. */
export const FACE_INSPIRATIONS_V1 = [
  { id: 'sydney-2026', label: 'Sydney Sweeney · 2026 — inspiration',
    description: 'Inspiration Sydney Sweeney en 2026 : ovale en cœur, menton fin, regard ouvert aux paupières détendues et lèvres pleines. Ressemblance approchée, relative au personnage ouvert.', values: {
      headWidth: -.06, headHeight: .04, headDepth: -.04, faceWidth: .08, faceLength: .04, jawWidth: -.32,
      cheekVolume: .22, templeWidth: .16, cheekboneHeight: .12, chinWidth: -.36, chinLength: .08, chinProjection: -.04,
      eyeSize: .26, eyeSpacing: .08, eyeTilt: -.22, eyeRoundness: -.10, upperLidDrop: .42, lidHood: .24, eyeProjection: .04,
      noseWidth: -.26, noseLength: -.20, noseProjection: -.10, noseTip: .22, mouthWidth: .22, lipVolume: .04, lipFullness: .32,
    } },
  { id: 'scarlett-2010', label: 'Scarlett Johansson · 2010 — inspiration',
    description: 'Inspiration Scarlett Johansson dans Iron Man 2 : ovale court, pommettes hautes, regard en amande et lèvres pulpeuses. Ressemblance approchée, relative au personnage ouvert.', values: {
      headWidth: .06, headHeight: -.12, headDepth: .06, faceWidth: .10, faceLength: -.06, jawWidth: .26,
      cheekVolume: .02, templeWidth: -.06, cheekboneHeight: .36, chinWidth: .10, chinLength: -.14, chinProjection: .10,
      eyeSize: -.08, eyeSpacing: .06, eyeTilt: .14, eyeRoundness: -.34, upperLidDrop: .16, lidHood: .22, eyeProjection: -.06,
      noseWidth: -.18, noseLength: -.20, noseProjection: .02, noseTip: .20, mouthWidth: -.08, lipVolume: .10, lipFullness: .48,
    } },
] as const satisfies readonly { id: string; label: string; description: string; values: Record<AnyFaceControl, number> }[];

/** V2 : Sydney réglée sur Vivian et la photographie fournie. Les anciens projets
 * gardent les valeurs V1 ; la sélection seule applique ce nouvel assemblage. */
export const FACE_INSPIRATIONS_V2 = [
  { ...FACE_INSPIRATIONS_V1[0], description: 'Étude de la photo fournie : contour en cœur, menton étroit, bouche plus large, lèvres moins épaisses et paupières adoucies. Base Vivian et coiffure longue associées à la sélection.', values: {
    faceWidth: .519, faceLength: -.012, jawWidth: -.95, cheekVolume: -.479,
    eyeSize: -.053, eyeSpacing: -.318, eyeTilt: -.113, noseWidth: .95, noseLength: -.223,
    mouthWidth: .95, lipVolume: -.128, eyeRoundness: -.339, upperLidDrop: .189,
    lidHood: .22, eyeProjection: -.005, lipFullness: .034,
    headWidth: -.381, headHeight: .223, headDepth: -.048, templeWidth: -.651,
    cheekboneHeight: .003, chinWidth: -.202, chinLength: .95, chinProjection: -.095,
    noseProjection: .791, noseTip: -.114,
  } },
  FACE_INSPIRATIONS_V1[1],
] as const satisfies readonly { id: string; label: string; description: string; values: Record<AnyFaceControl, number> }[];
