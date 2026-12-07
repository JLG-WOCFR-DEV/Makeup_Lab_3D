//! État synchronisé du studio natif : réglages de rendu & matériaux Lot 38b,
//! caméra orbitale, détection clic droit bref Photoshop vs orbite,
//! outils pinceaux, sections repliables du panneau gauche et menu contextuel.

use makeup_render::{
    EyeColorPreset, HairTintPreset, JewelryGemPreset, JewelryMetalPreset, ToneMappingMode,
};

use crate::theme::{LiquidGlassPalette, SurfaceMode, TITLEBAR_HEIGHT_PX};

/// Dimensions par défaut de la carte contextuelle clic droit pinceau.
pub const CONTEXT_MENU_WIDTH_PX: f32 = 248.0;
pub const CONTEXT_MENU_HEIGHT_PX: f32 = 304.0;
pub const CONTEXT_MENU_MARGIN_PX: f32 = 12.0;

/// Seuil de déplacement (px) distinguant un clic droit bref d'un glisser orbital.
pub const RIGHT_CLICK_BRIEF_MAX_PX: f32 = 5.0;
/// Seuil de durée (ms) distinguant un clic droit bref d'un maintien orbital.
pub const RIGHT_CLICK_BRIEF_MAX_MS: u64 = 350;

/// Presets d'éclairage synchronisés avec `SkinRenderParams` et `StudioCameraUniform`.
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

/// Couleur d'iris sélectionnable indépendamment pour l'œil gauche (`+X`) et l'œil droit (`-X`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum EyeColorChoice {
    #[default]
    Native,
    Blue,
    Green,
    Hazel,
    Brown,
    Grey,
}

impl EyeColorChoice {
    pub const ALL: [Self; 6] = [
        Self::Native,
        Self::Blue,
        Self::Green,
        Self::Hazel,
        Self::Brown,
        Self::Grey,
    ];

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Native => "Natif",
            Self::Blue => "Bleu",
            Self::Green => "Vert",
            Self::Hazel => "Noisette",
            Self::Brown => "Brun",
            Self::Grey => "Gris",
        }
    }

    #[must_use]
    pub fn next(self) -> Self {
        match self {
            Self::Native => Self::Blue,
            Self::Blue => Self::Green,
            Self::Green => Self::Hazel,
            Self::Hazel => Self::Brown,
            Self::Brown => Self::Grey,
            Self::Grey => Self::Native,
        }
    }

    #[must_use]
    pub fn to_preset(self) -> EyeColorPreset {
        match self {
            Self::Native => EyeColorPreset::Native,
            Self::Blue => EyeColorPreset::Blue,
            Self::Green => EyeColorPreset::Green,
            Self::Hazel => EyeColorPreset::Hazel,
            Self::Brown => EyeColorPreset::Brown,
            Self::Grey => EyeColorPreset::Grey,
        }
    }
}

/// Mode de rendu capillaire : cartes Epic ou vraies mèches 3D SAFE-Hair (Lot 42a).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum HairRenderMode {
    #[default]
    Cards,
    Strands,
}

impl HairRenderMode {
    pub const ALL: [Self; 2] = [Self::Cards, Self::Strands];

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Cards => "Hair Cards (Epic)",
            Self::Strands => "Mèches 3D (SAFE-Hair)",
        }
    }

    #[must_use]
    pub fn toggle(self) -> Self {
        match self {
            Self::Cards => Self::Strands,
            Self::Strands => Self::Cards,
        }
    }
}

/// Teinte mélanique de coiffure mappée 1:1 vers `HairTintPreset`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum HairTintChoice {
    #[default]
    Brown,
    Black,
    Chestnut,
    Auburn,
    Blond,
}

impl HairTintChoice {
    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Brown => "Châtain",
            Self::Black => "Noir",
            Self::Chestnut => "Marron",
            Self::Auburn => "Auburn",
            Self::Blond => "Blond",
        }
    }

    #[must_use]
    pub fn next(self) -> Self {
        match self {
            Self::Brown => Self::Black,
            Self::Black => Self::Chestnut,
            Self::Chestnut => Self::Auburn,
            Self::Auburn => Self::Blond,
            Self::Blond => Self::Brown,
        }
    }

    #[must_use]
    pub fn to_preset(self) -> HairTintPreset {
        match self {
            Self::Brown => HairTintPreset::Brown,
            Self::Black => HairTintPreset::Black,
            Self::Chestnut => HairTintPreset::Chestnut,
            Self::Auburn => HairTintPreset::Auburn,
            Self::Blond => HairTintPreset::Blond,
        }
    }
}

