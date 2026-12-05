//! Tokens visuels « Liquid Glass » inspirés de `Fluid-simulation` / Sillage,
//! avec bascule vers le mode opaque (`.solid-ui`).

use gpui_kit::{Rgba, rgba};

/// Hauteur fixe de la TitleBar custom Sillage / Native Shell (en points logiques).
pub const TITLEBAR_HEIGHT_PX: f32 = 34.0;

/// Mode de rendu des surfaces d'interface (verre liquide avec vibrancy vs opaque `.solid-ui`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum SurfaceMode {
    #[default]
    LiquidGlass,
    Opaque,
}

impl SurfaceMode {
    #[must_use]
    pub fn toggle(self) -> Self {
        match self {
            Self::LiquidGlass => Self::Opaque,
            Self::Opaque => Self::LiquidGlass,
        }
    }

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::LiquidGlass => "Verre liquide",
            Self::Opaque => "Opaque",
        }
    }

    #[must_use]
    pub fn is_glass(self) -> bool {
        matches!(self, Self::LiquidGlass)
    }
}

/// Constantes hexadécimales RGBA (0xRRGGBBAA) issues des tokens de référence.
pub mod hex {
    /// Fond fenêtre `#06080c`.
    pub const WINDOW_BG: u32 = 0x0608_0cff;
    /// TitleBar Vibrancy `#0b0d1238`.
    pub const TITLEBAR_GLASS: u32 = 0x0b0d_1238;
    /// TitleBar opaque `#0b0d12`.
    pub const TITLEBAR_OPAQUE: u32 = 0x0b0d_12ff;
    /// Bordure TitleBar `#ffffff1c`.
    pub const TITLEBAR_BORDER: u32 = 0xffff_ff1c;

    /// Surface dock / boutons en mode verre `#10121a6b` (42 %).
    pub const DOCK_GLASS: u32 = 0x1012_1a6b;
    /// Panneau gauche options graphiques en mode verre `#0d0e14b3` (70 %).
    pub const PANEL_GLASS: u32 = 0x0d0e_14b3;
    /// Menu contextuel clic droit en mode verre `#0d0e14c4` (77 %).
    pub const CONTEXT_MENU_GLASS: u32 = 0x0d0e_14c4;
    /// Surface opaque `.solid-ui` `#16171d`.
    /// Fond d'îlot en verre liquide : quasi transparent, la teinte vient de `studio-glass-v1`.
    pub const ISLAND_GLASS: u32 = 0x0a0c_1218;
    pub const SOLID_SURFACE: u32 = 0x1617_1dff;

    /// Bordure verre `#ffffff2b`.
    pub const GLASS_BORDER: u32 = 0xffff_ff2b;
    /// Bordure subtile interne `#ffffff18`.
    pub const SUBTLE_DIVIDER: u32 = 0xffff_ff18;
    /// Survol léger des boutons verre `#ffffff16`.
    pub const HOVER_FILL: u32 = 0xffff_ff16;
    /// Fond de puce inactive `#ffffff0f`.
    pub const CHIP_INACTIVE: u32 = 0xffff_ff0f;

    /// Texte principal `#f7f5f0`.
    pub const TEXT_PRIMARY: u32 = 0xf7f5_f0ff;
    /// Texte secondaire `#b6b7b9`.
    pub const TEXT_SECONDARY: u32 = 0xb6b7_b9ff;
    /// Actif ivoire `#e7e8d8`.
    pub const ACTIVE_IVORY: u32 = 0xe7e8_d8ff;
    /// Texte sur actif ivoire `#16171b`.
    pub const ACTIVE_TEXT: u32 = 0x1617_1bff;
    /// Anneau de focus `#fff3a7`.
    pub const FOCUS_RING: u32 = 0xfff3_a7ff;
}

/// Palette résolue selon le [`SurfaceMode`] actif.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LiquidGlassPalette {
    pub mode: SurfaceMode,
    pub window_bg_hex: u32,
    pub titlebar_bg_hex: u32,
    pub titlebar_border_hex: u32,
    pub dock_bg_hex: u32,
    pub panel_bg_hex: u32,
    pub context_menu_bg_hex: u32,
    pub border_hex: u32,
    pub divider_hex: u32,
    pub hover_bg_hex: u32,
    pub chip_bg_hex: u32,
    pub text_primary_hex: u32,
    pub text_secondary_hex: u32,
    pub active_bg_hex: u32,
    pub active_text_hex: u32,
    pub focus_ring_hex: u32,
}

impl LiquidGlassPalette {
    #[must_use]
    pub const fn for_mode(mode: SurfaceMode) -> Self {
        match mode {
            SurfaceMode::LiquidGlass => Self {
                mode,
                window_bg_hex: hex::WINDOW_BG,
                titlebar_bg_hex: hex::TITLEBAR_GLASS,
                titlebar_border_hex: hex::TITLEBAR_BORDER,
                dock_bg_hex: hex::DOCK_GLASS,
                panel_bg_hex: hex::PANEL_GLASS,
                context_menu_bg_hex: hex::CONTEXT_MENU_GLASS,
                border_hex: hex::GLASS_BORDER,
                divider_hex: hex::SUBTLE_DIVIDER,
                hover_bg_hex: hex::HOVER_FILL,
                chip_bg_hex: hex::CHIP_INACTIVE,
                text_primary_hex: hex::TEXT_PRIMARY,
                text_secondary_hex: hex::TEXT_SECONDARY,
                active_bg_hex: hex::ACTIVE_IVORY,
                active_text_hex: hex::ACTIVE_TEXT,
                focus_ring_hex: hex::FOCUS_RING,
            },
            SurfaceMode::Opaque => Self {
                mode,
                window_bg_hex: hex::WINDOW_BG,
                titlebar_bg_hex: hex::TITLEBAR_OPAQUE,
                titlebar_border_hex: hex::TITLEBAR_BORDER,
                dock_bg_hex: hex::SOLID_SURFACE,
                panel_bg_hex: hex::SOLID_SURFACE,
                context_menu_bg_hex: hex::SOLID_SURFACE,
                border_hex: hex::GLASS_BORDER,
                divider_hex: hex::SUBTLE_DIVIDER,
                hover_bg_hex: hex::HOVER_FILL,
                chip_bg_hex: hex::CHIP_INACTIVE,
                text_primary_hex: hex::TEXT_PRIMARY,
                text_secondary_hex: hex::TEXT_SECONDARY,
                active_bg_hex: hex::ACTIVE_IVORY,
                active_text_hex: hex::ACTIVE_TEXT,
                focus_ring_hex: hex::FOCUS_RING,
            },
        }
    }

