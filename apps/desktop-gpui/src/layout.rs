//! Mise en page plein écran à îlots (Lot 40d) : calcul déterministe des rectangles des îlots
//! flottants à partir de la seule taille de fenêtre et de l'état d'affichage.
//!
//! Le même calcul place les éléments GPUI et les formes du verre liquide `studio-glass-v1`
//! (au plus 8 formes), ce qui garantit leur alignement. Ouvrir ou fermer un îlot ne change
//! que ces rectangles : la cible de rendu 3D n'est jamais réallouée ni redimensionnée.

use makeup_render::{GlassOptics, GlassShape, GlassShapeKind, GlassSpring, GlassUniform};

use crate::state::StudioStep;

/// Marge entre les îlots et le bord de la fenêtre.
pub const ISLAND_MARGIN_PX: f32 = 14.0;
/// Rail des étapes : pilule verticale.
pub const RAIL_WIDTH_PX: f32 = 60.0;
pub const RAIL_ROW_PX: f32 = 48.0;
/// Îlot haut droit : annuler, rétablir, réinitialiser, options, plein écran.
pub const TOP_ACTIONS: usize = 5;
pub const TOP_BUTTON_PX: f32 = 40.0;
pub const TOP_HEIGHT_PX: f32 = 48.0;
/// Capsule d'outil, bas centre, toujours visible.
pub const CAPSULE_WIDTH_PX: f32 = 600.0;
pub const CAPSULE_HEIGHT_PX: f32 = 56.0;
pub const CAPSULE_BOTTOM_PX: f32 = 18.0;
/// Dock d'outils pinceaux (ancien dock vertical converti en îlot).
pub const DOCK_WIDTH_PX: f32 = 92.0;
pub const DOCK_BUTTONS: usize = 5;
/// Tiroir d'options graphiques (ancien panneau gauche).
pub const OPTIONS_WIDTH_PX: f32 = 278.0;
pub const OPTIONS_MAX_HEIGHT_PX: f32 = 600.0;
/// Liste des étapes ouverte depuis la capsule.
pub const STEP_MENU_WIDTH_PX: f32 = 220.0;
pub const STEP_MENU_ROW_PX: f32 = 40.0;
/// Pilule de titre et d'état, en haut à gauche après les feux de fenêtre.
pub const STATUS_HEIGHT_PX: f32 = 30.0;
pub const STATUS_LEFT_PX: f32 = 84.0;

/// Identifiant d'îlot.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum IslandId {
    Status,
    StepRail,
    BrushDock,
    TopActions,
    OptionsPanel,
    Capsule,
    StepMenu,
    ContextMenu,
}

/// Rectangle d'îlot en pixels logiques de la fenêtre.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Island {
    pub id: IslandId,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub radius: f32,
    pub kind: GlassShapeKind,
}

impl Island {
    #[must_use]
    pub fn contains(&self, x: f32, y: f32) -> bool {
        x >= self.x && x <= self.x + self.w && y >= self.y && y <= self.y + self.h
    }

    #[must_use]
    pub fn rect(&self) -> [f32; 4] {
        [self.x, self.y, self.w, self.h]
    }
}

/// Entrées de la mise en page (tout ce qui peut faire apparaître ou bouger un îlot).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LayoutInputs {
    pub window_w: f32,
    pub window_h: f32,
    /// Miroir de loge : seuls la capsule et l'îlot haut droit restent.
    pub mirror: bool,
    pub options_open: bool,
    pub step_menu_open: bool,
    /// Coin haut gauche du menu contextuel s'il est ouvert.
    pub context_menu: Option<(f32, f32)>,
}

