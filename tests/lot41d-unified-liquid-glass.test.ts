import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_KEY,
  LAYOUT_MODES,
  initialLayout,
  preferredLayout,
  shouldOpenDrawerInitially,
} from '../apps/web-studio/src/immersive-layout';
import { shouldUseSolidUi } from '../apps/web-studio/src/liquid-glass';
import { SHORTCUTS, shortcutAction } from '../apps/web-studio/src/shortcuts';

const readSrc = (name: string) => readFileSync(`apps/web-studio/src/${name}`, 'utf8');

/** Luminance relative WCAG 2.1 d'une couleur sRGB (canaux 0..255). */
function relativeLuminance(r: number, g: number, b: number): number {
  const linear = [r, g, b].map(channel => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(fg: readonly [number, number, number], bg: readonly [number, number, number]): number {
  const l1 = relativeLuminance(...fg);
  const l2 = relativeLuminance(...bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function blendOver(
  fg: readonly [number, number, number],
  alpha: number,
  bg: readonly [number, number, number],
): [number, number, number] {
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ];
}

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    },
  });
});

describe('Lot 41d — Disparition complète de l’Atelier classique & mode unique Liquid Glass', () => {
  it('verrouille immersive-layout.ts sur l’unique mode Liquid Glass et garde l’ouverture tiroir sur ?step=', () => {
    expect(LAYOUT_MODES).toEqual(['immersive']);
    expect(initialLayout('')).toBe('immersive');
    expect(initialLayout('?layout=classic')).toBe('immersive');
    expect(initialLayout('?layout=classique')).toBe('immersive');
    expect(initialLayout('?step=makeup')).toBe('immersive');

    // Même une ancienne préférence « classic » bascule proprement vers Liquid Glass.
    store.set(LAYOUT_KEY, 'classic');
    expect(preferredLayout()).toBe('immersive');

    // Les bancs `?step=` continuent d’ouvrir directement le tiroir sur l’étape demandée.
    expect(shouldOpenDrawerInitially('')).toBe(false);
    expect(shouldOpenDrawerInitially('?step=makeup')).toBe(true);
    expect(shouldOpenDrawerInitially('?step=lips')).toBe(true);
    expect(shouldOpenDrawerInitially('?step=lighting')).toBe(true);
  });

  it('supprime le toggle Atelier classique et les anciens overlays redondants (LiquidGlassOverlay, FocusPalette)', () => {
    const app = readSrc('App.tsx');
    const mobileMore = readSrc('MobileMoreMenu.tsx');
    const chrome = readSrc('ImmersiveChrome.tsx');

    for (const source of [app, mobileMore, chrome]) {
      expect(source).not.toContain('Atelier classique');
      expect(source).not.toContain('layout-toggle');
    }
    expect(app).not.toContain("import('./LiquidGlassOverlay')");
    expect(app).not.toContain("import('./FocusPalette')");
    expect(app).not.toContain('MobileNavigation');
    expect(app).toContain('data-layout="immersive"');
    expect(SHORTCUTS.every(entry => !entry.label.includes('Atelier classique'))).toBe(true);
  });
});

