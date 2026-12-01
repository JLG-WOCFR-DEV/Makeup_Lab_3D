import type { AnyFaceControl } from './face-profile';

/** Interprétations artistiques sur le déformeur v3, pas des reconstructions d’identité.
 * Références et limites : benchmarks/2026-11-03-portraits-inspirations-rapport.md.
 * Aucun asset, photo ou ID de personne n’entre dans les projets : seules les valeurs y sont copiées. */
export const FACE_INSPIRATIONS_V1 = [
  {
    id: 'sydney-2026',
    label: 'Sydney Sweeney · 2026 — inspiration',
    description:
      'Inspiration Sydney Sweeney en 2026 : ovale en cœur, menton fin, regard ouvert aux paupières détendues et lèvres pleines. Ressemblance approchée, relative au personnage ouvert.',
    values: {
      headWidth: -0.06,
      headHeight: 0.04,
      headDepth: -0.04,
      faceWidth: 0.08,
      faceLength: 0.04,
      jawWidth: -0.32,
      cheekVolume: 0.22,
      templeWidth: 0.16,
      cheekboneHeight: 0.12,
      chinWidth: -0.36,
      chinLength: 0.08,
      chinProjection: -0.04,
      eyeSize: 0.26,
      eyeSpacing: 0.08,
      eyeTilt: -0.22,
      eyeRoundness: -0.1,
      upperLidDrop: 0.42,
      lidHood: 0.24,
      eyeProjection: 0.04,
      noseWidth: -0.26,
      noseLength: -0.2,
      noseProjection: -0.1,
      noseTip: 0.22,
      mouthWidth: 0.22,
      lipVolume: 0.04,
      lipFullness: 0.32,
    },
  },
  {
    id: 'scarlett-2010',
    label: 'Scarlett Johansson · 2010 — inspiration',
    description:
      'Inspiration Scarlett Johansson dans Iron Man 2 : ovale court, pommettes hautes, regard en amande et lèvres pulpeuses. Ressemblance approchée, relative au personnage ouvert.',
    values: {
      headWidth: 0.06,
      headHeight: -0.12,
      headDepth: 0.06,
      faceWidth: 0.1,
      faceLength: -0.06,
      jawWidth: 0.26,
      cheekVolume: 0.02,
      templeWidth: -0.06,
      cheekboneHeight: 0.36,
      chinWidth: 0.1,
      chinLength: -0.14,
      chinProjection: 0.1,
      eyeSize: -0.08,
      eyeSpacing: 0.06,
      eyeTilt: 0.14,
      eyeRoundness: -0.34,
      upperLidDrop: 0.16,
      lidHood: 0.22,
      eyeProjection: -0.06,
      noseWidth: -0.18,
      noseLength: -0.2,
      noseProjection: 0.02,
      noseTip: 0.2,
      mouthWidth: -0.08,
      lipVolume: 0.1,
      lipFullness: 0.48,
    },
  },
] as const satisfies readonly {
  id: string;
  label: string;
  description: string;
  values: Record<AnyFaceControl, number>;
}[];

/** V2 : Sydney réglée sur Vivian et la photographie fournie. Les anciens projets
 * gardent les valeurs V1 ; la sélection seule applique ce nouvel assemblage. */
export const FACE_INSPIRATIONS_V2 = [
  {
    ...FACE_INSPIRATIONS_V1[0],
    description:
      'Étude de la photo fournie : contour en cœur, menton étroit, bouche plus large, lèvres moins épaisses et paupières adoucies. Base Vivian et coiffure longue associées à la sélection.',
    values: {
      faceWidth: 0.519,
      faceLength: -0.012,
      jawWidth: -0.95,
      cheekVolume: -0.479,
      eyeSize: -0.053,
      eyeSpacing: -0.318,
      eyeTilt: -0.113,
      noseWidth: 0.95,
      noseLength: -0.223,
      mouthWidth: 0.95,
      lipVolume: -0.128,
      eyeRoundness: -0.339,
      upperLidDrop: 0.189,
      lidHood: 0.22,
      eyeProjection: -0.005,
      lipFullness: 0.034,
      headWidth: -0.381,
      headHeight: 0.223,
      headDepth: -0.048,
      templeWidth: -0.651,
      cheekboneHeight: 0.003,
      chinWidth: -0.202,
      chinLength: 0.95,
      chinProjection: -0.095,
      noseProjection: 0.791,
      noseTip: -0.114,
    },
  },
  FACE_INSPIRATIONS_V1[1],
] as const satisfies readonly {
  id: string;
  label: string;
  description: string;
  values: Record<AnyFaceControl, number>;
}[];