/// Îlots visibles, de l'arrière vers l'avant (au plus 8, une forme de verre chacun).
#[must_use]
pub fn compute_islands(inputs: &LayoutInputs) -> Vec<Island> {
    let w = inputs.window_w.max(320.0);
    let h = inputs.window_h.max(320.0);
    let m = ISLAND_MARGIN_PX;
    let mut islands = Vec::with_capacity(8);

    let top_w = TOP_ACTIONS as f32 * TOP_BUTTON_PX + (TOP_ACTIONS as f32 - 1.0) * 4.0 + 16.0;
    let top = Island {
        id: IslandId::TopActions,
        x: w - m - top_w,
        y: 12.0,
        w: top_w,
        h: TOP_HEIGHT_PX,
        radius: TOP_HEIGHT_PX * 0.5,
        kind: GlassShapeKind::Pill,
    };

    let capsule_w = CAPSULE_WIDTH_PX.min(w - 2.0 * m);
    let capsule = Island {
        id: IslandId::Capsule,
        x: ((w - capsule_w) * 0.5).round(),
        y: h - CAPSULE_BOTTOM_PX - CAPSULE_HEIGHT_PX,
        w: capsule_w,
        h: CAPSULE_HEIGHT_PX,
        radius: CAPSULE_HEIGHT_PX * 0.5,
        kind: GlassShapeKind::Pill,
    };

    if !inputs.mirror {
        let status_w = (top.x - STATUS_LEFT_PX - 12.0).clamp(120.0, 380.0);
        islands.push(Island {
            id: IslandId::Status,
            x: STATUS_LEFT_PX,
            y: 21.0,
            w: status_w,
            h: STATUS_HEIGHT_PX,
            radius: STATUS_HEIGHT_PX * 0.5,
            kind: GlassShapeKind::Pill,
        });

        let rail_h = StudioStep::ALL.len() as f32 * RAIL_ROW_PX + 16.0;
        islands.push(Island {
            id: IslandId::StepRail,
            x: m,
            y: ((h - rail_h) * 0.5).max(72.0).round(),
            w: RAIL_WIDTH_PX,
            h: rail_h,
            radius: RAIL_WIDTH_PX * 0.5,
            kind: GlassShapeKind::Pill,
        });

        let dock_h = DOCK_BUTTONS as f32 * 44.0 + (DOCK_BUTTONS as f32 - 1.0) * 5.0 + 12.0;
        islands.push(Island {
            id: IslandId::BrushDock,
            x: m + RAIL_WIDTH_PX + 12.0,
            y: ((h - dock_h) * 0.5).max(72.0).round(),
            w: DOCK_WIDTH_PX,
            h: dock_h,
            radius: 18.0,
            kind: GlassShapeKind::RoundedRect,
        });
    }

    islands.push(top);

    if inputs.options_open && !inputs.mirror {
        let x = w - m - OPTIONS_WIDTH_PX;
        let y = top.y + top.h + 12.0;
        let overlaps_capsule = x < capsule.x + capsule.w;
        let bottom = if overlaps_capsule {
            capsule.y - 12.0
        } else {
            h - m
        };
        islands.push(Island {
            id: IslandId::OptionsPanel,
            x,
            y,
            w: OPTIONS_WIDTH_PX,
            h: (bottom - y).clamp(160.0, OPTIONS_MAX_HEIGHT_PX),
            radius: 22.0,
            kind: GlassShapeKind::Squircle,
        });
    }

    islands.push(capsule);

    if inputs.step_menu_open {
        let menu_h = StudioStep::ALL.len() as f32 * STEP_MENU_ROW_PX + 16.0;
        islands.push(Island {
            id: IslandId::StepMenu,
            x: capsule.x,
            y: (capsule.y - 12.0 - menu_h).max(8.0),
            w: STEP_MENU_WIDTH_PX,
            h: menu_h,
            radius: 20.0,
            kind: GlassShapeKind::Squircle,
        });
    }

    if let Some((x, y)) = inputs.context_menu {
        islands.push(Island {
            id: IslandId::ContextMenu,
            x,
            y,
            w: crate::state::CONTEXT_MENU_WIDTH_PX,
            h: crate::state::CONTEXT_MENU_HEIGHT_PX,
            radius: 18.0,
            kind: GlassShapeKind::Squircle,
        });
    }

    islands
}

/// Îlot le plus en avant sous le point `(x, y)`.
#[must_use]
pub fn island_at(islands: &[Island], x: f32, y: f32) -> Option<IslandId> {
    islands
        .iter()
        .rev()
        .find(|i| i.contains(x, y))
        .map(|i| i.id)
}

/// Dimensions de la cible 3D pour une fenêtre et un côté court demandé : même rapport que
/// la fenêtre, long côté borné à `max_side` (cible pré-allouée, jamais réallouée).
#[must_use]
pub fn render_extent(aspect: f32, short_side: u32, max_side: u32) -> (u32, u32) {
    let aspect = if aspect.is_finite() {
        aspect.clamp(0.25, 4.0)
    } else {
        1.0
    };
    let short = short_side.clamp(64, max_side) as f32;
    let (mut w, mut h) = if aspect >= 1.0 {
        (short * aspect, short)
    } else {
        (short, short / aspect)
    };
    let long = w.max(h);
    if long > max_side as f32 {
        let k = max_side as f32 / long;
        w *= k;
        h *= k;
    }
    ((w.round() as u32).max(1), (h.round() as u32).max(1))
}