    #[must_use]
    pub fn window_bg(&self) -> Rgba {
        rgba(self.window_bg_hex)
    }

    #[must_use]
    pub fn titlebar_bg(&self) -> Rgba {
        rgba(self.titlebar_bg_hex)
    }

    #[must_use]
    pub fn titlebar_border(&self) -> Rgba {
        rgba(self.titlebar_border_hex)
    }

    #[must_use]
    pub fn dock_bg(&self) -> Rgba {
        rgba(self.dock_bg_hex)
    }

    #[must_use]
    pub fn panel_bg(&self) -> Rgba {
        rgba(self.panel_bg_hex)
    }

    #[must_use]
    pub fn context_menu_bg(&self) -> Rgba {
        rgba(self.context_menu_bg_hex)
    }

    /// Fond des îlots flottants (Lot 40d) : quasi transparent en verre liquide (la réfraction
    /// est composée sous l'îlot sur GPU), surface pleine en mode Opaque.
    #[must_use]
    pub fn island_bg(&self) -> Rgba {
        rgba(if self.mode.is_glass() {
            hex::ISLAND_GLASS
        } else {
            hex::SOLID_SURFACE
        })
    }

    #[must_use]
    pub fn border(&self) -> Rgba {
        rgba(self.border_hex)
    }

    #[must_use]
    pub fn divider(&self) -> Rgba {
        rgba(self.divider_hex)
    }

    #[must_use]
    pub fn hover_bg(&self) -> Rgba {
        rgba(self.hover_bg_hex)
    }

    #[must_use]
    pub fn chip_bg(&self) -> Rgba {
        rgba(self.chip_bg_hex)
    }

    #[must_use]
    pub fn text_primary(&self) -> Rgba {
        rgba(self.text_primary_hex)
    }

    #[must_use]
    pub fn text_secondary(&self) -> Rgba {
        rgba(self.text_secondary_hex)
    }

    #[must_use]
    pub fn active_bg(&self) -> Rgba {
        rgba(self.active_bg_hex)
    }

    #[must_use]
    pub fn active_text(&self) -> Rgba {
        rgba(self.active_text_hex)
    }

    #[must_use]
    pub fn focus_ring(&self) -> Rgba {
        rgba(self.focus_ring_hex)
    }

    /// Couleur de fond linéaire normalisée pour la passe `wgpu` (`#06080c`).
    #[must_use]
    pub fn viewport_clear_color(&self) -> [f64; 4] {
        [6.0 / 255.0, 8.0 / 255.0, 12.0 / 255.0, 1.0]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liquid_glass_tokens_match_sillage_spec() {
        let glass = LiquidGlassPalette::for_mode(SurfaceMode::LiquidGlass);
        assert_eq!(glass.window_bg_hex, 0x0608_0cff);
        assert_eq!(glass.titlebar_bg_hex, 0x0b0d_1238);
        assert_eq!(glass.titlebar_border_hex, 0xffff_ff1c);
        assert_eq!(glass.dock_bg_hex, 0x1012_1a6b);
        assert_eq!(glass.panel_bg_hex, 0x0d0e_14b3);
        assert_eq!(glass.context_menu_bg_hex, 0x0d0e_14c4);
        assert_eq!(glass.border_hex, 0xffff_ff2b);
        assert_eq!(glass.text_primary_hex, 0xf7f5_f0ff);
        assert_eq!(glass.text_secondary_hex, 0xb6b7_b9ff);
        assert_eq!(glass.active_bg_hex, 0xe7e8_d8ff);
        assert_eq!(glass.active_text_hex, 0x1617_1bff);
        assert_eq!(glass.focus_ring_hex, 0xfff3_a7ff);
        assert!((TITLEBAR_HEIGHT_PX - 34.0).abs() < f32::EPSILON);
    }

    #[test]
    fn opaque_mode_switches_to_solid_ui_surfaces() {
        let solid = LiquidGlassPalette::for_mode(SurfaceMode::Opaque);
        assert_eq!(solid.titlebar_bg_hex, 0x0b0d_12ff);
        assert_eq!(solid.dock_bg_hex, 0x1617_1dff);
        assert_eq!(solid.panel_bg_hex, 0x1617_1dff);
        assert_eq!(solid.context_menu_bg_hex, 0x1617_1dff);
        assert_eq!(solid.active_bg_hex, 0xe7e8_d8ff);
        assert_eq!(solid.active_text_hex, 0x1617_1bff);
        assert_eq!(SurfaceMode::LiquidGlass.toggle(), SurfaceMode::Opaque);
        assert_eq!(SurfaceMode::Opaque.toggle(), SurfaceMode::LiquidGlass);
    }
}
