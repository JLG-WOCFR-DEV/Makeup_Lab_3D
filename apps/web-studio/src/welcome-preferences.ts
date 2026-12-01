import { readPreference, writePreference } from './preference-store';

/**
 * welcome-v1 : accueil de la première ouverture (lot 6). Préférence d'interface, hors look et hors projet. Elle ne
 * retient que le choix fait (ou la fermeture) ; une valeur présente suffit à ne plus jamais afficher l'accueil tout seul.
 */
export const WELCOME_KEY = 'makeup-lab.welcome.v1';
export const WELCOME_CHOICES = ['style', 'free', 'resume', 'closed'] as const;
export type WelcomeChoice = (typeof WELCOME_CHOICES)[number];
export const isWelcomeChoice = (value: unknown): value is WelcomeChoice =>
  WELCOME_CHOICES.includes(value as WelcomeChoice);

/**
 * L'accueil s'affiche seul à la première ouverture seulement. Une adresse qui désigne déjà une étape ou un exemple
 * (`?step=`, `?example=`, bancs de preuve, liens partagés) passe directement à ce qu'elle demande.
 */
export function shouldWelcome(search = globalThis.location?.search ?? '') {
  const params = new URLSearchParams(search);
  if (params.has('step') || params.has('example')) return false;
  return !isWelcomeChoice(readPreference(WELCOME_KEY));
}
export function rememberWelcome(choice: WelcomeChoice) {
  writePreference(WELCOME_KEY, choice);
}
