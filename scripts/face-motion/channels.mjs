// face-motion-v1 : poses de contrôle RigLogic. Modifier une valeur exige un nouveau modèle versionné.
const both = (name, value) => ({ [`${name}L`]: value, [`${name}R`]: value });
const quarters = (name, value) => Object.fromEntries(['UL', 'UR', 'DL', 'DR'].map(side => [`${name}${side}`, value]));

/** `from` soustrait une pose : la paupière suit ainsi son arc en deux étapes linéaires. */
export const FACE_MOTION_CHANNELS = [
  { id: 'blinkLeftOpen', controls: { eyeBlinkL: 0.55 } },
  { id: 'blinkLeftClosed', controls: { eyeBlinkL: 1 }, from: { eyeBlinkL: 0.55 } },
  { id: 'blinkRightOpen', controls: { eyeBlinkR: 0.55 } },
  { id: 'blinkRightClosed', controls: { eyeBlinkR: 1 }, from: { eyeBlinkR: 0.55 } },
  { id: 'lookUp', controls: both('eyeLookUp', 0.4) },
  { id: 'lookDown', controls: both('eyeLookDown', 0.4) },
  { id: 'lookLeft', controls: both('eyeLookLeft', 0.4) },
  { id: 'lookRight', controls: both('eyeLookRight', 0.4) },
  { id: 'lipsPress', controls: both('mouthLipsPress', 1) },
  { id: 'lipsPout', controls: { ...quarters('mouthLipsPurse', 0.7), ...quarters('mouthLipsTowards', 0.3) } },
  { id: 'lipsRub', controls: { mouthUpperLipShiftLeft: 0.6, mouthLowerLipShiftRight: 0.6 } },
  { id: 'browRaise', controls: { ...both('browRaiseIn', 0.5), ...both('browRaiseOuter', 0.5) } },
  { id: 'softSmile', controls: { ...both('mouthCornerPull', 0.4), ...both('eyeCheekRaise', 0.2) } },
  { id: 'breath', controls: { ...both('noseNostrilDilate', 0.6), neckThroatInhale: 0.5 } },
  { id: 'softSquint', controls: both('eyeSquintInner', 0.5) },
  { id: 'jawRelax', controls: { jawOpen: 0.08 } },
];

/**
 * open-smile-v2 : sourire à dents visibles, hors des seize canaux de face-motion-v1. Coins tirés, lèvre haute relevée
 * jusqu'au collet des incisives, lèvre basse au ras de leur bord ; gencive et dents du bas restent cachées. La lèvre
 * haute découvre plus ou moins de gencive d'un visage à l'autre : chaque visage a donc ses valeurs, cherchées contre les
 * bornes de `prepare-open-smile.mjs`. `sharpen` ferme le coin, en haut puis en bas ; `drop`
 * le retient. (v1 : 0,9 / 0,5 / 0,2 pour tous.)
 */
const smile = (corner, upper, lower, { sharpen = [0, 0], drop = 0, jaw = 0.05 } = {}) => ({
  id: 'openSmile',
  controls: {
    ...both('mouthCornerPull', corner),
    ...both('mouthUpperLipRaise', upper),
    ...both('mouthLowerLipDepress', lower),
    ...both('mouthCornerSharpenU', sharpen[0]),
    ...both('mouthCornerSharpenD', sharpen[1]),
    ...both('mouthCornerDepress', drop),
    ...both('eyeCheekRaise', 0.35),
    jawOpen: jaw,
  },
});
export const OPEN_SMILE = {
  'makeup-neutral': smile(0.8, 0.3, 0.2),
  vivian: smile(0.8, 0.2, 0.35),
  aoi: smile(0.75, 0.25, 0.35, { sharpen: [0.05, 0.15], drop: 0.15, jaw: 0 }),
  lani: smile(0.9, 0.4, 0.2),
  zuri: smile(0.7, 0, 0.35),
  aera: smile(0.9, 0.3, 0.35),
  asha: smile(0.7, 0.3, 0.2),
  ada: smile(0.8, 0.3, 0.2),
  tuya: smile(0.7, 0.25, 0.25, { sharpen: [0.25, 0] }),
};
