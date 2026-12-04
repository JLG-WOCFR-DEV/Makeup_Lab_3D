// Adaptateur en lecture seule vers les implémentations du Studio, compilé pour Node par le harnais.
export * from '../../../packages/domain/src/index';
export { parseLook } from '../../../packages/domain/src/parse-look';
export { neutralFaceProfile } from '../../../packages/domain/src/face-profile';
export { creativeEntry } from '../../../packages/domain/src/creative-catalog';
export { wideBrowsLook } from '../../../packages/domain/src/outer-skin';
export { PaintAtlas } from '../../../packages/paint-engine/src/atlas';
export { densityResolution } from '../../../packages/paint-engine/src/density';
export { challengeGrid, scoreChallenge } from '../../../packages/paint-engine/src/challenge-score';
export { flowLayer, flowCoefficients } from '../../../packages/paint-engine/src/flow';
export { advanceFlowKernel } from '../../../packages/paint-engine/src/flow-kernel';
export { uniformGrid } from '../../../packages/paint-engine/src/grid';
export { parseCanonicalOBJ, regionCode } from '../../../packages/face-canonical/src/model';
export { RegionMasks } from '../../../apps/web-studio/src/region-masks';
export { lookPrefix } from '../../../apps/web-studio/src/style-replay';
export { encodeProject, decodeProject } from '../../../packages/project-io/src/archive';