/// Mode de matériau bijou / strass du panneau gauche (`Or`, `Argent`, `Or rose`, `Diamant`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum JewelryChoice {
    #[default]
    Gold,
    Silver,
    RoseGold,
    Diamond,
}

impl JewelryChoice {
    pub const ALL: [Self; 4] = [Self::Gold, Self::Silver, Self::RoseGold, Self::Diamond];

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Gold => "Or",
            Self::Silver => "Argent",
            Self::RoseGold => "Or rose",
            Self::Diamond => "Diamant",
        }
    }

    #[must_use]
    pub fn as_metal(self) -> Option<JewelryMetalPreset> {
        match self {
            Self::Gold => Some(JewelryMetalPreset::Gold),
            Self::Silver => Some(JewelryMetalPreset::Silver),
            Self::RoseGold => Some(JewelryMetalPreset::RoseGold),
            Self::Diamond => None,
        }
    }

    #[must_use]
    pub fn as_gem(self) -> Option<JewelryGemPreset> {
        match self {
            Self::Diamond => Some(JewelryGemPreset::DiamondStrass),
            _ => None,
        }
    }
}

/// Outil actif (capsule, dock et menu contextuel clic droit).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum BrushTool {
    #[default]
    Deposit,
    Blend,
    Erase,
    /// Rotation : le clic gauche glissé fait orbiter la caméra, aucun dépôt.
    Orbit,
}

impl BrushTool {
    /// Outils de peinture, dans l'ordre de la capsule (la rotation suit).
    pub const PAINT: [Self; 3] = [Self::Deposit, Self::Blend, Self::Erase];
    pub const ALL: [Self; 4] = [Self::Deposit, Self::Blend, Self::Erase, Self::Orbit];

    #[must_use]
    pub fn dock_label(self) -> &'static str {
        match self {
            Self::Deposit => "Pinceau",
            Self::Blend => "Estompeur",
            Self::Erase => "Gomme",
            Self::Orbit => "Rotation",
        }
    }

    #[must_use]
    pub fn action_label(self) -> &'static str {
        match self {
            Self::Deposit => "Déposer",
            Self::Blend => "Estomper",
            Self::Erase => "Gommer",
            Self::Orbit => "Rotation",
        }
    }

    #[must_use]
    pub fn short_glyph(self) -> &'static str {
        match self {
            Self::Deposit => "P",
            Self::Blend => "E",
            Self::Erase => "G",
            Self::Orbit => "↻",
        }
    }

    #[must_use]
    pub fn paints(self) -> bool {
        !matches!(self, Self::Orbit)
    }
}

/// Produit proposé par une étape (sous-ensemble du look de démonstration du renderer).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StepProduct {
    /// Identifiant du produit dans le renderer (`demo_products`).
    pub id: &'static str,
    pub name: &'static str,
    pub finish: &'static str,
    /// Pastille sRGB `0xRRGGBBAA`.
    pub swatch_hex: u32,
}

const COMPLEXION_PRODUCTS: [StepProduct; 1] = [StepProduct {
    id: "desktop-blush-rose",
    name: "Blush rosé",
    finish: "Poudre",
    swatch_hex: 0xec91_a1ff,
}];
const EYE_PRODUCTS: [StepProduct; 1] = [StepProduct {
    id: "desktop-eyeshadow-bronze",
    name: "Fard bronze rosé",
    finish: "Poudre",
    swatch_hex: 0xc994_8cff,
}];
const LIP_PRODUCTS: [StepProduct; 2] = [
    StepProduct {
        id: "desktop-lip-satin",
        name: "Rouge satiné",
        finish: "Satiné",
        swatch_hex: 0xe361_7bff,
    },
    StepProduct {
        id: "desktop-lip-gloss",
        name: "Gloss miroir",
        finish: "Gloss",
        swatch_hex: 0xf4ef_e8ff,
    },
];

/// Étapes du parcours (rail d'étapes et capsule), dans l'ordre d'une maquilleuse.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum StudioStep {
    Face,
    #[default]
    Complexion,
    Eyes,
    Lips,
    Jewelry,
    Render,
}

