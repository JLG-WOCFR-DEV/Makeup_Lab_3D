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
 * open-smile-v1 : sourire à dents visibles, hors des seize canaux de face-motion-v1. Coins tirés, lèvre haute relevée
 * jusqu'au collet des incisives, lèvre basse au ras de leur bord ; les dents du bas et la gencive restent cachées.
 */
export const OPEN_SMILE = {
  id: 'openSmile',
  controls: {
    ...both('mouthCornerPull', 0.9),
    ...both('mouthUpperLipRaise', 0.5),
    ...both('mouthLowerLipDepress', 0.2),
    ...both('eyeCheekRaise', 0.35),
    jawOpen: 0.05,
  },
};
