import { readPreference, writePreference } from './preference-store';

/** Préférence locale du micro-design sonore ASMR synthétique (lot 31), hors look et hors projet. Désactivé par défaut. */
export const STUDIO_AUDIO_KEY = 'makeup-lab.studio-audio.v1';

export function preferredStudioAudio(): boolean {
  return readPreference(STUDIO_AUDIO_KEY) === 'true';
}

export function rememberStudioAudio(enabled: boolean): void {
  writePreference(STUDIO_AUDIO_KEY, String(enabled));
}
