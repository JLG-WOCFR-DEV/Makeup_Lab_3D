/**
 * Registre unique des clés de stockage local du studio (lot 5.4). Chaque module garde sa lecture et son écriture
 * tolérantes (try/catch), mais toute nouvelle clé s'inscrit ici : `tests/storage-keys.test.ts` compare ce registre aux
 * littéraux `makeup-lab…` des sources, dans les deux sens. Les valeurs ne changent jamais : renommer une clé ferait
 * perdre la préférence de l'utilisateur. Les anciennes clés restent listées tant qu'un module les lit.
 *
 * - `preference` : réglage d'interface ou de rendu dans `localStorage`, hors MakeupLook et hors projet ;
 * - `legacy` : clé d'une version antérieure, conservée pour la lecture et les migrations (son module décide s'il l'écrit encore) ;
 * - `database` : base IndexedDB.
 */
export type StorageKind = 'preference' | 'legacy' | 'database';
export interface StorageKey {
  owner: string;
  kind: StorageKind;
}
export const STORAGE_KEYS = {
  'makeup-lab.mobile-paint.v1': { owner: 'mobile-paint.ts', kind: 'preference' },
  'makeup-lab.guide.v1': { owner: 'App.tsx', kind: 'preference' },
  'makeup-lab.beauty-profile.v1': { owner: 'beauty-profile.ts', kind: 'preference' },
  'makeup-lab.brow-tint.v1': { owner: 'brows.ts', kind: 'preference' },
  'makeup-lab.challenges.v1': { owner: 'challenge-records.ts', kind: 'preference' },
  'makeup-lab.brows.v1': { owner: 'brows.ts', kind: 'preference' },
  'makeup-lab.brush-orientation.v1': { owner: 'brush-presets.ts', kind: 'preference' },
  'makeup-lab.brush-palette.v1': { owner: 'brush-presets.ts', kind: 'preference' },
  'makeup-lab.my-brushes.v1': { owner: 'quick-resume.ts', kind: 'preference' },
  'makeup-lab.brush-stabilization.v1': { owner: 'brush-assist.ts', kind: 'preference' },
  'makeup-lab.brush-symmetry.v1': { owner: 'brush-assist.ts', kind: 'preference' },
  'makeup-lab.brush-unlimited.v1': { owner: 'brush-preferences.ts', kind: 'preference' },
  'makeup-lab.eye-color.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.eye-color-right.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.eye-shading.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.eye-caustics.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-breeze.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-depth.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.tooth-enamel.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.ear-light.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.eye-pupil.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.pearl-luster.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.powder-grain.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.eyelashes.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.lash-shadow.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.lid-fold.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.skin-vellus.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.skin-wrinkles.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.lip-microfold.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.face-motion.v1': { owner: 'face-motion.ts', kind: 'preference' },
  'makeup-lab.salon-talk.v1': { owner: 'face-motion.ts', kind: 'preference' },
  'makeup-lab.face-shadow.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.face.v1': { owner: 'metahuman-faces.ts', kind: 'preference' },
  'makeup-lab.freckles.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.graphics.v1': { owner: 'graphics-quality.ts', kind: 'preference' },
  'makeup-lab.hair-ai.v1': { owner: 'avatar-hair.ts', kind: 'preference' },
  'makeup-lab.hair-appearance.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.crease-guide.v1': { owner: 'crease-guide.ts', kind: 'preference' },
  'makeup-lab.blush-guide.v1': { owner: 'blush-guide.ts', kind: 'preference' },
  'makeup-lab.liner-guide.v1': { owner: 'liner-guide.ts', kind: 'preference' },
  'makeup-lab.lip-guide.v1': { owner: 'lip-guide.ts', kind: 'preference' },
  'makeup-lab.hair-custom.v1': { owner: 'avatar-hair.ts', kind: 'preference' },
  'makeup-lab.hair-color.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-fibres.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-fibres.v2': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-render.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hairline.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-shading.v1': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v2': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v3': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v4': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v5': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v6': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v7': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v8': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v9': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v10': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v11': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v12': { owner: 'render-preferences.ts', kind: 'legacy' },
  'makeup-lab.hair-shading.v13': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.hair-tint.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.jewelry-motion.v1': { owner: 'jewelry-motion.ts', kind: 'preference' },
  'makeup-lab.jewelry.v1': { owner: 'jewelry.ts', kind: 'legacy' },
  'makeup-lab.jewelry.v2': { owner: 'jewelry.ts', kind: 'preference' },
  'makeup-lab.kit.v1': { owner: 'kit.ts', kind: 'preference' },
  'makeup-lab.lighting.v1': { owner: 'lighting.ts', kind: 'preference' },
  'makeup-lab.liquid-glass.v1': { owner: 'liquid-glass.ts', kind: 'preference' },
  'makeup-lab.layout.v1': { owner: 'immersive-layout.ts', kind: 'preference' },
  'makeup-lab.step-memory.v1': { owner: 'immersive-layout.ts', kind: 'preference' },
  'makeup-lab.fullscreen.v1': { owner: 'immersive-layout.ts', kind: 'preference' },
  'makeup-lab.look.v0.1': { owner: 'project-storage.ts', kind: 'legacy' },
  'makeup-lab.panels.v1': { owner: 'panel-widths.ts', kind: 'preference' },
  'makeup-lab.pigments.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.render-detail.v1': { owner: 'render-detail.ts', kind: 'preference' },
  'makeup-lab.shades.v1': { owner: 'shade-preferences.ts', kind: 'preference' },
  'makeup-lab.sparkle.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.skin-sebum.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.skin-sss.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.tshirt.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.tear-meniscus.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.skin-shading.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.step.v1': { owner: 'workflow-steps.ts', kind: 'preference' },
  'makeup-lab.studio-audio.v1': { owner: 'studio-audio-preference.ts', kind: 'preference' },
  'makeup-lab.studio-glass.v1': { owner: 'studio-glass-preference.ts', kind: 'preference' },
  'makeup-lab.tutorials.v1': { owner: 'tutorial-preferences.ts', kind: 'preference' },
  'makeup-lab.vitiligo.v1': { owner: 'render-preferences.ts', kind: 'preference' },
  'makeup-lab.welcome.v1': { owner: 'welcome-preferences.ts', kind: 'preference' },
  'makeup-lab.zone-outlines.v1': { owner: 'zone-outlines.ts', kind: 'preference' },
  // Deux clés antérieures à la convention « makeup-lab.<nom>.v<n> », conservées telles quelles.
  'makeup-lab-hair-motion-v1': { owner: 'hair-motion.ts', kind: 'preference' },
  'makeup-lab-hair-v1': { owner: 'avatar-hair.ts', kind: 'preference' },
  'makeup-lab-hairstyles': { owner: 'hair-salon-store.ts', kind: 'database' },
  'makeup-lab-look-library': { owner: 'look-library-storage.ts', kind: 'database' },
  'makeup-lab-projects': { owner: 'project-storage.ts', kind: 'database' },
  'makeup-lab-shader-cache': { owner: 'shader-prewarm.ts', kind: 'database' },
} as const satisfies Record<string, StorageKey>;
export type StorageKeyName = keyof typeof STORAGE_KEYS;
/**
 * Préférences qui portent une création de l'utilisateur : « Réinitialiser par défaut » les garde, et efface toutes les
 * autres (`reset-defaults.ts`). Une nouvelle clé qui retient un travail, et non un simple réglage, s'ajoute ici.
 */
export const USER_CREATIONS: ReadonlySet<string> = new Set<StorageKeyName>([
  'makeup-lab.beauty-profile.v1',
  'makeup-lab.challenges.v1',
  'makeup-lab.my-brushes.v1',
  'makeup-lab.shades.v1',
]);
