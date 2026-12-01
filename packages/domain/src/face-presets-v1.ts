import type { AnyFaceControl } from './face-profile';

interface ShapeChoice {
  id: string;
  label: string;
  values: Partial<Record<AnyFaceControl, number>>;
}
export interface ShapeCategory {
  id: string;
  label: string;
  group: 'Visage' | 'Yeux' | 'Nez' | 'Bouche';
  choices: readonly ShapeChoice[];
}
/** Relative to each avatar's neutral. Categories touch disjoint controls and can be combined. */
export const FACE_PRESETS_V1: readonly ShapeCategory[] = [
  {
    id: 'face-outline',
    label: 'Contour',
    group: 'Visage',
    choices: [
      {
        id: 'neutral',
        label: 'Contour d’origine',
        values: {
          faceWidth: 0,
          faceLength: 0,
          jawWidth: 0,
          cheekVolume: 0,
          templeWidth: 0,
          cheekboneHeight: 0,
          chinWidth: 0,
          chinLength: 0,
        },
      },
      {
        id: 'round',
        label: 'Rond',
        values: {
          faceWidth: 0.65,
          faceLength: -0.55,
          jawWidth: -0.2,
          cheekVolume: 0.45,
          templeWidth: 0.2,
          cheekboneHeight: -0.15,
          chinWidth: -0.2,
          chinLength: -0.3,
        },
      },
      {
        id: 'oval',
        label: 'Ovale',
        values: {
          faceWidth: -0.15,
          faceLength: 0.25,
          jawWidth: -0.25,
          cheekVolume: 0.1,
          templeWidth: 0,
          cheekboneHeight: 0.1,
          chinWidth: -0.2,
          chinLength: 0.15,
        },
      },
      {
        id: 'square',
        label: 'Carré',
        values: {
          faceWidth: 0.25,
          faceLength: -0.2,
          jawWidth: 0.8,
          cheekVolume: 0.05,
          templeWidth: 0.1,
          cheekboneHeight: 0,
          chinWidth: 0.65,
          chinLength: -0.15,
        },
      },
      {
        id: 'long',
        label: 'Allongé',
        values: {
          faceWidth: -0.5,
          faceLength: 0.85,
          jawWidth: -0.25,
          cheekVolume: -0.15,
          templeWidth: -0.3,
          cheekboneHeight: 0,
          chinWidth: -0.1,
          chinLength: 0.4,
        },
      },
      {
        id: 'heart',
        label: 'En cœur',
        values: {
          faceWidth: 0.15,
          faceLength: 0.1,
          jawWidth: -0.75,
          cheekVolume: 0.3,
          templeWidth: 0.55,
          cheekboneHeight: 0.3,
          chinWidth: -0.65,
          chinLength: 0.15,
        },
      },
    ],
  },
  {
    id: 'eye-size',
    label: 'Taille',
    group: 'Yeux',
    choices: [
      { id: 'neutral', label: 'Taille d’origine', values: { eyeSize: 0 } },
      { id: 'small', label: 'Petits yeux', values: { eyeSize: -0.75 } },
      { id: 'large', label: 'Grands yeux', values: { eyeSize: 0.75 } },
    ],
  },
  {
    id: 'eye-shape',
    label: 'Forme',
    group: 'Yeux',
    choices: [
      { id: 'neutral', label: 'Forme d’origine', values: { eyeRoundness: 0 } },
      { id: 'almond', label: 'En amande', values: { eyeRoundness: -0.85 } },
      { id: 'round', label: 'Ronds', values: { eyeRoundness: 0.85 } },
    ],
  },
  {
    id: 'eyelids',
    label: 'Paupières',
    group: 'Yeux',
    choices: [
      { id: 'neutral', label: 'Paupières d’origine', values: { upperLidDrop: 0, lidHood: 0 } },
      { id: 'drooping', label: 'Tombantes', values: { upperLidDrop: 0.85, lidHood: 0.2 } },
      { id: 'small', label: 'Petites paupières', values: { upperLidDrop: 0, lidHood: 0.85 } },
    ],
  },
  {
    id: 'eye-depth',
    label: 'Relief',
    group: 'Yeux',
    choices: [
      { id: 'neutral', label: 'Relief d’origine', values: { eyeProjection: 0 } },
      { id: 'prominent', label: 'Globuleux', values: { eyeProjection: 0.9 } },
      { id: 'deep', label: 'Enfoncés', values: { eyeProjection: -0.75 } },
    ],
  },
  {
    id: 'nose-shape',
    label: 'Forme',
    group: 'Nez',
    choices: [
      { id: 'neutral', label: 'Nez d’origine', values: { noseWidth: 0, noseLength: 0, noseProjection: 0, noseTip: 0 } },
      { id: 'narrow', label: 'Fin', values: { noseWidth: -0.8, noseLength: 0, noseProjection: 0.1, noseTip: 0 } },
      { id: 'wide', label: 'Large', values: { noseWidth: 0.85, noseLength: 0, noseProjection: 0, noseTip: 0 } },
      { id: 'short', label: 'Court', values: { noseWidth: 0, noseLength: -0.7, noseProjection: -0.3, noseTip: 0.1 } },
      {
        id: 'long',
        label: 'Allongé',
        values: { noseWidth: -0.15, noseLength: 0.8, noseProjection: 0.25, noseTip: -0.1 },
      },
      {
        id: 'upturned',
        label: 'Retroussé',
        values: { noseWidth: -0.1, noseLength: -0.25, noseProjection: 0, noseTip: 0.8 },
      },
      {
        id: 'downturned',
        label: 'Pointe tombante',
        values: { noseWidth: 0, noseLength: 0.25, noseProjection: 0.15, noseTip: -0.85 },
      },
      { id: 'prominent', label: 'Saillant', values: { noseWidth: 0, noseLength: 0, noseProjection: 0.8, noseTip: 0 } },
    ],
  },
  {
    id: 'lip-volume',
    label: 'Lèvres',
    group: 'Bouche',
    choices: [
      { id: 'neutral', label: 'Naturelles', values: { lipVolume: 0, lipFullness: 0 } },
      { id: 'thin', label: 'Fines', values: { lipVolume: 0, lipFullness: -0.85 } },
      { id: 'full', label: 'Pulpeuses', values: { lipVolume: 0, lipFullness: 0.85 } },
    ],
  },
  {
    id: 'mouth-shape',
    label: 'Contour',
    group: 'Bouche',
    choices: [
      { id: 'neutral', label: 'Contour d’origine', values: { mouthWidth: 0 } },
      { id: 'round', label: 'Bouche ronde', values: { mouthWidth: -0.8 } },
      { id: 'wide', label: 'Bouche allongée', values: { mouthWidth: 0.85 } },
    ],
  },
];
