import { Studio } from '../apps/web-studio/src/studio';

/** Vrai studio sans rendu : seuls les champs donnés existent, la réception des gestes est la vraie. */
export function bareStudio(fields: object) {
  const studio = Object.create(Studio.prototype);
  Object.assign(studio, { active: null, disposed: false, poseGate: null }, fields);
  studio.intake = studio.createIntake();
  return studio;
}