impl StudioStep {
    pub const ALL: [Self; 6] = [
        Self::Face,
        Self::Complexion,
        Self::Eyes,
        Self::Lips,
        Self::Jewelry,
        Self::Render,
    ];

    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::Face => "Visage",
            Self::Complexion => "Teint",
            Self::Eyes => "Yeux",
            Self::Lips => "Lèvres",
            Self::Jewelry => "Bijoux",
            Self::Render => "Rendu",
        }
    }

    #[must_use]
    pub fn glyph(self) -> &'static str {
        match self {
            Self::Face => "◐",
            Self::Complexion => "●",
            Self::Eyes => "◉",
            Self::Lips => "◡",
            Self::Jewelry => "◇",
            Self::Render => "☀",
        }
    }

    #[must_use]
    pub fn index(self) -> usize {
        Self::ALL.iter().position(|s| *s == self).unwrap_or(0)
    }

    /// Produits proposés ; vide pour les étapes du personnage et du rendu (« Rotation seule »).
    #[must_use]
    pub fn products(self) -> &'static [StepProduct] {
        match self {
            Self::Complexion => &COMPLEXION_PRODUCTS,
            Self::Eyes => &EYE_PRODUCTS,
            Self::Lips => &LIP_PRODUCTS,
            Self::Face | Self::Jewelry | Self::Render => &[],
        }
    }

    #[must_use]
    pub fn paints(self) -> bool {
        !self.products().is_empty()
    }
}

/// Mémoire d'une étape : dernier outil et dernier produit (session, hors look et projet).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StepMemory {
    pub tool: BrushTool,
    pub product: usize,
}

impl StepMemory {
    #[must_use]
    pub fn initial(step: StudioStep) -> Self {
        Self {
            tool: if step.paints() {
                BrushTool::Deposit
            } else {
                BrushTool::Orbit
            },
            product: 0,
        }
    }
}

/// Interaction en cours sur la capsule d'outil (glisser de taille ou appui « ressort »).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum CapsuleDrag {
    /// Appui sur la capsule : le verre s'enfonce et suit le glisser élastiquement.
    Press { start_x: f32, start_y: f32 },
    /// Glisser horizontal sur la taille : règle le rayon du pinceau.
    Size { start_x: f32, start_radius: f32 },
}

/// État de l'habillage plein écran (îlots, plein écran système).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ChromeState {
    /// Reflet de `Window::is_fullscreen()` (plein écran système macOS).
    pub fullscreen: bool,
    pub step_menu_open: bool,
    /// Tiroir d'options épinglé : il ne se replie pas au premier geste sur le visage.
    pub options_pinned: bool,
    pub capsule_drag: Option<CapsuleDrag>,
}

/// Caméra orbitale sphérique centrée sur le visage MetaHuman.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct OrbitCameraState {
    /// Azimut horizontal en radians (`0.0` = de face `+Z`).
    pub azimuth_rad: f32,
    /// Élévation verticale en radians, bornée dans `[-0.85, 0.85]`.
    pub elevation_rad: f32,
    /// Distance caméra ↔ cible, bornée entre gros plan lèvres/yeux (`0.85`) et portrait (`4.20`).
    pub distance: f32,
    /// Point cible de la caméra.
    pub target: [f32; 3],
    /// Champ de vision vertical en degrés.
    pub fov_y_deg: f32,
}

impl Default for OrbitCameraState {
    fn default() -> Self {
        Self {
            azimuth_rad: 0.0,
            elevation_rad: 0.03,
            distance: 2.35,
            target: [0.0, 0.04, 0.0],
            fov_y_deg: 34.0,
        }
    }
}

impl OrbitCameraState {
    pub const MIN_ELEVATION_RAD: f32 = -0.85;
    pub const MAX_ELEVATION_RAD: f32 = 0.85;
    pub const MIN_DISTANCE: f32 = 0.85;
    pub const MAX_DISTANCE: f32 = 4.20;

    /// Fait orbiter la caméra à partir d'un déplacement pointeur en pixels.
    pub fn orbit(&mut self, delta_x_px: f32, delta_y_px: f32) {
        self.azimuth_rad -= delta_x_px * 0.0085;
        self.elevation_rad = (self.elevation_rad + delta_y_px * 0.0070)
            .clamp(Self::MIN_ELEVATION_RAD, Self::MAX_ELEVATION_RAD);
    }

    /// Zoom orbital borné (`delta_y > 0` rapproche en molette naturelle ou inverse selon signe).
    pub fn zoom(&mut self, delta_steps: f32) {
        let factor = (1.0 - delta_steps * 0.10).clamp(0.75, 1.30);
        self.distance = (self.distance * factor).clamp(Self::MIN_DISTANCE, Self::MAX_DISTANCE);
    }

