// face-motion-v1 : poses de contrôle RigLogic. Modifier une valeur exige un nouveau modèle versionné.
const both = (name, value) => ({ [`${name}L`]: value, [`${name}R`]: value });
const quarters = (name, value) => Object.fromEntries(['UL', 'UR', 'DL', 'DR'].map(side => [`${name}${side}`, value]));

/** `from` soustrait une pose : la paupière suit ainsi son arc en deux étapes linéaires. */
export const FACE_MOTION_CHANNELS = [
  { id: 'blinkLeftOpen', controls: { eyeBlinkL: .55 } },
  { id: 'blinkLeftClosed', controls: { eyeBlinkL: 1 }, from: { eyeBlinkL: .55 } },
  { id: 'blinkRightOpen', controls: { eyeBlinkR: .55 } },
  { id: 'blinkRightClosed', controls: { eyeBlinkR: 1 }, from: { eyeBlinkR: .55 } },
  { id: 'lookUp', controls: both('eyeLookUp', .4) },
  { id: 'lookDown', controls: both('eyeLookDown', .4) },
  { id: 'lookLeft', controls: both('eyeLookLeft', .4) },
  { id: 'lookRight', controls: both('eyeLookRight', .4) },
  { id: 'lipsPress', controls: both('mouthLipsPress', 1) },
  { id: 'lipsPout', controls: { ...quarters('mouthLipsPurse', .7), ...quarters('mouthLipsTowards', .3) } },
  { id: 'lipsRub', controls: { mouthUpperLipShiftLeft: .6, mouthLowerLipShiftRight: .6 } },
  { id: 'browRaise', controls: { ...both('browRaiseIn', .5), ...both('browRaiseOuter', .5) } },
  { id: 'softSmile', controls: { ...both('mouthCornerPull', .4), ...both('eyeCheekRaise', .2) } },
  { id: 'breath', controls: { ...both('noseNostrilDilate', .6), neckThroatInhale: .5 } },
  { id: 'softSquint', controls: both('eyeSquintInner', .5) },
  { id: 'jawRelax', controls: { jawOpen: .08 } },
];
