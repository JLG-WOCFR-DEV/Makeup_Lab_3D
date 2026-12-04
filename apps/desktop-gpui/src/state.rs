//! État synchronisé du studio natif : réglages de rendu, outils pinceaux,
//! sections repliables du panneau gauche et menu contextuel clic droit façon Photoshop.

use makeup_render::ToneMappingMode;

use crate::theme::{LiquidGlassPalette, SurfaceMode, TITLEBAR_HEIGHT_PX};

/// Dimensions par défaut de la carte contextuelle clic droit pinceau.
pub const CONTEXT_MENU_WIDTH_PX: f32 = 244.0;
pub const CONTEXT_MENU_HEIGHT_PX: f32 = 286.0;
pub const CONTEXT_MENU_MARGIN_PX: f32 = 12.0;

/// Presets d'éclairage synchronisés avec `SkinRenderParams`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum LightingPreset {
    #[default]
    StudioNeutral,
    Daylight5600K,
    DressingRoom3200K,
    EditorialHighKey,
}

impl LightingPreset {
    pub const ALL: [Self; 4] = [
        Self::StudioNeutral,
        Self::Daylight5600K,
        Self::DressingRoom3200K,
        Self::EditorialHighKey,
    ];

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::StudioNeutral => "Studio neutre",
            Self::Daylight5600K => "Jour 5600 K",
            Self::DressingRoom3200K => "Loge 3200 K",
            Self::EditorialHighKey => "Éditorial",
        }
    }

    #[must_use]
    pub fn next(self) -> Self {
        match self {
            Self::StudioNeutral => Self::Daylight5600K,
            Self::Daylight5600K => Self::DressingRoom3200K,
            Self::DressingRoom3200K => Self::EditorialHighKey,
            Self::EditorialHighKey => Self::StudioNeutral,
        }
    }
}

/// Opérateur de tonemapping côté interface (mappé 1:1 vers `makeup_render::ToneMappingMode`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ToneMappingChoice {
    #[default]
    Neutral,
    AgX,
}

impl ToneMappingChoice {
    #[must_use]
    pub fn toggle(self) -> Self {
        match self {
            Self::Neutral => Self::AgX,
            Self::AgX => Self::Neutral,
        }
    }

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Neutral => "Neutral",
            Self::AgX => "AgX",
        }
    }

    #[must_use]
    pub fn to_render_mode(self) -> ToneMappingMode {
        match self {
            Self::Neutral => ToneMappingMode::Neutral,
            Self::AgX => ToneMappingMode::AgX,
        }
    }
}

/// Outil de pinceau actif dans le dock vertical et le menu contextuel clic droit.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum BrushTool {
    #[default]
    Deposit,
    Blend,
    Erase,
}

impl BrushTool {
    #[must_use]
    pub fn dock_label(self) -> &'static str {
        match self {
            Self::Deposit => "Pinceau",
            Self::Blend => "Estompeur",
            Self::Erase => "Gomme",
        }
    }

    #[must_use]
    pub fn action_label(self) -> &'static str {
        match self {
            Self::Deposit => "Déposer",
            Self::Blend => "Estomper",
            Self::Erase => "Gommer",
        }
    }

    #[must_use]
    pub fn short_glyph(self) -> &'static str {
        match self {
            Self::Deposit => "P",
            Self::Blend => "E",
            Self::Erase => "G",
        }
    }
}

/// Sections repliables du panneau gauche « Options graphiques ».
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GraphicsSection {
    SkinPbr,
    LightingTone,
    LivingFaceSalon,
    Performance,
}

/// État d'ouverture des quatre sections repliables du panneau gauche.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SectionToggles {
    pub skin_pbr: bool,
    pub lighting_tone: bool,
    pub living_face_salon: bool,
    pub performance: bool,
}

impl Default for SectionToggles {
    fn default() -> Self {
        Self {
            skin_pbr: true,
            lighting_tone: true,
            living_face_salon: false,
            performance: true,
        }
    }
}