    /// Recadre immédiatement la caméra de face.
    pub fn reset(&mut self) {
        *self = Self::default();
    }

    /// Calcule la position monde de l'œil caméra depuis `(azimuth, elevation, distance)`.
    #[must_use]
    pub fn eye_position(&self) -> [f32; 3] {
        let cos_e = self.elevation_rad.cos();
        let sin_e = self.elevation_rad.sin();
        let sin_a = self.azimuth_rad.sin();
        let cos_a = self.azimuth_rad.cos();
        [
            self.target[0] + self.distance * cos_e * sin_a,
            self.target[1] + self.distance * sin_e,
            self.target[2] + self.distance * cos_e * cos_a,
        ]
    }

    /// Projette un rayon monde `(origin, direction)` depuis des coordonnées NDC `[-1, 1] × [-1, 1]`
    /// (`ndc_x = -1` gauche, `+1` droite ; `ndc_y = +1` haut, `-1` bas), strictement cohérent avec
    /// `StudioCameraUniform::with_camera`.
    #[must_use]
    pub fn ray_from_ndc(&self, ndc_x: f32, ndc_y: f32, aspect: f32) -> ([f32; 3], [f32; 3]) {
        let eye = self.eye_position();
        let f = normalize3([
            self.target[0] - eye[0],
            self.target[1] - eye[1],
            self.target[2] - eye[2],
        ]);
        let right = normalize3(cross3(f, [0.0, 1.0, 0.0]));
        let up = cross3(right, f);
        let tan_half_fov = (self.fov_y_deg.to_radians() * 0.5).tan();
        let sx = ndc_x * aspect.max(0.1) * tan_half_fov;
        let sy = ndc_y * tan_half_fov;
        let dir = normalize3([
            f[0] + right[0] * sx + up[0] * sy,
            f[1] + right[1] * sx + up[1] * sy,
            f[2] + right[2] * sx + up[2] * sy,
        ]);
        (eye, dir)
    }
}

/// Issue d'un relâchement de clic droit sur le viewport.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum RightClickOutcome {
    /// Clic droit bref (`< 5 px` et `< 350 ms`) : ouvre le menu contextuel pinceau au curseur.
    OpenContextMenu { x: f32, y: f32 },
    /// Glisser ou appui long : termine l'orbite sans ouvrir le menu.
    OrbitEnded,
    /// Aucun geste droit en cours.
    None,
}

/// Machine à états distinguant clic droit bref Photoshop et clic droit + glisser orbital.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct RightClickGesture {
    pub active: bool,
    pub dragging_orbit: bool,
    pub start_x: f32,
    pub start_y: f32,
    pub last_x: f32,
    pub last_y: f32,
    pub pressed_at_ms: u64,
    pub max_travel_px: f32,
}

impl RightClickGesture {
    pub fn begin(&mut self, x: f32, y: f32, now_ms: u64) {
        self.active = true;
        self.dragging_orbit = false;
        self.start_x = x;
        self.start_y = y;
        self.last_x = x;
        self.last_y = y;
        self.pressed_at_ms = now_ms;
        self.max_travel_px = 0.0;
    }

    /// Met à jour la position pendant un maintien clic droit.
    /// Retourne `Some((dx, dy))` dès que le geste bascule en orbite (`≥ 5 px` ou `≥ 350 ms`).
    pub fn on_move(&mut self, x: f32, y: f32, now_ms: u64) -> Option<(f32, f32)> {
        if !self.active {
            return None;
        }
        let travel = ((x - self.start_x).hypot(y - self.start_y)).max(self.max_travel_px);
        self.max_travel_px = travel;
        let elapsed = now_ms.saturating_sub(self.pressed_at_ms);

        let dx = x - self.last_x;
        let dy = y - self.last_y;
        self.last_x = x;
        self.last_y = y;

        if !self.dragging_orbit
            && (travel >= RIGHT_CLICK_BRIEF_MAX_PX || elapsed >= RIGHT_CLICK_BRIEF_MAX_MS)
        {
            self.dragging_orbit = true;
        }

        if self.dragging_orbit {
            Some((dx, dy))
        } else {
            None
        }
    }

