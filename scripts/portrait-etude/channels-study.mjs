// Canal d'étude ajouté après les seize canaux de face-motion-v1, qui restent inchangés.
import { FACE_MOTION_CHANNELS as BASE } from '../face-motion/channels.mjs';

const both = (name, value) => ({ [`${name}L`]: value, [`${name}R`]: value });
export const BROAD_SMILE = {
  ...both('mouthCornerPull', Number(process.env.SMILE_CORNER ?? .85)),
  ...both('mouthUpperLipRaise', Number(process.env.SMILE_UPPER ?? .45)),
  ...both('mouthLowerLipDepress', Number(process.env.SMILE_LOWER ?? .4)),
  ...both('mouthStretch', Number(process.env.SMILE_STRETCH ?? .2)),
  ...both('eyeCheekRaise', Number(process.env.SMILE_CHEEK ?? .55)),
  ...both('noseNasolabialDeepen', Number(process.env.SMILE_FOLD ?? .3)),
  jawOpen: Number(process.env.SMILE_JAW ?? .14),
};
export const FACE_MOTION_CHANNELS = [...BASE, { id: 'broadSmile', controls: BROAD_SMILE }];