impl SectionToggles {
    #[must_use]
    pub fn is_open(&self, section: GraphicsSection) -> bool {
        match section {
            GraphicsSection::SkinPbr => self.skin_pbr,
            GraphicsSection::LightingTone => self.lighting_tone,
            GraphicsSection::LivingFaceSalon => self.living_face_salon,
            GraphicsSection::Performance => self.performance,
        }
    }

    pub fn toggle(&mut self, section: GraphicsSection) {
        match section {
            GraphicsSection::SkinPbr => self.skin_pbr = !self.skin_pbr,
            GraphicsSection::LightingTone => self.lighting_tone = !self.lighting_tone,
            GraphicsSection::LivingFaceSalon => self.living_face_salon = !self.living_face_salon,
            GraphicsSection::Performance => self.performance = !self.performance,
        }
    }
}

/// Réglages de rendu synchronisés avec `makeup-render` (indépendants du look).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RenderSettings {
    pub lighting: LightingPreset,
    pub skin_details: bool,
    pub sebum_level: f32,
    pub lip_folds: bool,
    pub tone_mapping: ToneMappingChoice,
    pub living_face: bool,
    pub dressing_mirror: bool,
    pub surface_mode: SurfaceMode,
    pub target_fps_120: bool,
    pub render_resolution: u32,
}

impl Default for RenderSettings {
    fn default() -> Self {
        Self {
            lighting: LightingPreset::StudioNeutral,
            skin_details: true,
            sebum_level: 0.35,
            lip_folds: true,
            tone_mapping: ToneMappingChoice::AgX,
            living_face: true,
            dressing_mirror: false,
            surface_mode: SurfaceMode::LiquidGlass,
            target_fps_120: true,
            render_resolution: 512,
        }
    }
}

impl RenderSettings {
    pub fn step_sebum(&mut self, delta: f32) {
        self.sebum_level = ((self.sebum_level + delta) * 100.0).round() / 100.0;
        self.sebum_level = self.sebum_level.clamp(0.0, 1.0);
    }

    pub fn cycle_resolution(&mut self) {
        self.render_resolution = match self.render_resolution {
            512 => 768,
            768 => 1024,
            _ => 512,
        };
    }
}

/// Réglages de l'outil pinceau actif.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BrushSettings {
    pub tool: BrushTool,
    pub radius_px: f32,
    pub opacity: f32,
    pub symmetry: bool,
    pub reserve: f32,
    pub stroke_count: u32,
}

impl Default for BrushSettings {
    fn default() -> Self {
        Self {
            tool: BrushTool::Deposit,
            radius_px: 36.0,
            opacity: 0.80,
            symmetry: true,
            reserve: 1.0,
            stroke_count: 2,
        }
    }
}

impl BrushSettings {
    pub const MIN_RADIUS_PX: f32 = 8.0;
    pub const MAX_RADIUS_PX: f32 = 120.0;
    pub const MIN_OPACITY: f32 = 0.10;
    pub const MAX_OPACITY: f32 = 1.00;

    pub fn step_radius(&mut self, delta_px: f32) {
        self.radius_px =
            (self.radius_px + delta_px).clamp(Self::MIN_RADIUS_PX, Self::MAX_RADIUS_PX);
    }

    pub fn step_opacity(&mut self, delta: f32) {
        let next = ((self.opacity + delta) * 100.0).round() / 100.0;
        self.opacity = next.clamp(Self::MIN_OPACITY, Self::MAX_OPACITY);
    }

    /// Convertit le rayon UI en rayon UV normalisé pour `makeup_render::BrushStampParams`.
    #[must_use]
    pub fn radius_uv(&self) -> f32 {
        (self.radius_px / 512.0).clamp(0.015, 0.24)
    }

    pub fn reload(&mut self) {
        self.reserve = 1.0;
    }

    pub fn consume_stamp(&mut self) {
        if self.tool == BrushTool::Deposit {
            self.reserve = (self.reserve - 0.06).max(0.05);
        }
        self.stroke_count = self.stroke_count.saturating_add(1);
    }

    pub fn undo(&mut self) -> bool {
        if self.stroke_count > 0 {
            self.stroke_count -= 1;
            true
        } else {
            false
        }
    }
}