    /// Clôt le geste au relâchement du bouton droit.
    pub fn finish(&mut self, x: f32, y: f32, now_ms: u64) -> RightClickOutcome {
        if !self.active {
            return RightClickOutcome::None;
        }
        let travel = ((x - self.start_x).hypot(y - self.start_y)).max(self.max_travel_px);
        let elapsed = now_ms.saturating_sub(self.pressed_at_ms);
        let was_orbit = self.dragging_orbit;
        self.active = false;
        self.dragging_orbit = false;

        if !was_orbit && travel < RIGHT_CLICK_BRIEF_MAX_PX && elapsed < RIGHT_CLICK_BRIEF_MAX_MS {
            RightClickOutcome::OpenContextMenu { x, y }
        } else {
            RightClickOutcome::OrbitEnded
        }
    }
}

/// Sections repliables du panneau gauche « Options graphiques ».
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GraphicsSection {
    MaterialsAvatar,
    SkinPbr,
    LightingTone,
    LivingFaceSalon,
    Performance,
}

/// État d'ouverture des sections repliables du panneau gauche.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SectionToggles {
    pub materials_avatar: bool,
    pub skin_pbr: bool,
    pub lighting_tone: bool,
    pub living_face_salon: bool,
    pub performance: bool,
}

impl Default for SectionToggles {
    fn default() -> Self {
        Self {
            materials_avatar: true,
            skin_pbr: true,
            lighting_tone: true,
            living_face_salon: false,
            performance: false,
        }
    }
}

impl SectionToggles {
    #[must_use]
    pub fn is_open(&self, section: GraphicsSection) -> bool {
        match section {
            GraphicsSection::MaterialsAvatar => self.materials_avatar,
            GraphicsSection::SkinPbr => self.skin_pbr,
            GraphicsSection::LightingTone => self.lighting_tone,
            GraphicsSection::LivingFaceSalon => self.living_face_salon,
            GraphicsSection::Performance => self.performance,
        }
    }

    pub fn toggle(&mut self, section: GraphicsSection) {
        match section {
            GraphicsSection::MaterialsAvatar => self.materials_avatar = !self.materials_avatar,
            GraphicsSection::SkinPbr => self.skin_pbr = !self.skin_pbr,
            GraphicsSection::LightingTone => self.lighting_tone = !self.lighting_tone,
            GraphicsSection::LivingFaceSalon => self.living_face_salon = !self.living_face_salon,
            GraphicsSection::Performance => self.performance = !self.performance,
        }
    }
}

/// Réglages de rendu synchronisés avec les 5 pipelines `makeup-render` (indépendants du look).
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
    // Nouveaux réglages matériaux Lot 38b / Lot 39b
    pub heterochromia: bool,
    pub left_eye_color: EyeColorChoice,
    pub right_eye_color: EyeColorChoice,
    pub show_hair: bool,
    pub hair_mode: HairRenderMode,
    pub hair_tint: HairTintChoice,
    pub show_eyelashes: bool,
    pub show_jewelry: bool,
    pub jewelry_mode: JewelryChoice,
    pub camera: OrbitCameraState,
    /// Rapport largeur / hauteur de la vue 3D (fenêtre entière en plein écran à îlots).
    /// `1.0` = cible carrée historique (harness et `--headless-check`).
    pub view_aspect: f32,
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
            heterochromia: false,
            left_eye_color: EyeColorChoice::Native,
            right_eye_color: EyeColorChoice::Native,
            show_hair: true,
            hair_mode: HairRenderMode::Cards,
            hair_tint: HairTintChoice::Brown,
            show_eyelashes: true,
            show_jewelry: false,
            jewelry_mode: JewelryChoice::Gold,
            camera: OrbitCameraState::default(),
            view_aspect: 1.0,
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

    pub fn toggle_heterochromia(&mut self) {
        self.heterochromia = !self.heterochromia;
        if self.heterochromia && self.left_eye_color == self.right_eye_color {
            // Propose une paire hétérochromique immédiatement lisible (Bleu +X / Noisette -X).
            self.left_eye_color = EyeColorChoice::Blue;
            self.right_eye_color = EyeColorChoice::Hazel;
        } else if !self.heterochromia {
            self.right_eye_color = self.left_eye_color;
        }
    }

    pub fn cycle_left_eye_color(&mut self) {
        self.left_eye_color = self.left_eye_color.next();
        if !self.heterochromia {
            self.right_eye_color = self.left_eye_color;
        }
    }

    pub fn cycle_right_eye_color(&mut self) {
        self.right_eye_color = self.right_eye_color.next();
        if !self.heterochromia {
            self.left_eye_color = self.right_eye_color;
        }
    }
}

