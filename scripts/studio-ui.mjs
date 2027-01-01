// Navigation commune des pilotes d'interface : un bouton déplacé dans le studio se corrige ici, une seule fois.
// PROOF_URL : studio à contrôler (défaut : le serveur Portly « Makeup Lab/studio »).
// SHOTS=1 : captures de l'interface, visage toujours masqué. Sans lui, aucune image n'est prise.
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
export const STUDIO_URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/';
export const address = (query = '') => new URL(query, STUDIO_URL).href;
export const launchStudio = () =>
  chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
export const DESKTOP = { viewport: { width: 1440, height: 900 } };
export const MOBILE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
/** PROFILE=desktop|mobile : une seule des deux moitiés, pour les lancer en parallèle. */
export const profiles = () => ({ desktop: [false], mobile: [true] })[process.env.PROFILE ?? 'both'] ?? [false, true];

/** Pinceau prêt, et coiffure et sourcils arrivés : depuis OP-21 on peint avant eux (`early-brush-drive.mjs` le contrôle). */
export const interactive = page =>
  page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive === true && !window.__makeupLab.arriving,
    null,
    { timeout: 120_000 },
  );

export async function shot(page, path) {
  if (process.env.SHOTS !== '1') return;
  const mask = await page.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
  await page.screenshot({ path });
  await mask.evaluate(node => node.remove());
}

/** Famille de chaque étape dans le bandeau mobile à deux niveaux. */
const FAMILY = {
  Visage: 'Visage',
  Cheveux: 'Visage',
  Cils: 'Visage',
  Sourcils: 'Visage',
  Bijoux: 'Visage',
  Styles: 'Studio',
  Éclairage: 'Studio',
  Rendu: 'Studio',
};
/** Ouvre une étape par son libellé : rail sur bureau, capsule en portrait, rail de la capsule en paysage. */
export async function goToStep(page, label) {
  if (await page.locator('.step-rail').isVisible())
    return page.locator('.step-rail').getByRole('button', { name: label, exact: true }).click();
  const steps = page.locator('.capsule-steps');
  if (!(await steps.isVisible())) await page.locator('.tool-capsule .capsule-step').click();
  await steps.waitFor();
  const families = steps.getByRole('tab');
  if (await families.count())
    await families.filter({ hasText: new RegExp(`^${FAMILY[label] ?? 'Maquillage'}$`) }).click();
  await steps.getByRole('button', { name: label, exact: true }).click();
}
/** Identifiant de l'étape affichée, lu dans la préférence que le studio écrit à chaque changement. */
export const currentStep = page => page.evaluate(() => localStorage.getItem('makeup-lab.step.v1'));

/** Groupe du menu « Plus » mobile qui contient chaque entrée. */
const GROUPS = {
  'Vues & Comparer': /^(Voir avant|Voir après|Rideau|Essayer une variante|Mode Zen|¾|Face$|Profil)/,
  'Looks & Historique': /^(Mes looks|Importer un look|Historique visuel)/,
  'Créer & Essayer': /^(Styles|Atelier FX|Palette|Shooting|Inspire-moi|Essayer sur|Essayer à la)/,
};
/** Entrée d'un des deux menus « Plus d'actions », menu ouvert et groupe déplié si besoin. */
export async function moreItem(page, name) {
  const mobile = await page.locator('.is-mobile').count(),
    toggle = page.locator(mobile ? '.top-island-history .more-toggle' : '.desk-more-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  const menu = page.locator(mobile ? '#mobile-more-menu' : '#desk-more-menu');
  await menu.waitFor();
  if (!mobile) return menu.locator('button', { hasText: name });
  // Le pied du menu n'a pas de groupe à déplier.
  if (!['Tout effacer…', 'Réinitialiser par défaut…'].includes(name)) {
    const group = Object.keys(GROUPS).find(key => GROUPS[key].test(name)) ?? 'Réglages & Aide',
      trigger = menu.getByRole('region', { name: group }).locator('.mobile-more-group-trigger');
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  }
  return menu.getByRole('button', { name, exact: true });
}

/** « Avant » ou « Après » : menu Aperçu de la scène sur bureau, menu « Plus » sur mobile. */
export async function compareTo(page, side) {
  if (await page.locator('.is-mobile').count())
    return (await moreItem(page, side === 'Avant' ? 'Voir avant' : 'Voir après')).click();
  await page.locator('.stage-menu-trigger').click();
  await page
    .locator('.stage-menu')
    .getByRole('menuitemradio')
    .filter({ hasText: new RegExp(`^${side}`) })
    .first()
    .click();
}