/// État de la carte flottante contextuelle ouverte par clic droit sur le viewport.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct BrushContextMenu {
    pub open: bool,
    pub anchor_x: f32,
    pub anchor_y: f32,
}

impl BrushContextMenu {
    /// Ouvre le menu contextuel ancré au clic tout en restant strictement dans la fenêtre.
    pub fn open_at(&mut self, click_x: f32, click_y: f32, window_w: f32, window_h: f32) {
        let (x, y) = clamp_context_menu_position(
            click_x,
            click_y,
            window_w,
            window_h,
            CONTEXT_MENU_WIDTH_PX,
            CONTEXT_MENU_HEIGHT_PX,
        );
        self.anchor_x = x;
        self.anchor_y = y;
        self.open = true;
    }

    pub fn close(&mut self) {
        self.open = false;
    }
}

/// Recale la position `(click_x, click_y)` d'un menu flottant dans la zone visible sous la TitleBar.
#[must_use]
pub fn clamp_context_menu_position(
    click_x: f32,
    click_y: f32,
    window_w: f32,
    window_h: f32,
    menu_w: f32,
    menu_h: f32,
) -> (f32, f32) {
    let min_x = CONTEXT_MENU_MARGIN_PX;
    let min_y = TITLEBAR_HEIGHT_PX + CONTEXT_MENU_MARGIN_PX;
    let max_x = (window_w - menu_w - CONTEXT_MENU_MARGIN_PX).max(min_x);
    let max_y = (window_h - menu_h - CONTEXT_MENU_MARGIN_PX).max(min_y);
    let x = if click_x.is_finite() {
        click_x.clamp(min_x, max_x)
    } else {
        min_x
    };
    let y = if click_y.is_finite() {
        click_y.clamp(min_y, max_y)
    } else {
        min_y
    };
    (x, y)
}

/// État racine du studio natif Desktop GPUI.
#[derive(Clone, Debug, PartialEq)]
pub struct StudioState {
    pub render: RenderSettings,
    pub brush: BrushSettings,
    pub context_menu: BrushContextMenu,
    pub left_panel_open: bool,
    pub sections: SectionToggles,
    pub status_line: String,
}

impl Default for StudioState {
    fn default() -> Self {
        Self {
            render: RenderSettings::default(),
            brush: BrushSettings::default(),
            context_menu: BrushContextMenu::default(),
            left_panel_open: true,
            sections: SectionToggles::default(),
            status_line: "Prêt · Metal wgpu 30.0.1".to_owned(),
        }
    }
}

impl StudioState {
    #[must_use]
    pub fn palette(&self) -> LiquidGlassPalette {
        LiquidGlassPalette::for_mode(self.render.surface_mode)
    }

    pub fn set_tool(&mut self, tool: BrushTool) {
        self.brush.tool = tool;
        self.status_line = format!("Outil actif : {}", tool.dock_label());
    }

    pub fn step_radius(&mut self, delta_px: f32) {
        self.brush.step_radius(delta_px);
        self.status_line = format!("Taille pinceau : {:.0} px", self.brush.radius_px);
    }

    pub fn step_opacity(&mut self, delta: f32) {
        self.brush.step_opacity(delta);
        self.status_line = format!("Opacité : {:.0} %", self.brush.opacity * 100.0);
    }

    pub fn toggle_symmetry(&mut self) {
        self.brush.symmetry = !self.brush.symmetry;
        self.status_line = if self.brush.symmetry {
            "Symétrie faciale activée".to_owned()
        } else {
            "Symétrie faciale désactivée".to_owned()
        };
    }

    pub fn reload_brush(&mut self) {
        self.brush.reload();
        self.status_line = "Réserve pinceau rechargée à 100 %".to_owned();
    }

    pub fn undo_stroke(&mut self) -> bool {
        let undone = self.brush.undo();
        self.status_line = if undone {
            format!("Geste annulé ({} restants)", self.brush.stroke_count)
        } else {
            "Aucun geste à annuler".to_owned()
        };
        undone
    }