/// Empreinte enregistrée pour permettre l'annulation fidèle (`Annuler`) par rejeu GPU.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PaintStampRecord {
    pub uv: [f32; 2],
    pub tool: BrushTool,
    pub radius_uv: f32,
    pub opacity: f32,
    pub reserve: f32,
    pub symmetry: bool,
    pub seed: u32,
    /// Produit de l'étape active ; `None` = tous les produits de la région (historique 39b).
    pub product_id: Option<&'static str>,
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
            stroke_count: 0,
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
            self.reserve = (self.reserve - 0.04).max(0.15);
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

    pub fn reset_strokes(&mut self) {
        self.stroke_count = 0;
        self.reserve = 1.0;
    }
}

/// État de la carte flottante contextuelle ouverte par clic droit bref sur le viewport.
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
    pub right_click: RightClickGesture,
    pub left_panel_open: bool,
    pub sections: SectionToggles,
    pub status_line: String,
    /// Étape active du parcours (rail et capsule).
    pub step: StudioStep,
    /// Produit actif dans la liste de l'étape.
    pub product_slot: usize,
    /// Mémoire par étape du dernier outil et du dernier produit.
    pub step_memory: [StepMemory; 6],
    pub chrome: ChromeState,
}

impl Default for StudioState {
    fn default() -> Self {
        Self {
            render: RenderSettings::default(),
            brush: BrushSettings::default(),
            context_menu: BrushContextMenu::default(),
            right_click: RightClickGesture::default(),
            // Tiroir d'options à la demande : la scène occupe tout l'écran à l'ouverture.
            left_panel_open: false,
            sections: SectionToggles::default(),
            status_line: "Prêt · 5 pipelines Metal wgpu 30.0.1".to_owned(),
            step: StudioStep::Complexion,
            product_slot: 0,
            step_memory: StudioStep::ALL.map(StepMemory::initial),
            chrome: ChromeState::default(),
        }
    }
}

impl StudioState {
    #[must_use]
    pub fn palette(&self) -> LiquidGlassPalette {
        LiquidGlassPalette::for_mode(self.render.surface_mode)
    }

    pub fn set_tool(&mut self, tool: BrushTool) {
        // Une étape sans produit n'autorise que la rotation.
        let tool = if self.step.paints() {
            tool
        } else {
            BrushTool::Orbit
        };
        self.brush.tool = tool;
        self.step_memory[self.step.index()].tool = tool;
        self.status_line = format!("Outil actif : {}", tool.dock_label());
    }