/// Construit le bloc du verre : îlots (pixels logiques) projetés dans la cible de rendu.
/// `dim` atténue les îlots autres que la capsule pendant un geste (25 %).
#[must_use]
pub fn glass_uniform_for(
    islands: &[Island],
    window_w: f32,
    window_h: f32,
    render_w: u32,
    render_h: u32,
    spring: &GlassSpring,
    dim: bool,
) -> GlassUniform {
    let sx = render_w as f32 / window_w.max(1.0);
    let sy = render_h as f32 / window_h.max(1.0);
    let scale = (sx + sy) * 0.5;
    // Les constantes v1 sont exprimées pour ~800 px de large ; ramenées aux pixels logiques.
    let optics = GlassOptics::studio_v1().scaled(scale * 0.82);
    let mut uniform = GlassUniform::new(render_w, render_h, scale);
    for island in islands {
        let rect = if island.id == IslandId::Capsule {
            spring.deform_rect(island.rect())
        } else {
            island.rect()
        };
        let mut shape = GlassShape::from_rect(
            rect[0] * sx,
            rect[1] * sy,
            rect[2] * sx,
            rect[3] * sy,
            island.radius * scale,
            island.kind,
            optics,
        );
        if island.id == IslandId::Capsule {
            shape.press = spring.press_amount();
        } else if dim {
            shape.opacity = 0.25;
        }
        let _ = uniform.push(&shape);
    }
    uniform
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inputs(w: f32, h: f32) -> LayoutInputs {
        LayoutInputs {
            window_w: w,
            window_h: h,
            mirror: false,
            options_open: false,
            step_menu_open: false,
            context_menu: None,
        }
    }

    #[test]
    fn capsule_is_always_bottom_center_and_islands_fit() {
        for (w, h) in [
            (1280.0, 800.0),
            (960.0, 620.0),
            (1920.0, 1080.0),
            (2560.0, 1440.0),
        ] {
            for mirror in [false, true] {
                for options_open in [false, true] {
                    for step_menu_open in [false, true] {
                        let mut i = inputs(w, h);
                        i.mirror = mirror;
                        i.options_open = options_open;
                        i.step_menu_open = step_menu_open;
                        i.context_menu = Some((300.0, 200.0));
                        let islands = compute_islands(&i);
                        assert!(islands.len() <= makeup_render::MAX_GLASS_SHAPES);
                        let capsule = islands
                            .iter()
                            .find(|x| x.id == IslandId::Capsule)
                            .expect("capsule toujours présente");
                        assert!((capsule.x + capsule.w * 0.5 - w * 0.5).abs() <= 1.0);
                        assert!(capsule.y + capsule.h <= h - 10.0);
                        for island in &islands {
                            assert!(island.x >= 0.0 && island.y >= 0.0, "{island:?}");
                            assert!(island.x + island.w <= w && island.y + island.h <= h);
                        }
                        if let Some(panel) = islands.iter().find(|x| x.id == IslandId::OptionsPanel)
                        {
                            let overlap_x =
                                panel.x < capsule.x + capsule.w && capsule.x < panel.x + panel.w;
                            let overlap_y =
                                panel.y < capsule.y + capsule.h && capsule.y < panel.y + panel.h;
                            assert!(!(overlap_x && overlap_y), "le tiroir masque la capsule");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn render_extent_matches_window_aspect_without_exceeding_capacity() {
        assert_eq!(render_extent(1.0, 512, 1024), (512, 512));
        assert_eq!(render_extent(1.6, 512, 1024), (819, 512));
        assert_eq!(render_extent(1.6, 1024, 1024), (1024, 640));
        assert_eq!(render_extent(0.5, 512, 1024), (512, 1024));
        assert_eq!(render_extent(f32::NAN, 512, 1024), (512, 512));
    }

    #[test]
    fn glass_uniform_projects_islands_and_dims_during_gestures() {
        let mut i = inputs(1280.0, 800.0);
        i.options_open = true;
        let islands = compute_islands(&i);
        let spring = GlassSpring::default();
        let u = glass_uniform_for(&islands, 1280.0, 800.0, 819, 512, &spring, true);
        assert_eq!(u.shape_count(), islands.len());
        let capsule_index = islands
            .iter()
            .position(|x| x.id == IslandId::Capsule)
            .unwrap();
        for (k, s) in u.shapes[..u.shape_count()].iter().enumerate() {
            let expected = if k == capsule_index { 1.0 } else { 0.25 };
            assert!((s.shape[2] - expected).abs() < 1e-6);
            assert!(s.rect[0] <= 819.0 && s.rect[1] <= 512.0);
        }
        // Le centre de la capsule tombe au centre bas de la cible.
        let c = u.shapes[capsule_index].rect;
        assert!((c[0] - 409.5).abs() < 1.0);
        assert_eq!(island_at(&islands, 640.0, 760.0), Some(IslandId::Capsule));
        assert_eq!(island_at(&islands, 640.0, 400.0), None);
    }
}