    pub fn toggle_mirror(&mut self) {
        self.render.dressing_mirror = !self.render.dressing_mirror;
        self.status_line = if self.render.dressing_mirror {
            "Mode Miroir de loge activé".to_owned()
        } else {
            "Mode Studio complet".to_owned()
        };
    }

    pub fn toggle_surface_mode(&mut self) {
        self.render.surface_mode = self.render.surface_mode.toggle();
        self.status_line = format!("Interface : {}", self.render.surface_mode.label());
    }

    pub fn toggle_left_panel(&mut self) {
        self.left_panel_open = !self.left_panel_open;
    }

    pub fn toggle_section(&mut self, section: GraphicsSection) {
        self.sections.toggle(section);
    }

    pub fn open_context_menu(&mut self, click_x: f32, click_y: f32, window_w: f32, window_h: f32) {
        self.context_menu
            .open_at(click_x, click_y, window_w, window_h);
    }

    pub fn close_context_menu(&mut self) {
        self.context_menu.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn context_menu_clamps_to_viewport_edges_and_titlebar() {
        // Clic au centre : position conservée telle quelle.
        let (x, y) = clamp_context_menu_position(420.0, 260.0, 1280.0, 800.0, 244.0, 286.0);
        assert!((x - 420.0).abs() < 0.001);
        assert!((y - 260.0).abs() < 0.001);

        // Clic dans la TitleBar / hors bord gauche : ramené sous 34 + 12 px.
        let (x, y) = clamp_context_menu_position(-20.0, 8.0, 1280.0, 800.0, 244.0, 286.0);
        assert!((x - 12.0).abs() < 0.001);
        assert!((y - 46.0).abs() < 0.001);

        // Clic en bas à droite : ne déborde pas de la fenêtre.
        let (x, y) = clamp_context_menu_position(1275.0, 795.0, 1280.0, 800.0, 244.0, 286.0);
        assert!((x - (1280.0 - 244.0 - 12.0)).abs() < 0.001);
        assert!((y - (800.0 - 286.0 - 12.0)).abs() < 0.001);

        // Fenêtre minuscule : ne panique jamais et respecte les bornes minimales.
        let (x, y) = clamp_context_menu_position(500.0, 500.0, 180.0, 180.0, 244.0, 286.0);
        assert!((x - 12.0).abs() < 0.001);
        assert!((y - 46.0).abs() < 0.001);
    }

    #[test]
    fn studio_state_brush_and_render_controls_stay_bounded() {
        let mut state = StudioState::default();
        assert_eq!(state.brush.tool, BrushTool::Deposit);
        assert_eq!(state.render.surface_mode, SurfaceMode::LiquidGlass);
        assert_eq!(state.render.tone_mapping, ToneMappingChoice::AgX);

        state.set_tool(BrushTool::Blend);
        assert_eq!(state.brush.tool, BrushTool::Blend);

        state.step_radius(500.0);
        assert!((state.brush.radius_px - BrushSettings::MAX_RADIUS_PX).abs() < 0.001);
        state.step_radius(-999.0);
        assert!((state.brush.radius_px - BrushSettings::MIN_RADIUS_PX).abs() < 0.001);

        state.step_opacity(2.0);
        assert!((state.brush.opacity - 1.0).abs() < 0.001);
        state.step_opacity(-2.0);
        assert!((state.brush.opacity - 0.1).abs() < 0.001);

        state.brush.reserve = 0.25;
        state.reload_brush();
        assert!((state.brush.reserve - 1.0).abs() < 0.001);

        assert!(state.undo_stroke());
        assert_eq!(state.brush.stroke_count, 1);

        state.toggle_mirror();
        assert!(state.render.dressing_mirror);
        state.toggle_surface_mode();
        assert_eq!(state.render.surface_mode, SurfaceMode::Opaque);

        state.open_context_menu(1200.0, 780.0, 1280.0, 800.0);
        assert!(state.context_menu.open);
        assert!(state.context_menu.anchor_x + CONTEXT_MENU_WIDTH_PX <= 1280.0);
        assert!(state.context_menu.anchor_y + CONTEXT_MENU_HEIGHT_PX <= 800.0);
        state.close_context_menu();
        assert!(!state.context_menu.open);
    }
}