    /// Outils proposés par l'étape active.
    #[must_use]
    pub fn available_tools(&self) -> &'static [BrushTool] {
        if self.step.paints() {
            &BrushTool::ALL
        } else {
            &[BrushTool::Orbit]
        }
    }

    /// Outil suivant (`delta = 1`) ou précédent (`delta = -1`), comme la molette sur la capsule.
    pub fn cycle_tool(&mut self, delta: i32) {
        let tools = self.available_tools();
        let current = tools
            .iter()
            .position(|t| *t == self.brush.tool)
            .unwrap_or(0) as i32;
        let n = tools.len() as i32;
        let next = tools[((current + delta).rem_euclid(n)) as usize];
        self.set_tool(next);
    }

    /// Produit actif de l'étape, s'il existe.
    #[must_use]
    pub fn active_product(&self) -> Option<StepProduct> {
        let products = self.step.products();
        products
            .get(self.product_slot.min(products.len().saturating_sub(1)))
            .copied()
    }

    #[must_use]
    pub fn active_product_id(&self) -> Option<&'static str> {
        self.active_product().map(|p| p.id)
    }

    /// Change d'étape en mémorisant l'outil et le produit quittés, puis rend ceux de l'étape.
    pub fn select_step(&mut self, step: StudioStep) {
        let leaving = self.step.index();
        self.step_memory[leaving] = StepMemory {
            tool: self.brush.tool,
            product: self.product_slot,
        };
        self.step = step;
        let memory = self.step_memory[step.index()];
        self.product_slot = memory.product.min(step.products().len().saturating_sub(1));
        self.brush.tool = if step.paints() {
            memory.tool
        } else {
            BrushTool::Orbit
        };
        self.chrome.step_menu_open = false;
        self.status_line = match self.active_product() {
            Some(p) => format!(
                "{} · {} · {}",
                step.label(),
                p.name,
                self.brush.tool.action_label()
            ),
            None => format!("{} · Rotation seule", step.label()),
        };
    }

    /// Produit suivant de l'étape (nuancier réduit de la capsule).
    pub fn cycle_product(&mut self, delta: i32) {
        let n = self.step.products().len() as i32;
        if n <= 1 {
            self.status_line = match self.active_product() {
                Some(p) => format!("{} : seul produit de l'étape {}", p.name, self.step.label()),
                None => format!("{} : rotation seule, aucun produit", self.step.label()),
            };
            return;
        }
        self.product_slot = ((self.product_slot as i32 + delta).rem_euclid(n)) as usize;
        self.step_memory[self.step.index()].product = self.product_slot;
        if let Some(p) = self.active_product() {
            self.status_line = format!("Produit : {} ({})", p.name, p.finish);
        }
    }

    /// Diamètre estimé du pinceau en millimètres (atlas UV1 ≈ 150 mm de visage).
    #[must_use]
    pub fn brush_diameter_mm(&self) -> f32 {
        self.brush.radius_uv() * 2.0 * 150.0
    }

    pub fn toggle_step_menu(&mut self) {
        self.chrome.step_menu_open = !self.chrome.step_menu_open;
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
            "Symétrie faciale activée (1 - u)".to_owned()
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
            format!("Geste annulé ({} dépôts)", self.brush.stroke_count)
        } else {
            "Aucun geste à annuler".to_owned()
        };
        undone
    }

    pub fn reset_makeup(&mut self) {
        self.brush.reset_strokes();
        self.status_line = "Maquillage réinitialisé".to_owned();
    }

    pub fn reset_camera(&mut self) {
        self.render.camera.reset();
        self.status_line = "Caméra recadrée de face".to_owned();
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

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-8);
    [v[0] / len, v[1] / len, v[2] / len]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn context_menu_clamps_to_viewport_edges_and_titlebar() {
        let (x, y) = clamp_context_menu_position(420.0, 260.0, 1280.0, 800.0, 248.0, 304.0);
        assert!((x - 420.0).abs() < 0.001);
        assert!((y - 260.0).abs() < 0.001);

        let (x, y) = clamp_context_menu_position(-20.0, 8.0, 1280.0, 800.0, 248.0, 304.0);
        assert!((x - 12.0).abs() < 0.001);
        assert!((y - 46.0).abs() < 0.001);

        let (x, y) = clamp_context_menu_position(1275.0, 795.0, 1280.0, 800.0, 248.0, 304.0);
        assert!((x - (1280.0 - 248.0 - 12.0)).abs() < 0.001);
        assert!((y - (800.0 - 304.0 - 12.0)).abs() < 0.001);

        let (x, y) = clamp_context_menu_position(500.0, 500.0, 180.0, 180.0, 248.0, 304.0);
        assert!((x - 12.0).abs() < 0.001);
        assert!((y - 46.0).abs() < 0.001);
    }

    #[test]
    fn right_click_distinguishes_brief_menu_from_orbital_drag() {
        let mut gesture = RightClickGesture::default();
        let mut cam = OrbitCameraState::default();
        let initial_az = cam.azimuth_rad;

        // 1. Clic droit bref (< 5 px et < 350 ms) : ouvre le menu sans tourner la caméra.
        gesture.begin(500.0, 320.0, 1_000);
        assert!(gesture.on_move(502.0, 321.5, 1_120).is_none());
        let outcome = gesture.finish(502.0, 321.5, 1_180);
        assert_eq!(
            outcome,
            RightClickOutcome::OpenContextMenu { x: 502.0, y: 321.5 }
        );
        assert!((cam.azimuth_rad - initial_az).abs() < 1e-6);

        // 2. Clic droit + glisser (>= 5 px) : fait orbiter la caméra, n'ouvre PAS le menu.
        gesture.begin(500.0, 320.0, 2_000);
        let delta = gesture.on_move(530.0, 332.0, 2_040);
        assert!(delta.is_some());
        let (dx, dy) = delta.unwrap();
        cam.orbit(dx, dy);
        assert!(
            (cam.azimuth_rad - initial_az).abs() > 0.1,
            "l'azimut orbital doit avoir pivoté"
        );
        assert_eq!(
            gesture.finish(530.0, 332.0, 2_100),
            RightClickOutcome::OrbitEnded
        );

        // 3. Clic droit immobile mais long (>= 350 ms) : ne doit pas ouvrir le menu contextuel.
        gesture.begin(500.0, 320.0, 3_000);
        assert_eq!(
            gesture.finish(500.0, 320.0, 3_420),
            RightClickOutcome::OrbitEnded
        );

        // 4. Zoom molette borné et recadrage `R`.
        for _ in 0..20 {
            cam.zoom(2.5);
        }
        assert!((cam.distance - OrbitCameraState::MIN_DISTANCE).abs() < 0.01);
        for _ in 0..20 {
            cam.zoom(-2.5);
        }
        assert!((cam.distance - OrbitCameraState::MAX_DISTANCE).abs() < 0.01);
        cam.reset();
        assert_eq!(cam, OrbitCameraState::default());
    }

    #[test]
    fn studio_state_materials_and_controls_stay_bounded() {
        let mut state = StudioState::default();
        assert_eq!(state.brush.tool, BrushTool::Deposit);
        assert_eq!(state.render.surface_mode, SurfaceMode::LiquidGlass);
        assert_eq!(state.render.tone_mapping, ToneMappingChoice::AgX);
        assert_eq!(state.render.hair_mode, HairRenderMode::Cards);
        assert_eq!(state.render.hair_mode.toggle(), HairRenderMode::Strands);
        assert!(!state.render.heterochromia);

        state.render.toggle_heterochromia();
        assert!(state.render.heterochromia);
        assert_ne!(state.render.left_eye_color, state.render.right_eye_color);

        state.set_tool(BrushTool::Blend);
        assert_eq!(state.brush.tool, BrushTool::Blend);

        state.step_radius(500.0);
        assert!((state.brush.radius_px - BrushSettings::MAX_RADIUS_PX).abs() < 0.001);
        state.step_radius(-999.0);
        assert!((state.brush.radius_px - BrushSettings::MIN_RADIUS_PX).abs() < 0.001);

        state.brush.consume_stamp();
        state.brush.consume_stamp();
        assert_eq!(state.brush.stroke_count, 2);
        assert!(state.undo_stroke());
        assert_eq!(state.brush.stroke_count, 1);
        state.reset_makeup();
        assert_eq!(state.brush.stroke_count, 0);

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

    #[test]
    fn capsule_steps_remember_tool_and_product_per_step() {
        let mut state = StudioState::default();
        assert_eq!(state.step, StudioStep::Complexion);
        assert_eq!(state.active_product_id(), Some("desktop-blush-rose"));

        // Lèvres : gloss + estompeur, puis Yeux : gomme.
        state.select_step(StudioStep::Lips);
        state.cycle_product(1);
        state.set_tool(BrushTool::Blend);
        assert_eq!(state.active_product_id(), Some("desktop-lip-gloss"));
        state.select_step(StudioStep::Eyes);
        assert_eq!(state.brush.tool, BrushTool::Deposit);
        state.set_tool(BrushTool::Erase);

        // Étape du personnage : rotation seule, aucun produit, aucun outil de peinture.
        state.select_step(StudioStep::Face);
        assert_eq!(state.active_product(), None);
        assert_eq!(state.brush.tool, BrushTool::Orbit);
        state.set_tool(BrushTool::Deposit);
        assert_eq!(state.brush.tool, BrushTool::Orbit);
        state.cycle_tool(1);
        assert_eq!(state.brush.tool, BrushTool::Orbit);

        // Retour exact sur les étapes quittées.
        state.select_step(StudioStep::Lips);
        assert_eq!(state.active_product_id(), Some("desktop-lip-gloss"));
        assert_eq!(state.brush.tool, BrushTool::Blend);
        state.select_step(StudioStep::Eyes);
        assert_eq!(state.brush.tool, BrushTool::Erase);

        // Molette : outil suivant / précédent sur les quatre outils.
        state.cycle_tool(1);
        assert_eq!(state.brush.tool, BrushTool::Orbit);
        state.cycle_tool(1);
        assert_eq!(state.brush.tool, BrushTool::Deposit);
        state.cycle_tool(-1);
        assert_eq!(state.brush.tool, BrushTool::Orbit);

        // Taille en millimètres estimés, bornée comme le rayon.
        state.brush.radius_px = 36.0;
        assert!((state.brush_diameter_mm() - 21.09).abs() < 0.05);
        state.toggle_step_menu();
        assert!(state.chrome.step_menu_open);
        state.select_step(StudioStep::Render);
        assert!(
            !state.chrome.step_menu_open,
            "choisir une étape ferme la liste"
        );
    }
}