describe('Lot 41d — Unification 100 % Liquid Glass, réfraction studio-glass-v1 & contraste WCAG AA', () => {
  it('partage un filtre blur(20px) saturate(1.8), la bordure spéculaire et les règles modales/cartes unifiées', () => {
    const tokens = readSrc('tokens.css');
    const liquid = readSrc('liquid-glass.css');
    const overlays = readSrc('canvas-overlays.css');
    const immersive = readSrc('immersive.css');
    const studioGlass = readSrc('studio-glass.ts');

    expect(tokens).toContain('--glass-filter: blur(20px) saturate(1.8);');
    expect(tokens).toContain('inset 0 1px 0 rgba(255, 255, 255, 0.55)');
    expect(tokens).toContain('inset 0 -1px 0 rgba(255, 255, 255, 0.12)');
    expect(overlays).toContain('var(--glass-filter)');

    // Toutes les modales et cartes flottantes passent au langage Liquid Glass unifié.
    for (const selector of [
      'dialog.tutorial-dialog',
      'dialog.command-palette',
      'dialog.look-library',
      'dialog.reset-dialog',
      'dialog.comparison-dialog',
      'dialog.lighting-guide',
      'dialog.brush-dialog',
      '.welcome-card',
      '.shooting-card',
      '.mix-palette-card',
      '.atelier-fx-card',
      '.challenge-card',
      '.export-options',
      '.history-timeline',
    ]) {
      expect(liquid, selector).toContain(selector);
    }

    // Mode opaque `.solid-ui` neutralise backdrop-filter ; `prefers-reduced-transparency: reduce` l'impose, sauf
    // choix explicite du verre liquide dans le studio (glass-choice-v1) ; le contraste renforcé reste opaque en CSS.
    expect(shouldUseSolidUi('glass', false)).toBe(false);
    expect(shouldUseSolidUi('solid', false)).toBe(true);
    expect(shouldUseSolidUi('glass', true)).toBe(false);
    expect(shouldUseSolidUi('glass', true, true)).toBe(false);
    expect(shouldUseSolidUi('solid', true, true)).toBe(true);
    expect(liquid).toContain('.app-shell.solid-ui');
    expect(liquid).toContain('prefers-contrast: more');

    // Correction lint studio-glass.ts:112 + synchronisation exacte des sélecteurs WebGPU.
    expect(studioGlass).toContain(".endsWith(', 0)')");
    expect(studioGlass).not.toMatch(/\/, 0\\\)\$\//);
    expect(studioGlass).toContain("'.zen-exit-button'");
    expect(studioGlass).toContain("'.mobile-more-menu'");
    expect(immersive).toContain('.zen-exit-button');
    expect(immersive).toContain('.mobile-more-menu');
  });

  it('garantit un contraste WCAG AA >= 4,5:1 sur le verre clair, le verre réfracté et le verre fumé', () => {
    const stageBg: [number, number, number] = [0xe7, 0xe7, 0xe3];
    const darkHairBg: [number, number, number] = [0x24, 0x1c, 0x1a];

    // Verre clair standard (76 % sur fond studio et sur cheveux foncés) et réfracté (72 % sur fond sombre).
    const lightOnStage = blendOver([252, 249, 246], 0.76, stageBg);
    const lightOnDark = blendOver([252, 249, 246], 0.76, darkHairBg);
    const refractOnDark = blendOver([253, 249, 246], 0.72, darkHairBg);

    const inkPrimary: [number, number, number] = [0x22, 0x1d, 0x21];
    const inkSecondary: [number, number, number] = [0x3f, 0x39, 0x3d];
    const accent: [number, number, number] = [0x72, 0x2d, 0x45];

    for (const bg of [lightOnStage, lightOnDark, refractOnDark]) {
      expect(contrastRatio(inkPrimary, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(inkSecondary, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, bg)).toBeGreaterThanOrEqual(4.5);
    }

    // Verre fumé harmonisé (80 % sur fond studio clair) + état actif rose porcelaine `#f5e4ea` / `#221b20`.
    const smokedOnStage = blendOver([28, 23, 27], 0.8, stageBg);
    const smokedPrimary: [number, number, number] = [0xf8, 0xf4, 0xf6];
    const smokedSecondary = blendOver(smokedPrimary, 0.86, smokedOnStage);
    expect(contrastRatio(smokedPrimary, smokedOnStage)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(smokedSecondary, smokedOnStage)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio([0x22, 0x1b, 0x20], [0xf5, 0xe4, 0xea])).toBeGreaterThanOrEqual(10.0);
  });
});

describe('Lot 41d — Mode Zen (H), parité Desktop + Mobile & retour de focus', () => {
  it('implémente le Mode Zen (H) avec sortie discrète opacité 0,55 -> 1 et raccourci H/Escape', () => {
    const app = readSrc('App.tsx');
    const liquid = readSrc('liquid-glass.css');
    const chrome = readSrc('ImmersiveChrome.tsx');

    expect(shortcutAction({ key: 'h', code: '', metaKey: false, ctrlKey: false, altKey: false })).toEqual({
      type: 'mirror',
    });
    expect(app).toContain('zen-exit-button');
    expect(app).toContain('Afficher les outils (H)');
    expect(app).toContain("className={`app-shell${zenMode ? ' is-zen' : ''}");
    // Bilan UX du 8 décembre (passe 3) : sur bureau, Mode Zen et Commandes passent dans le menu « … » de la barre haute.
    expect(chrome).toContain('desk-more-toggle');
    expect(chrome).toContain('Mode Zen · aperçu pur');
    expect(chrome).toContain('Commandes du studio');
    expect(liquid).toContain('.app-shell.is-zen');
    expect(liquid).toContain('opacity: 0.55;');
    expect(liquid).toContain('.zen-exit-button:hover,\n.zen-exit-button:focus-visible');
  });

  it('complète MobileMoreMenu (Yeux forcés, Graphismes/FPS, Éclairage, FX, Palette, Zen) et corrige le focus Photo/Caméra', () => {
    const mobileMore = readSrc('MobileMoreMenu.tsx');
    const app = readSrc('App.tsx');
    const dials = readSrc('RenderDials.tsx');

    // Nouvelles entrées du menu Plus mobile.
    expect(mobileMore).toContain('Yeux forcés');
    expect(mobileMore).toContain("'Auto'");
    expect(mobileMore).toContain("'Ouverts'");
    expect(mobileMore).toContain("'Fermés'");
    expect(mobileMore).toContain('<GraphicsStatus');
    expect(mobileMore).toContain("'Éclairage'");
    expect(mobileMore).toContain("'Atelier FX'");
    expect(mobileMore).toContain("'Palette Dos de la main'");
    expect(mobileMore).toContain("'Mode Zen · Aperçu pur'");
    expect(mobileMore).toContain("'Interface opaque'");
    expect(mobileMore).toContain("'Commandes (⌘K)'");

    // Retour de focus vers le bouton `…` sur mobile après fermeture de Photo ou Caméra.
    expect(app).toContain('mobileMoreButton');
    expect(app).toContain('const focusTryOnTrigger');
    expect(app).toContain('mobile ? mobileMoreButton.current : tryOnButton.current');

    // Bascule Interface opaque également exposée dans DialKit (Graphismes) et ⌘K.
    expect(dials).toContain("solidUi: 'Graphismes.Interface opaque'");
    expect(app).toContain('Interface · Verre liquide');
    expect(app).toContain('Interface · Opaque');
  });
});
