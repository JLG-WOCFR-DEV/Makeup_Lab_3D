//! Interface GPUI plein écran à îlots (Lot 40d) : la vue 3D occupe toute la fenêtre ; rail
//! d'étapes, îlot d'actions, dock d'outils, tiroir d'options, capsule d'outil (bas centre,
//! toujours visible), liste des étapes et menu contextuel flottent en îlots de verre liquide
//! `studio-glass-v1` réfractant la scène rendue (contenu GPUI net par-dessus).
//!
//! Conserve les interactions du Lot 39b : caméra orbitale clic droit + molette, clic droit
//! bref Photoshop et peinture 3D BVH au pointeur.

use std::sync::Arc;
use std::time::Instant;

use gpui_kit::{
    App, Context, Div, FocusHandle, IntoElement, KeyDownEvent, MouseButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, ObjectFit, Render, RenderImage, ScrollDelta, ScrollEvent,
    SharedString, Stateful, Window, base::StyledExt, div, img, prelude::*, px, rgba,
};
use makeup_render::{GlassSpring, GlassUniform};

use crate::{
    layout::{Island, IslandId, LayoutInputs, compute_islands, glass_uniform_for},
    shell::NativeShellProfile,
    state::{
        BrushTool, CONTEXT_MENU_HEIGHT_PX, CONTEXT_MENU_WIDTH_PX, CapsuleDrag, GraphicsSection,
        HairRenderMode, JewelryChoice, LightingPreset, RightClickOutcome, StudioState, StudioStep,
        ToneMappingChoice,
    },
    theme::LiquidGlassPalette,
    viewport::{MakeupViewportRenderer, RenderedFrame, rgba_to_render_image, view_extent},
};

/// Espacement minimal (px) entre deux empreintes lors d'un glisser de peinture continue.
const PAINT_DRAG_SPACING_PX: f32 = 5.0;
/// Taille de fenêtre supposée avant la première mise en page (celle de `main.rs`).
const DEFAULT_WINDOW_SIZE: (f32, f32) = (1280.0, 800.0);
/// Glisser horizontal sur la taille de la capsule : px de rayon par px de souris.
const CAPSULE_SIZE_DRAG_GAIN: f32 = 0.25;
/// Molette sur la capsule : un outil par cran (lignes) ou par 40 px (trackpad).
const CAPSULE_WHEEL_STEP_PX: f32 = 40.0;
/// Opacité des îlots (hors capsule) pendant un geste sur le visage.
const GESTURE_ISLAND_OPACITY: f32 = 0.25;

/// Mesure de la preuve d'identité du verre : pixels hors empreinte modifiés, pixels de
/// l'empreinte modifiés, pixels de l'empreinte.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GlassIdentityReport {
    pub outside_changed: usize,
    pub outside_total: usize,
    pub inside_changed: usize,
    pub inside_total: usize,
}

/// Vue principale du studio natif GPUI.
pub struct StudioView {
    renderer: MakeupViewportRenderer,
    state: StudioState,
    frame: RenderedFrame,
    frame_image: Arc<RenderImage>,
    focus_handle: FocusHandle,
    clock_origin: Instant,
    painting_active: bool,
    last_paint_pos: Option<(f32, f32)>,
    /// Outil Rotation : dernier point du glisser clic gauche.
    left_orbit: Option<(f32, f32)>,
    /// Taille logique de la fenêtre au dernier rendu.
    window_size: (f32, f32),
    spring: GlassSpring,
    spring_clock: Option<Instant>,
    wheel_accum: f32,
    /// Étapes déjà maquillées (marquées sur le rail).
    painted_steps: [bool; 6],
}

impl StudioView {
    /// Initialise la vue avec un premier rendu Metal 5 pipelines + verre prêt à être composé.
    pub fn new(renderer: MakeupViewportRenderer, cx: &mut Context<Self>) -> Result<Self, String> {
        let mut state = StudioState::default();
        state.render.view_aspect = DEFAULT_WINDOW_SIZE.0 / DEFAULT_WINDOW_SIZE.1;
        let focus_handle = cx.focus_handle();
        let mut view = Self {
            renderer,
            state,
            frame: RenderedFrame {
                width: 1,
                height: 1,
                rgba: vec![0, 0, 0, 255],
                render_ms: 0.0,
                adapter_name: String::new(),
                backend_label: String::new(),
                supports_pipeline_cache: false,
                allocation_count: 0,
                paint_material_total: 0.0,
                active_pipelines: 0,
                avatar_label: String::new(),
                skin_vertices: 0,
                skin_triangles: 0,
                total_triangles: 0,
                glass_ms: 0.0,
                glass_shapes: 0,
            },
            frame_image: rgba_to_render_image(1, 1, &[0, 0, 0, 255])?,
            focus_handle,
            clock_origin: Instant::now(),
            painting_active: false,
            last_paint_pos: None,
            left_orbit: None,
            window_size: DEFAULT_WINDOW_SIZE,
            spring: GlassSpring::default(),
            spring_clock: None,
            wheel_accum: 0.0,
            painted_steps: [false; 6],
        };
        view.renderer.set_glass(view.glass_uniform());
        let frame = view.renderer.render_frame(&view.state.render)?;
        view.frame_image = rgba_to_render_image(frame.width, frame.height, &frame.rgba)?;
        view.state.status_line = format!(
            "{} · {} tri · {:.1} ms",
            frame.avatar_label, frame.total_triangles, frame.render_ms
        );
        view.frame = frame;
        Ok(view)
    }

    /// Expose une lecture de l'état pour les tests et la télémétrie.
    #[must_use]
    pub fn state(&self) -> &StudioState {
        &self.state
    }

    /// Expose les métriques de la dernière image Metal rendue.
    #[must_use]
    pub fn last_frame(&self) -> &RenderedFrame {
        &self.frame
    }

    /// Îlots visibles pour la taille de fenêtre courante.
    #[must_use]
    pub fn islands(&self) -> Vec<Island> {
        compute_islands(&self.layout_inputs())
    }

    /// Texte résumé de la capsule d'outil (étape · produit · outil · taille · miroir).
    #[must_use]
    pub fn capsule_summary(&self) -> String {
        let product = self
            .state
            .active_product()
            .map_or("Rotation seule", |p| p.name);
        format!(
            "{} · {} · {} · {:.0} mm · miroir {}",
            self.state.step.label(),
            product,
            self.state.brush.tool.action_label(),
            self.state.brush_diameter_mm(),
            if self.state.brush.symmetry {
                "oui"
            } else {
                "non"
            }
        )
    }

    /// Ouvre programmatiquement le menu contextuel clic droit (utilisé par les tests de capture).
    pub fn open_context_menu_at(
        &mut self,
        click_x: f32,
        click_y: f32,
        window_w: f32,
        window_h: f32,
        cx: &mut Context<Self>,
    ) {
        self.state
            .open_context_menu(click_x, click_y, window_w, window_h);
        self.refresh_glass();
        cx.notify();
    }

    /// Ferme le menu contextuel clic droit.
    pub fn close_context_menu(&mut self, cx: &mut Context<Self>) {
        self.state.close_context_menu();
        self.refresh_glass();
        cx.notify();
    }

    /// Ouvre ou ferme le tiroir d'options (tests de capture et bouton ⚙).
    pub fn set_options_open(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.left_panel_open = open;
        self.refresh_glass();
        cx.notify();
    }

    /// Ouvre ou ferme la liste des étapes de la capsule.
    pub fn set_step_menu_open(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.chrome.step_menu_open = open;
        self.refresh_glass();
        cx.notify();
    }

    /// Change d'étape comme un clic sur le rail.
    pub fn select_step(&mut self, step: StudioStep, cx: &mut Context<Self>) {
        self.state.select_step(step);
        self.refresh_glass();
        cx.notify();
    }

    /// Bascule Verre liquide / Opaque.
    pub fn toggle_surface_mode(&mut self, cx: &mut Context<Self>) {
        self.state.toggle_surface_mode();
        self.rerender_viewport();
        cx.notify();
    }

    /// Appui maintenu puis glisser sur la capsule, ressort amené à l'équilibre (preuves).
    pub fn simulate_capsule_press(&mut self, drag_x: f32, drag_y: f32, cx: &mut Context<Self>) {
        self.spring.press();
        self.spring.drag(drag_x, drag_y);
        self.spring.snap();
        self.refresh_glass();
        cx.notify();
    }

    /// Relâche la capsule et ramène le ressort au repos sans animation (preuves).
    pub fn simulate_capsule_release(&mut self, cx: &mut Context<Self>) {
        self.spring.release();
        self.spring.snap();
        self.refresh_glass();
        cx.notify();
    }

    /// Compare l'image présentée (avec verre) à la scène 3D seule : hors des empreintes des
    /// îlots, les pixels doivent être identiques au bit près.
    pub fn verify_glass_identity(&self) -> Result<GlassIdentityReport, String> {
        let scene = self.renderer.read_scene_rgba()?;
        let shown = &self.frame.rgba;
        if scene.len() != shown.len() {
            return Err(format!(
                "tailles différentes : scène {} o, image {} o",
                scene.len(),
                shown.len()
            ));
        }
        let uniform = self.renderer.glass_uniform();
        let w = self.frame.width;
        let mut report = GlassIdentityReport {
            outside_changed: 0,
            outside_total: 0,
            inside_changed: 0,
            inside_total: 0,
        };
        for (i, (a, b)) in scene
            .as_chunks::<4>()
            .0
            .iter()
            .zip(shown.as_chunks::<4>().0.iter())
            .enumerate()
        {
            let x = i as u32 % w;
            let y = i as u32 / w;
            let same = a == b;
            if uniform.footprint_contains(x, y) {
                report.inside_total += 1;
                report.inside_changed += usize::from(!same);
            } else {
                report.outside_total += 1;
                report.outside_changed += usize::from(!same);
            }
        }
        Ok(report)
    }

    /// Nombre de rendus 3D complets (un îlot ouvert ne doit pas l'incrémenter).
    #[must_use]
    pub fn render_count(&self) -> u64 {
        self.renderer.render_count()
    }

    fn now_ms(&self) -> u64 {
        self.clock_origin.elapsed().as_millis() as u64
    }

    fn gesture_active(&self) -> bool {
        self.painting_active
            || self.left_orbit.is_some()
            || (self.state.right_click.active && self.state.right_click.dragging_orbit)
    }

    fn layout_inputs(&self) -> LayoutInputs {
        LayoutInputs {
            window_w: self.window_size.0,
            window_h: self.window_size.1,
            mirror: self.state.render.dressing_mirror,
            options_open: self.state.left_panel_open,
            step_menu_open: self.state.chrome.step_menu_open,
            context_menu: self.state.context_menu.open.then_some((
                self.state.context_menu.anchor_x,
                self.state.context_menu.anchor_y,
            )),
        }
    }

    /// Bloc du verre pour l'état courant ; désactivé en mode Opaque (repli `.solid-ui`).
    fn glass_uniform(&self) -> GlassUniform {
        let (w, h) = view_extent(&self.state.render);
        if !self.state.render.surface_mode.is_glass() {
            return GlassUniform::disabled(w, h);
        }
        glass_uniform_for(
            &self.islands(),
            self.window_size.0,
            self.window_size.1,
            w,
            h,
            &self.spring,
            self.gesture_active(),
        )
    }

    fn rerender_viewport(&mut self) {
        self.renderer.set_glass(self.glass_uniform());
        match self.renderer.render_frame(&self.state.render) {
            Ok(frame) => match rgba_to_render_image(frame.width, frame.height, &frame.rgba) {
                Ok(image) => {
                    self.frame = frame;
                    self.frame_image = image;
                }
                Err(err) => {
                    self.state.status_line = format!("Erreur image GPUI : {err}");
                }
            },
            Err(err) => {
                self.state.status_line = format!("Erreur rendu Metal : {err}");
            }
        }
    }

    /// Rejoue seulement la passe de verre si les îlots ont changé (aucun rendu 3D, aucune
    /// réallocation de cible).
    fn refresh_glass(&mut self) {
        let uniform = self.glass_uniform();
        if *self.renderer.glass_uniform() == uniform {
            return;
        }
        self.renderer.set_glass(uniform);
        if let Err(err) = self.renderer.recompose_glass(&mut self.frame) {
            self.state.status_line = format!("Erreur verre liquide : {err}");
            return;
        }
        match rgba_to_render_image(self.frame.width, self.frame.height, &self.frame.rgba) {
            Ok(image) => self.frame_image = image,
            Err(err) => self.state.status_line = format!("Erreur image GPUI : {err}"),
        }
    }

    /// Suit la taille réelle de la fenêtre : seul un redimensionnement change le rapport de
    /// la vue 3D (changement de viewport dans la cible pré-allouée).
    fn sync_window(&mut self, window: &Window) {
        let vp = window.viewport_size();
        let size = (f32::from(vp.width).max(1.0), f32::from(vp.height).max(1.0));
        self.state.chrome.fullscreen = window.is_fullscreen();
        if (size.0 - self.window_size.0).abs() > 0.5 || (size.1 - self.window_size.1).abs() > 0.5 {
            self.window_size = size;
            self.state.render.view_aspect = size.0 / size.1;
            if self.state.context_menu.open {
                self.state.context_menu.open_at(
                    self.state.context_menu.anchor_x,
                    self.state.context_menu.anchor_y,
                    size.0,
                    size.1,
                );
            }
            self.rerender_viewport();
        }
    }

    fn toggle_fullscreen(&mut self, window: &mut Window) {
        window.toggle_fullscreen();
        self.state.status_line = if self.state.chrome.fullscreen {
            "Sortie du plein écran".to_owned()
        } else {
            "Plein écran (F ou Échap pour revenir)".to_owned()
        };
    }

    fn undo(&mut self) {
        match self.renderer.undo_last_stroke() {
            Ok(true) => {
                self.state.undo_stroke();
                self.rerender_viewport();
            }
            _ => self.state.status_line = "Aucun geste à annuler".to_owned(),
        }
    }

    fn redo(&mut self) {
        match self.renderer.redo_last_stroke() {
            Ok(true) => {
                self.state.brush.stroke_count = self.state.brush.stroke_count.saturating_add(1);
                self.state.status_line =
                    format!("Geste rétabli ({} dépôts)", self.state.brush.stroke_count);
                self.rerender_viewport();
            }
            _ => self.state.status_line = "Aucun geste à rétablir".to_owned(),
        }
    }

    fn reset_makeup(&mut self) {
        let _ = self.renderer.reset_demo_look();
        self.state.reset_makeup();
        self.painted_steps = [false; 6];
        self.rerender_viewport();
    }

    /// Fenêtre logique → NDC `[-1, 1]²` : la vue 3D couvre toute la fenêtre (même rapport).
    fn window_pos_to_viewport_ndc(
        x: f32,
        y: f32,
        window_w: f32,
        window_h: f32,
    ) -> Option<(f32, f32)> {
        let local_x = x / window_w.max(1.0);
        let local_y = y / window_h.max(1.0);
        if !(0.0..=1.0).contains(&local_x) || !(0.0..=1.0).contains(&local_y) {
            return None;
        }
        Some((local_x * 2.0 - 1.0, 1.0 - local_y * 2.0))
    }

    fn apply_paint_at_window_pos(&mut self, x: f32, y: f32, cx: &mut Context<Self>) {
        let (ww, wh) = self.window_size;
        let Some((ndc_x, ndc_y)) = Self::window_pos_to_viewport_ndc(x, y, ww, wh) else {
            return;
        };

        match self.renderer.paint_at_ndc(ndc_x, ndc_y, &self.state) {
            Ok(Some(hit)) if hit.on_face_atlas => {
                self.state.brush.consume_stamp();
                self.painted_steps[self.state.step.index()] = true;
                self.last_paint_pos = Some((x, y));
                self.rerender_viewport();
                self.state.status_line = format!(
                    "{} UV({:.2},{:.2}) · {} dépôts",
                    self.state.brush.tool.dock_label(),
                    hit.uv_canonical[0],
                    hit.uv_canonical[1],
                    self.state.brush.stroke_count
                );
            }
            Ok(Some(_)) => {
                self.state.status_line = "Zone hors atlas facial canonique".to_owned();
            }
            Ok(None) => {}
            Err(err) => {
                self.state.status_line = format!("Erreur pinceau GPU : {err}");
            }
        }
        cx.notify();
    }

    fn handle_left_down(&mut self, event: &MouseDownEvent, cx: &mut Context<Self>) {
        if self.state.context_menu.open || self.state.chrome.step_menu_open {
            self.state.close_context_menu();
            self.state.chrome.step_menu_open = false;
            self.refresh_glass();
            cx.notify();
            return;
        }
        // Le tiroir se replie au premier appui sur le visage, sauf s'il est épinglé.
        if self.state.left_panel_open && !self.state.chrome.options_pinned {
            self.state.left_panel_open = false;
        }
        let x = f32::from(event.position.x);
        let y = f32::from(event.position.y);
        if self.state.brush.tool.paints() && self.state.step.paints() {
            self.painting_active = true;
            self.last_paint_pos = None;
            self.apply_paint_at_window_pos(x, y, cx);
        } else {
            self.left_orbit = Some((x, y));
        }
        self.refresh_glass();
        cx.notify();
    }

    fn handle_left_up(&mut self, cx: &mut Context<Self>) {
        let was_active = self.gesture_active() || self.state.chrome.capsule_drag.is_some();
        if self.state.chrome.capsule_drag.take().is_some() {
            self.spring.release();
        }
        self.painting_active = false;
        self.last_paint_pos = None;
        self.left_orbit = None;
        if was_active {
            self.refresh_glass();
            cx.notify();
        }
    }

    fn handle_right_down(&mut self, event: &MouseDownEvent) {
        let now = self.now_ms();
        self.state.right_click.begin(
            f32::from(event.position.x),
            f32::from(event.position.y),
            now,
        );
    }

    fn handle_right_up(&mut self, event: &MouseUpEvent, cx: &mut Context<Self>) {
        let now = self.now_ms();
        let was_orbit = self.state.right_click.dragging_orbit;
        let outcome = self.state.right_click.finish(
            f32::from(event.position.x),
            f32::from(event.position.y),
            now,
        );
        if let RightClickOutcome::OpenContextMenu { x, y } = outcome {
            let (ww, wh) = self.window_size;
            self.state.open_context_menu(x, y, ww, wh);
        }
        if was_orbit || matches!(outcome, RightClickOutcome::OpenContextMenu { .. }) {
            self.refresh_glass();
            cx.notify();
        }
    }

    fn orbit_by(&mut self, dx: f32, dy: f32, cx: &mut Context<Self>) {
        if dx.abs() <= 0.01 && dy.abs() <= 0.01 {
            return;
        }
        self.state.render.camera.orbit(dx, dy);
        self.rerender_viewport();
        self.state.status_line = format!(
            "Orbite {:.0}° / {:.0}° · d={:.2}",
            self.state.render.camera.azimuth_rad.to_degrees(),
            self.state.render.camera.elevation_rad.to_degrees(),
            self.state.render.camera.distance
        );
        cx.notify();
    }

    fn handle_mouse_move(&mut self, event: &MouseMoveEvent, cx: &mut Context<Self>) {
        let x = f32::from(event.position.x);
        let y = f32::from(event.position.y);

        // 0. Capsule : glisser de taille ou ressort élastique du verre.
        if let Some(drag) = self.state.chrome.capsule_drag {
            match drag {
                CapsuleDrag::Size {
                    start_x,
                    start_radius,
                } => {
                    let target = start_radius + (x - start_x) * CAPSULE_SIZE_DRAG_GAIN;
                    let delta = target - self.state.brush.radius_px;
                    if delta.abs() > 0.05 {
                        self.state.step_radius(delta);
                        self.state.status_line =
                            format!("Taille : ≈ {:.0} mm", self.state.brush_diameter_mm());
                    }
                    self.spring.drag((x - start_x) * 0.25, 0.0);
                }
                CapsuleDrag::Press { start_x, start_y } => {
                    self.spring.drag(x - start_x, y - start_y);
                }
            }
            cx.notify();
            return;
        }

        // 1. Clic droit maintenu : orbite dès >= 5 px ou >= 350 ms.
        if self.state.right_click.active {
            let now = self.now_ms();
            if let Some((dx, dy)) = self.state.right_click.on_move(x, y, now) {
                if self.state.context_menu.open {
                    self.state.close_context_menu();
                }
                self.orbit_by(dx, dy, cx);
            }
            return;
        }

        // 2. Outil Rotation : clic gauche glissé = orbite.
        if let Some((lx, ly)) = self.left_orbit {
            self.left_orbit = Some((x, y));
            self.orbit_by(x - lx, y - ly, cx);
            return;
        }

        // 3. Clic gauche maintenu : peinture 3D continue le long du curseur.
        if self.painting_active {
            let should_stamp = match self.last_paint_pos {
                Some((lx, ly)) => (x - lx).hypot(y - ly) >= PAINT_DRAG_SPACING_PX,
                None => true,
            };
            if should_stamp {
                self.apply_paint_at_window_pos(x, y, cx);
            }
        }
    }

    fn handle_scroll_wheel(&mut self, event: &ScrollEvent, cx: &mut Context<Self>) {
        let delta_steps = match event.delta {
            ScrollDelta::Pixels(pt) => f32::from(pt.y) / 48.0,
            ScrollDelta::Lines(pt) => pt.y * 0.65,
        };
        if delta_steps.abs() < 1e-4 {
            return;
        }
        self.state.render.camera.zoom(delta_steps);
        self.rerender_viewport();
        self.state.status_line =
            format!("Zoom orbital · d={:.2}", self.state.render.camera.distance);
        cx.notify();
    }

    fn handle_capsule_wheel(&mut self, event: &ScrollEvent, cx: &mut Context<Self>) {
        let px_delta = match event.delta {
            ScrollDelta::Pixels(pt) => f32::from(pt.y) + f32::from(pt.x),
            ScrollDelta::Lines(pt) => (pt.y + pt.x) * CAPSULE_WHEEL_STEP_PX,
        };
        self.wheel_accum += px_delta;
        if self.wheel_accum.abs() >= CAPSULE_WHEEL_STEP_PX {
            let dir = if self.wheel_accum > 0.0 { -1 } else { 1 };
            self.wheel_accum = 0.0;
            self.state.cycle_tool(dir);
            self.spring.press();
            self.spring.release();
            cx.notify();
        }
    }

    fn handle_key(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let mods = event.keystroke.modifiers;
        match event.keystroke.key.as_str() {
            "escape" => {
                if self.state.context_menu.open || self.state.chrome.step_menu_open {
                    self.state.close_context_menu();
                    self.state.chrome.step_menu_open = false;
                    self.refresh_glass();
                } else if self.state.chrome.fullscreen {
                    self.toggle_fullscreen(window);
                }
            }
            "z" if mods.platform && mods.shift => self.redo(),
            "z" if mods.platform => self.undo(),
            "f" if !mods.platform => self.toggle_fullscreen(window),
            "tab" => {
                self.state.cycle_tool(if mods.shift { -1 } else { 1 });
                self.spring.press();
                self.spring.release();
            }
            "r" => {
                self.state.reset_camera();
                self.rerender_viewport();
            }
            "[" => self.state.step_radius(-4.0),
            "]" => self.state.step_radius(4.0),
            "m" | "h" => {
                self.state.toggle_mirror();
                self.rerender_viewport();
            }
            _ => return,
        }
        cx.notify();
    }

    fn animate_spring(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.spring.settled() {
            self.spring_clock = None;
            return;
        }
        if cx.reduce_motion() {
            self.spring.snap();
            self.spring_clock = None;
        } else {
            let now = Instant::now();
            let dt = self
                .spring_clock
                .map_or(1.0 / 60.0, |t| now.duration_since(t).as_secs_f32());
            self.spring_clock = Some(now);
            self.spring.step(dt);
            window.request_animation_frame();
        }
        self.refresh_glass();
    }

    fn island_opacity(&self, id: IslandId) -> f32 {
        if id != IslandId::Capsule && self.gesture_active() {
            GESTURE_ISLAND_OPACITY
        } else {
            1.0
        }
    }

    fn render_status_island(&self, island: &Island, palette: LiquidGlassPalette) -> Stateful<Div> {
        island_shell(
            "island-status",
            island,
            palette,
            self.island_opacity(island.id),
        )
        .px(px(12.0))
        .flex()
        .flex_row()
        .items_center()
        .gap(px(8.0))
        // La pilule de titre sert de poignée de déplacement de la fenêtre.
        .on_mouse_down(MouseButton::Left, |_, window, cx| {
            cx.stop_propagation();
            window.start_window_move();
        })
        .child(
            div()
                .flex_none()
                .text_xs()
                .font_semibold()
                .text_color(palette.text_primary())
                .child("Makeup Lab 3D"),
        )
        .child(
            div()
                .flex_1()
                .min_w(px(0.0))
                .truncate()
                .text_xs()
                .text_color(palette.text_secondary())
                .child(self.state.status_line.clone()),
        )
    }

    fn render_step_rail(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let mut rail = island_shell(
            "island-steps",
            island,
            palette,
            self.island_opacity(island.id),
        )
        .py(px(8.0))
        .flex()
        .flex_col()
        .items_center()
        .gap(px(4.0));
        for step in StudioStep::ALL {
            let active = self.state.step == step;
            let painted = self.painted_steps[step.index()];
            rail = rail.child(
                icon_button(
                    SharedString::from(format!("rail-{step:?}")),
                    step.glyph(),
                    active,
                    palette,
                )
                .relative()
                .when(painted, |b| {
                    b.child(
                        div()
                            .absolute()
                            .right(px(4.0))
                            .top(px(4.0))
                            .size(px(6.0))
                            .rounded_full()
                            .bg(palette.focus_ring()),
                    )
                })
                .on_hover(cx.listener(move |view, hovered: &bool, _, cx| {
                    if *hovered {
                        view.state.status_line = format!("Étape : {}", step.label());
                        cx.notify();
                    }
                }))
                .on_click(cx.listener(move |view, _, _, cx| {
                    view.select_step(step, cx);
                })),
            );
        }
        rail
    }

    fn render_top_actions(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let options_open = self.state.left_panel_open;
        let fullscreen = self.state.chrome.fullscreen;
        island_shell(
            "island-actions",
            island,
            palette,
            self.island_opacity(island.id),
        )
        .px(px(8.0))
        .flex()
        .flex_row()
        .items_center()
        .gap(px(4.0))
        .child(
            icon_button("top-undo", "↶", false, palette).on_click(cx.listener(|view, _, _, cx| {
                view.undo();
                cx.notify();
            })),
        )
        .child(
            icon_button("top-redo", "↷", false, palette).on_click(cx.listener(|view, _, _, cx| {
                view.redo();
                cx.notify();
            })),
        )
        .child(
            icon_button("top-reset", "↺", false, palette).on_click(cx.listener(
                |view, _, _, cx| {
                    view.reset_makeup();
                    cx.notify();
                },
            )),
        )
        .child(
            icon_button("top-options", "⚙", options_open, palette).on_click(cx.listener(
                |view, _, _, cx| {
                    let open = !view.state.left_panel_open;
                    view.set_options_open(open, cx);
                },
            )),
        )
        .child(
            icon_button("top-fullscreen", "⛶", fullscreen, palette).on_click(cx.listener(
                |view, _, window, cx| {
                    view.toggle_fullscreen(window);
                    cx.notify();
                },
            )),
        )
    }

    fn render_brush_dock(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let current_tool = self.state.brush.tool;
        let paints = self.state.step.paints();
        let reserve_label = format!("{:.0} %", self.state.brush.reserve * 100.0);
        let mut dock = island_shell(
            "island-dock",
            island,
            palette,
            self.island_opacity(island.id),
        )
        .p(px(6.0))
        .flex()
        .flex_col()
        .gap(px(5.0));
        for tool in BrushTool::ALL {
            let enabled = paints || !tool.paints();
            let id = SharedString::from(format!("dock-{tool:?}"));
            dock = dock.child(
                dock_button(
                    id,
                    tool.short_glyph(),
                    tool.dock_label(),
                    current_tool == tool,
                    palette,
                )
                .when(!enabled, |b| b.opacity(0.35))
                .on_click(cx.listener(move |view, _, _, cx| {
                    view.state.set_tool(tool);
                    cx.notify();
                })),
            );
        }
        dock.child(
            dock_button("dock-reload", &reserve_label, "Recharger", false, palette).on_click(
                cx.listener(|view, _, _, cx| {
                    view.state.reload_brush();
                    cx.notify();
                }),
            ),
        )
    }

    fn render_capsule(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let step = self.state.step;
        let product = self.state.active_product();
        let tool = self.state.brush.tool;
        let symmetry = self.state.brush.symmetry;
        let reserve = self.state.brush.reserve;
        let size_label = format!("≈ {:.0} mm", self.state.brush_diameter_mm());
        let deformed = self.spring.deform_rect(island.rect());
        // Le contenu suit le décalage élastique du verre, sans être étiré.
        let positioned = Island {
            x: island.x + (deformed[0] + deformed[2] * 0.5 - (island.x + island.w * 0.5)),
            y: island.y + (deformed[1] + deformed[3] * 0.5 - (island.y + island.h * 0.5)),
            ..*island
        };
        let anchor = (
            island.x + island.w - CONTEXT_MENU_WIDTH_PX,
            island.y - CONTEXT_MENU_HEIGHT_PX - 12.0,
        );

        let product_segment = match product {
            Some(p) => div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(8.0))
                .child(
                    div()
                        .size(px(18.0))
                        .rounded_full()
                        .bg(rgba(p.swatch_hex))
                        .border_1()
                        .border_color(palette.border()),
                )
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .child(
                            div()
                                .text_xs()
                                .font_semibold()
                                .text_color(palette.text_primary())
                                .child(p.name),
                        )
                        .child(div().text_xs().text_color(palette.text_secondary()).child(
                            if reserve < 0.999 {
                                format!("{} · réserve {:.0} %", p.finish, reserve * 100.0)
                            } else {
                                p.finish.to_owned()
                            },
                        )),
                ),
            None => div()
                .text_xs()
                .font_semibold()
                .text_color(palette.text_primary())
                .child("Rotation seule"),
        };

        island_shell("island-capsule", &positioned, palette, 1.0)
            .px(px(8.0))
            .flex()
            .flex_row()
            .items_center()
            .gap(px(2.0))
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|view, event: &MouseDownEvent, _, cx| {
                    cx.stop_propagation();
                    if view.state.chrome.capsule_drag.is_none() {
                        view.state.chrome.capsule_drag = Some(CapsuleDrag::Press {
                            start_x: f32::from(event.position.x),
                            start_y: f32::from(event.position.y),
                        });
                    }
                    view.spring.press();
                    cx.notify();
                }),
            )
            .on_scroll(cx.listener(|view, event: &ScrollEvent, _, cx| {
                cx.stop_propagation();
                view.handle_capsule_wheel(event, cx);
            }))
            .child(
                capsule_segment("cap-step", palette, self.state.chrome.step_menu_open)
                    .child(div().text_sm().child(step.glyph()))
                    .child(div().text_xs().font_semibold().child(step.label()))
                    .on_click(cx.listener(|view, _, _, cx| {
                        view.state.toggle_step_menu();
                        view.refresh_glass();
                        cx.notify();
                    })),
            )
            .child(vertical_divider(palette))
            .child(
                capsule_segment("cap-product", palette, false)
                    .flex_1()
                    .min_w(px(0.0))
                    .child(product_segment)
                    .on_click(cx.listener(|view, _, _, cx| {
                        view.state.cycle_product(1);
                        cx.notify();
                    })),
            )
            .child(vertical_divider(palette))
            .child(
                capsule_segment("cap-tool", palette, false)
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.focus_ring())
                            .child(tool.short_glyph()),
                    )
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.text_primary())
                            .child(tool.action_label()),
                    )
                    .on_click(cx.listener(|view, _, _, cx| {
                        view.state.cycle_tool(1);
                        cx.notify();
                    })),
            )
            .child(vertical_divider(palette))
            .child(
                capsule_segment("cap-size", palette, false)
                    .cursor_ew_resize()
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.text_primary())
                            .child(size_label),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|view, event: &MouseDownEvent, _, _| {
                            view.state.chrome.capsule_drag = Some(CapsuleDrag::Size {
                                start_x: f32::from(event.position.x),
                                start_radius: view.state.brush.radius_px,
                            });
                        }),
                    ),
            )
            .child(
                capsule_segment("cap-mirror", palette, symmetry)
                    .child(div().text_sm().child("⇋"))
                    .on_click(cx.listener(|view, _, _, cx| {
                        view.state.toggle_symmetry();
                        cx.notify();
                    })),
            )
            .child(
                capsule_segment("cap-menu", palette, self.state.context_menu.open)
                    .child(
                        div()
                            .text_sm()
                            .text_color(palette.text_primary())
                            .child("⌄"),
                    )
                    .on_click(cx.listener(move |view, _, _, cx| {
                        if view.state.context_menu.open {
                            view.state.close_context_menu();
                        } else {
                            let (ww, wh) = view.window_size;
                            view.state.open_context_menu(anchor.0, anchor.1, ww, wh);
                        }
                        view.refresh_glass();
                        cx.notify();
                    })),
            )
    }

    fn render_step_menu(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let mut menu = island_shell("island-step-menu", island, palette, 1.0)
            .p(px(8.0))
            .flex()
            .flex_col();
        for step in StudioStep::ALL {
            let active = self.state.step == step;
            let detail = step.products().first().map_or("Rotation seule", |p| p.name);
            menu = menu.child(
                div()
                    .id(SharedString::from(format!("step-menu-{step:?}")))
                    .cursor_pointer()
                    .h(px(40.0))
                    .px(px(10.0))
                    .rounded(px(12.0))
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(10.0))
                    .when(active, |row| row.bg(palette.active_bg()))
                    .hover(move |style| {
                        if active {
                            style
                        } else {
                            style.bg(palette.hover_bg())
                        }
                    })
                    .child(
                        div()
                            .text_sm()
                            .text_color(if active {
                                palette.active_text()
                            } else {
                                palette.text_primary()
                            })
                            .child(step.glyph()),
                    )
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(if active {
                                palette.active_text()
                            } else {
                                palette.text_primary()
                            })
                            .child(step.label()),
                    )
                    .child(
                        div()
                            .flex_1()
                            .text_xs()
                            .text_color(if active {
                                palette.active_text()
                            } else {
                                palette.text_secondary()
                            })
                            .child(detail),
                    )
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.select_step(step, cx);
                    })),
            );
        }
        menu
    }

    fn render_graphics_panel(
        &self,
        palette: LiquidGlassPalette,
        shell: &NativeShellProfile,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let r = &self.state.render;
        let sections = &self.state.sections;

        let glass_active = r.surface_mode.is_glass();
        let pinned = self.state.chrome.options_pinned;
        div()
            .id("graphics-panel")
            .size_full()
            .overflow_y_scroll()
            .p(px(11.0))
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.text_primary())
                            .child("Options graphiques"),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(palette.text_secondary())
                            .child(format!(
                                "{}×{} · {:.1} ms",
                                self.frame.width, self.frame.height, self.frame.render_ms
                            )),
                    ),
            )
            .child(
                div()
                    .flex()
                    .flex_row()
                    .flex_wrap()
                    .gap(px(4.0))
                    .child(
                        action_chip("opt-surface", r.surface_mode.label(), glass_active, palette)
                            .on_click(cx.listener(|view, _, _, cx| {
                                view.toggle_surface_mode(cx);
                            })),
                    )
                    .child(
                        action_chip("opt-pin", "Épingler", pinned, palette).on_click(cx.listener(
                            |view, _, _, cx| {
                                view.state.chrome.options_pinned =
                                    !view.state.chrome.options_pinned;
                                cx.notify();
                            },
                        )),
                    )
                    .child(
                        action_chip("opt-reframe", "Recadrer (R)", false, palette).on_click(
                            cx.listener(|view, _, _, cx| {
                                view.state.reset_camera();
                                view.rerender_viewport();
                                cx.notify();
                            }),
                        ),
                    ),
            )
            .child(divider(palette))
            // Section 1 : Matériaux & Avatar (Lot 38b / 39b)
            .child(
                section_header(
                    "sec-materials",
                    "Matériaux & Avatar",
                    sections.is_open(GraphicsSection::MaterialsAvatar),
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.toggle_section(GraphicsSection::MaterialsAvatar);
                    cx.notify();
                })),
            )
            .when(
                sections.is_open(GraphicsSection::MaterialsAvatar),
                |panel| {
                    let mut jewelry_row = div().flex().flex_row().flex_wrap().gap(px(4.0));
                    for choice in JewelryChoice::ALL {
                        let id = format!("jewel-{choice:?}");
                        jewelry_row = jewelry_row.child(
                            action_chip(id, choice.label(), r.jewelry_mode == choice, palette)
                                .on_click(cx.listener(move |view, _, _, cx| {
                                    view.state.render.jewelry_mode = choice;
                                    view.state.status_line = format!("Bijoux : {}", choice.label());
                                    view.rerender_viewport();
                                    cx.notify();
                                })),
                        );
                    }

                    panel.child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(5.0))
                            .pl(px(4.0))
                            .child(setting_toggle_row(
                                "opt-heterochromia",
                                "Hétérochromie (+X / −X)",
                                r.heterochromia,
                                palette,
                                cx.listener(|view, _, _, cx| {
                                    view.state.render.toggle_heterochromia();
                                    view.rerender_viewport();
                                    cx.notify();
                                }),
                            ))
                            .child(
                                div()
                                    .flex()
                                    .flex_row()
                                    .items_center()
                                    .justify_between()
                                    .gap(px(6.0))
                                    .child(
                                        action_chip(
                                            "opt-eye-left",
                                            &format!("G (+X) : {}", r.left_eye_color.label()),
                                            r.heterochromia,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.cycle_left_eye_color();
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(
                                        action_chip(
                                            "opt-eye-right",
                                            &format!("D (−X) : {}", r.right_eye_color.label()),
                                            r.heterochromia,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.cycle_right_eye_color();
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    ),
                            )
                            .child(
                                div()
                                    .flex()
                                    .flex_row()
                                    .items_center()
                                    .justify_between()
                                    .gap(px(4.0))
                                    .child(
                                        action_chip("opt-hair", "Cheveux", r.show_hair, palette)
                                            .on_click(cx.listener(|view, _, _, cx| {
                                                view.state.render.show_hair =
                                                    !view.state.render.show_hair;
                                                view.rerender_viewport();
                                                cx.notify();
                                            })),
                                    )
                                    .child(
                                        action_chip(
                                            "opt-hair-tint",
                                            r.hair_tint.label(),
                                            false,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.hair_tint =
                                                    view.state.render.hair_tint.next();
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(
                                        action_chip(
                                            "opt-lashes",
                                            "Cils",
                                            r.show_eyelashes,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.show_eyelashes =
                                                    !view.state.render.show_eyelashes;
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(
                                        action_chip(
                                            "opt-jewelry",
                                            "Bijoux",
                                            r.show_jewelry,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.show_jewelry =
                                                    !view.state.render.show_jewelry;
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    ),
                            )
                            .child(
                                div()
                                    .flex()
                                    .flex_row()
                                    .flex_wrap()
                                    .gap(px(4.0))
                                    .child(
                                        action_chip(
                                            "opt-hair-mode-cards",
                                            HairRenderMode::Cards.label(),
                                            r.hair_mode == HairRenderMode::Cards,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.hair_mode = HairRenderMode::Cards;
                                                view.state.status_line = format!(
                                                    "Cheveux : {}",
                                                    HairRenderMode::Cards.label()
                                                );
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(
                                        action_chip(
                                            "opt-hair-mode-strands",
                                            HairRenderMode::Strands.label(),
                                            r.hair_mode == HairRenderMode::Strands,
                                            palette,
                                        )
                                        .on_click(
                                            cx.listener(|view, _, _, cx| {
                                                view.state.render.hair_mode =
                                                    HairRenderMode::Strands;
                                                view.state.status_line = format!(
                                                    "Cheveux : {}",
                                                    view.renderer.strand_source_label()
                                                );
                                                view.rerender_viewport();
                                                cx.notify();
                                            }),
                                        ),
                                    ),
                            )
                            .child(jewelry_row),
                    )
                },
            )
            .child(divider(palette))
            // Section 2 : Rendu & Peau PBR
            .child(
                section_header(
                    "sec-skin",
                    "Rendu & Peau PBR",
                    sections.is_open(GraphicsSection::SkinPbr),
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.toggle_section(GraphicsSection::SkinPbr);
                    cx.notify();
                })),
            )
            .when(sections.is_open(GraphicsSection::SkinPbr), |panel| {
                panel.child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(5.0))
                        .pl(px(4.0))
                        .child(setting_toggle_row(
                            "opt-skin-details",
                            "Détails de peau (Epic)",
                            r.skin_details,
                            palette,
                            cx.listener(|view, _, _, cx| {
                                view.state.render.skin_details = !view.state.render.skin_details;
                                view.rerender_viewport();
                                cx.notify();
                            }),
                        ))
                        .child(setting_stepper_row(
                            "opt-sebum",
                            "Sébum cutané",
                            format!("{:.0} %", r.sebum_level * 100.0),
                            palette,
                            cx.listener(|view, _, _, cx| {
                                view.state.render.step_sebum(-0.10);
                                view.rerender_viewport();
                                cx.notify();
                            }),
                            cx.listener(|view, _, _, cx| {
                                view.state.render.step_sebum(0.10);
                                view.rerender_viewport();
                                cx.notify();
                            }),
                        ))
                        .child(setting_toggle_row(
                            "opt-lip-folds",
                            "Plis labiaux & gloss",
                            r.lip_folds,
                            palette,
                            cx.listener(|view, _, _, cx| {
                                view.state.render.lip_folds = !view.state.render.lip_folds;
                                view.rerender_viewport();
                                cx.notify();
                            }),
                        )),
                )
            })
            .child(divider(palette))
            // Section 3 : Éclairage & Tone Mapping
            .child(
                section_header(
                    "sec-lighting",
                    "Éclairage & Tone Mapping",
                    sections.is_open(GraphicsSection::LightingTone),
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.toggle_section(GraphicsSection::LightingTone);
                    cx.notify();
                })),
            )
            .when(sections.is_open(GraphicsSection::LightingTone), |panel| {
                let mut preset_row = div().flex().flex_row().flex_wrap().gap(px(4.0));
                for preset in LightingPreset::ALL {
                    let id = format!("preset-{preset:?}");
                    preset_row = preset_row.child(
                        action_chip(id, preset.label(), r.lighting == preset, palette).on_click(
                            cx.listener(move |view, _, _, cx| {
                                view.state.render.lighting = preset;
                                view.state.status_line = format!("Éclairage : {}", preset.label());
                                view.rerender_viewport();
                                cx.notify();
                            }),
                        ),
                    );
                }

                panel.child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(5.0))
                        .pl(px(4.0))
                        .child(preset_row)
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .items_center()
                                .justify_between()
                                .child(
                                    div()
                                        .text_xs()
                                        .text_color(palette.text_secondary())
                                        .child("Tone Mapping"),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .gap(px(4.0))
                                        .child(
                                            action_chip(
                                                "tm-neutral",
                                                ToneMappingChoice::Neutral.label(),
                                                r.tone_mapping == ToneMappingChoice::Neutral,
                                                palette,
                                            )
                                            .on_click(
                                                cx.listener(|view, _, _, cx| {
                                                    view.state.render.tone_mapping =
                                                        ToneMappingChoice::Neutral;
                                                    view.rerender_viewport();
                                                    cx.notify();
                                                }),
                                            ),
                                        )
                                        .child(
                                            action_chip(
                                                "tm-agx",
                                                ToneMappingChoice::AgX.label(),
                                                r.tone_mapping == ToneMappingChoice::AgX,
                                                palette,
                                            )
                                            .on_click(
                                                cx.listener(|view, _, _, cx| {
                                                    view.state.render.tone_mapping =
                                                        ToneMappingChoice::AgX;
                                                    view.rerender_viewport();
                                                    cx.notify();
                                                }),
                                            ),
                                        ),
                                ),
                        ),
                )
            })
            .child(divider(palette))
            // Section 4 : Visage vivant & Salon
            .child(
                section_header(
                    "sec-salon",
                    "Visage vivant & Salon",
                    sections.is_open(GraphicsSection::LivingFaceSalon),
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.toggle_section(GraphicsSection::LivingFaceSalon);
                    cx.notify();
                })),
            )
            .when(
                sections.is_open(GraphicsSection::LivingFaceSalon),
                |panel| {
                    panel.child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(5.0))
                            .pl(px(4.0))
                            .child(setting_toggle_row(
                                "opt-living-face",
                                "Visage vivant (face-motion-v1)",
                                r.living_face,
                                palette,
                                cx.listener(|view, _, _, cx| {
                                    view.state.render.living_face = !view.state.render.living_face;
                                    cx.notify();
                                }),
                            ))
                            .child(setting_toggle_row(
                                "opt-salon-mirror",
                                "Miroir de loge",
                                r.dressing_mirror,
                                palette,
                                cx.listener(|view, _, _, cx| {
                                    view.state.toggle_mirror();
                                    view.rerender_viewport();
                                    cx.notify();
                                }),
                            )),
                    )
                },
            )
            .child(divider(palette))
            // Section 5 : Performance
            .child(
                section_header(
                    "sec-perf",
                    "Performance",
                    sections.is_open(GraphicsSection::Performance),
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.toggle_section(GraphicsSection::Performance);
                    cx.notify();
                })),
            )
            .when(sections.is_open(GraphicsSection::Performance), |panel| {
                panel.child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(4.0))
                        .pl(px(4.0))
                        .child(metric_row(
                            "Temps GPU Metal",
                            format!("{:.2} ms", self.frame.render_ms),
                            palette,
                        ))
                        .child(metric_row(
                            "Maillage actif",
                            format!("{} sommets", self.frame.skin_vertices),
                            palette,
                        ))
                        .child(metric_row(
                            "Rendu cheveux",
                            match r.hair_mode {
                                HairRenderMode::Cards => HairRenderMode::Cards.label().to_owned(),
                                HairRenderMode::Strands => {
                                    format!("Mèches 3D ({})", self.renderer.strand_count())
                                }
                            },
                            palette,
                        ))
                        .child(metric_row(
                            "Verre studio-glass-v1",
                            if self.frame.glass_shapes > 0 {
                                format!(
                                    "{} formes · {:.2} ms",
                                    self.frame.glass_shapes, self.frame.glass_ms
                                )
                            } else {
                                "Opaque (repli)".to_owned()
                            },
                            palette,
                        ))
                        .child(metric_row(
                            "Allocations cible",
                            format!("{} (dynamique)", self.frame.allocation_count),
                            palette,
                        ))
                        .child(metric_row(
                            "Native Shell",
                            shell.backdrop_material.to_owned(),
                            palette,
                        ))
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .items_center()
                                .justify_between()
                                .child(
                                    div()
                                        .text_xs()
                                        .text_color(palette.text_secondary())
                                        .child("Résolution viewport"),
                                )
                                .child(
                                    action_chip(
                                        "opt-res",
                                        &format!("{}×{}", self.frame.width, self.frame.height),
                                        false,
                                        palette,
                                    )
                                    .on_click(cx.listener(
                                        |view, _, _, cx| {
                                            view.state.render.cycle_resolution();
                                            view.rerender_viewport();
                                            cx.notify();
                                        },
                                    )),
                                ),
                        )
                        .child(setting_toggle_row(
                            "opt-120fps",
                            "Objectif ProMotion 120 Hz",
                            r.target_fps_120,
                            palette,
                            cx.listener(|view, _, _, cx| {
                                view.state.render.target_fps_120 =
                                    !view.state.render.target_fps_120;
                                cx.notify();
                            }),
                        )),
                )
            })
    }

    fn render_context_menu(
        &self,
        island: &Island,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let menu = island;
        let brush = self.state.brush;

        div()
            .id("brush-context-menu")
            .absolute()
            .left(px(menu.x))
            .top(px(menu.y))
            .w(px(menu.w))
            .h(px(menu.h))
            .p(px(12.0))
            .flex()
            .flex_col()
            .gap(px(9.0))
            .rounded(px(menu.radius))
            .bg(palette.island_bg())
            .border_1()
            .border_color(palette.border())
            .on_mouse_down(MouseButton::Left, |_, _, cx| {
                cx.stop_propagation();
            })
            .on_mouse_down(MouseButton::Right, |_, _, cx| {
                cx.stop_propagation();
            })
            .on_mouse_up(MouseButton::Right, |_, _, cx| {
                cx.stop_propagation();
            })
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.text_primary())
                            .child("Réglages pinceau"),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(palette.focus_ring())
                            .child("Échap"),
                    ),
            )
            .child(divider(palette))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .gap(px(4.0))
                    .child(
                        action_chip(
                            "ctx-tool-deposit",
                            BrushTool::Deposit.action_label(),
                            brush.tool == BrushTool::Deposit,
                            palette,
                        )
                        .on_click(cx.listener(|view, _, _, cx| {
                            view.state.set_tool(BrushTool::Deposit);
                            cx.notify();
                        })),
                    )
                    .child(
                        action_chip(
                            "ctx-tool-blend",
                            BrushTool::Blend.action_label(),
                            brush.tool == BrushTool::Blend,
                            palette,
                        )
                        .on_click(cx.listener(|view, _, _, cx| {
                            view.state.set_tool(BrushTool::Blend);
                            cx.notify();
                        })),
                    )
                    .child(
                        action_chip(
                            "ctx-tool-erase",
                            BrushTool::Erase.action_label(),
                            brush.tool == BrushTool::Erase,
                            palette,
                        )
                        .on_click(cx.listener(|view, _, _, cx| {
                            view.state.set_tool(BrushTool::Erase);
                            cx.notify();
                        })),
                    ),
            )
            .child(setting_stepper_row(
                "ctx-radius",
                "Taille",
                format!("{:.0} px", brush.radius_px),
                palette,
                cx.listener(|view, _, _, cx| {
                    view.state.step_radius(-6.0);
                    cx.notify();
                }),
                cx.listener(|view, _, _, cx| {
                    view.state.step_radius(6.0);
                    cx.notify();
                }),
            ))
            .child(setting_stepper_row(
                "ctx-opacity",
                "Opacité",
                format!("{:.0} %", brush.opacity * 100.0),
                palette,
                cx.listener(|view, _, _, cx| {
                    view.state.step_opacity(-0.10);
                    cx.notify();
                }),
                cx.listener(|view, _, _, cx| {
                    view.state.step_opacity(0.10);
                    cx.notify();
                }),
            ))
            .child(setting_toggle_row(
                "ctx-symmetry",
                "Symétrie (1 − u)",
                brush.symmetry,
                palette,
                cx.listener(|view, _, _, cx| {
                    view.state.toggle_symmetry();
                    cx.notify();
                }),
            ))
            .child(divider(palette))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .justify_between()
                    .gap(px(6.0))
                    .child(
                        action_chip("ctx-reload", "Recharger", false, palette).on_click(
                            cx.listener(|view, _, _, cx| {
                                view.state.reload_brush();
                                cx.notify();
                            }),
                        ),
                    )
                    .child(
                        action_chip("ctx-close", "Fermer (Échap)", false, palette).on_click(
                            cx.listener(|view, _, _, cx| {
                                view.state.close_context_menu();
                                cx.notify();
                            }),
                        ),
                    ),
            )
    }
}

impl Render for StudioView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.sync_window(window);
        self.animate_spring(window, cx);

        let palette = self.state.palette();
        let shell = NativeShellProfile::for_surface_mode(self.state.render.surface_mode);
        let islands = self.islands();

        let mut stage = div()
            .id("viewport-stage")
            .absolute()
            .inset_0()
            .overflow_hidden()
            .on_mouse_down(
                MouseButton::Right,
                cx.listener(|view, event: &MouseDownEvent, _, _| {
                    view.handle_right_down(event);
                }),
            )
            .on_mouse_up(
                MouseButton::Right,
                cx.listener(|view, event: &MouseUpEvent, _, cx| {
                    view.handle_right_up(event, cx);
                }),
            )
            .on_mouse_up_out(
                MouseButton::Right,
                cx.listener(|view, event: &MouseUpEvent, _, cx| {
                    view.handle_right_up(event, cx);
                }),
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|view, event: &MouseDownEvent, _, cx| {
                    view.handle_left_down(event, cx);
                }),
            )
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|view, _, _, cx| {
                    view.handle_left_up(cx);
                }),
            )
            .on_mouse_up_out(
                MouseButton::Left,
                cx.listener(|view, _, _, cx| {
                    view.handle_left_up(cx);
                }),
            )
            .on_mouse_move(cx.listener(|view, event: &MouseMoveEvent, _, cx| {
                view.handle_mouse_move(event, cx);
            }))
            .on_scroll(cx.listener(|view, event: &ScrollEvent, _, cx| {
                view.handle_scroll_wheel(event, cx);
            }))
            // Vue 3D plein écran : même rapport que la fenêtre, verre déjà composé sur GPU.
            .child(
                img(self.frame_image.clone())
                    .absolute()
                    .inset_0()
                    .size_full()
                    .object_fit(ObjectFit::Fill),
            );

        for island in &islands {
            stage = match island.id {
                IslandId::Status => stage.child(self.render_status_island(island, palette)),
                IslandId::StepRail => stage.child(self.render_step_rail(island, palette, cx)),
                IslandId::BrushDock => stage.child(self.render_brush_dock(island, palette, cx)),
                IslandId::TopActions => stage.child(self.render_top_actions(island, palette, cx)),
                IslandId::OptionsPanel => stage.child(
                    island_shell(
                        "island-options",
                        island,
                        palette,
                        self.island_opacity(island.id),
                    )
                    .child(self.render_graphics_panel(palette, &shell, cx)),
                ),
                IslandId::Capsule => stage.child(self.render_capsule(island, palette, cx)),
                IslandId::StepMenu => stage.child(self.render_step_menu(island, palette, cx)),
                IslandId::ContextMenu => stage.child(self.render_context_menu(island, palette, cx)),
            };
        }

        div()
            .id("studio-root")
            .track_focus(&self.focus_handle)
            .size_full()
            .relative()
            .overflow_hidden()
            .bg(palette.window_bg())
            .text_color(palette.text_primary())
            .on_key_down(cx.listener(|view, event: &KeyDownEvent, window, cx| {
                view.handle_key(event, window, cx);
            }))
            .child(stage)
    }
}

/// Coque commune d'un îlot flottant : position absolue issue de `layout`, fond de verre
/// (quasi transparent : le verre est composé sous l'îlot sur GPU) ou opaque, bord fin.
/// Arrête la propagation des clics et de la molette vers la scène.
fn island_shell(
    id: &'static str,
    island: &Island,
    palette: LiquidGlassPalette,
    opacity: f32,
) -> Stateful<Div> {
    div()
        .id(id)
        .absolute()
        .left(px(island.x))
        .top(px(island.y))
        .w(px(island.w))
        .h(px(island.h))
        .rounded(px(island.radius))
        .overflow_hidden()
        .bg(palette.island_bg())
        .border_1()
        .border_color(palette.border())
        .opacity(opacity)
        .on_mouse_down(MouseButton::Left, |_, _, cx| {
            cx.stop_propagation();
        })
        .on_mouse_down(MouseButton::Right, |_, _, cx| {
            cx.stop_propagation();
        })
        .on_mouse_up(MouseButton::Right, |_, _, cx| {
            cx.stop_propagation();
        })
        .on_scroll(|_, _, cx| {
            cx.stop_propagation();
        })
}

/// Bouton carré 44 × 44 à icône seule (rail, îlot d'actions).
fn icon_button(
    id: impl Into<SharedString>,
    glyph: &'static str,
    active: bool,
    palette: LiquidGlassPalette,
) -> Stateful<Div> {
    div()
        .id(id.into())
        .cursor_pointer()
        .size(px(44.0))
        .flex_none()
        .rounded_full()
        .flex()
        .items_center()
        .justify_center()
        .text_base()
        .text_color(if active {
            palette.active_text()
        } else {
            palette.text_primary()
        })
        .when(active, |b| b.bg(palette.active_bg()))
        .hover(move |style| {
            if active {
                style
            } else {
                style.bg(palette.hover_bg())
            }
        })
        .child(glyph)
}

/// Segment cliquable de la capsule (cible minimale 44 × 44).
fn capsule_segment(id: &'static str, palette: LiquidGlassPalette, active: bool) -> Stateful<Div> {
    div()
        .id(id)
        .cursor_pointer()
        .h(px(44.0))
        .min_w(px(44.0))
        .px(px(10.0))
        .rounded(px(22.0))
        .flex()
        .flex_row()
        .items_center()
        .justify_center()
        .gap(px(6.0))
        .text_color(if active {
            palette.active_text()
        } else {
            palette.text_primary()
        })
        .when(active, |b| b.bg(palette.active_bg()))
        .hover(move |style| {
            if active {
                style
            } else {
                style.bg(palette.hover_bg())
            }
        })
}

fn vertical_divider(palette: LiquidGlassPalette) -> Div {
    div()
        .w(px(1.0))
        .h(px(26.0))
        .flex_none()
        .bg(palette.divider())
}

fn divider(palette: LiquidGlassPalette) -> Div {
    div().h(px(1.0)).w_full().bg(palette.divider())
}

fn action_chip(
    id: impl Into<SharedString>,
    label: &str,
    active: bool,
    palette: LiquidGlassPalette,
) -> Stateful<Div> {
    let bg = if active {
        palette.active_bg()
    } else {
        palette.chip_bg()
    };
    let fg = if active {
        palette.active_text()
    } else {
        palette.text_primary()
    };
    let border = if active {
        palette.focus_ring()
    } else {
        palette.border()
    };
    div()
        .id(id.into())
        .cursor_pointer()
        .px(px(7.0))
        .py(px(3.0))
        .rounded(px(8.0))
        .bg(bg)
        .border_1()
        .border_color(border)
        .text_xs()
        .font_medium()
        .text_color(fg)
        .hover(move |style| {
            if active {
                style
            } else {
                style.bg(palette.hover_bg())
            }
        })
        .child(label.to_owned())
}

fn dock_button(
    id: impl Into<SharedString>,
    glyph: &str,
    label: &str,
    active: bool,
    palette: LiquidGlassPalette,
) -> Stateful<Div> {
    let bg = if active {
        palette.active_bg()
    } else {
        palette.chip_bg()
    };
    let fg = if active {
        palette.active_text()
    } else {
        palette.text_primary()
    };
    let sub_fg = if active {
        palette.active_text()
    } else {
        palette.text_secondary()
    };
    div()
        .id(id.into())
        .cursor_pointer()
        .w_full()
        .min_h(px(44.0))
        .px(px(4.0))
        .py(px(4.0))
        .rounded(px(10.0))
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(2.0))
        .bg(bg)
        .border_1()
        .border_color(if active {
            palette.focus_ring()
        } else {
            palette.divider()
        })
        .hover(move |style| {
            if active {
                style
            } else {
                style.bg(palette.hover_bg())
            }
        })
        .child(
            div()
                .text_xs()
                .font_semibold()
                .text_color(fg)
                .child(glyph.to_owned()),
        )
        .child(
            div()
                .text_xs()
                .whitespace_nowrap()
                .text_color(sub_fg)
                .child(label.to_owned()),
        )
}

fn section_header(
    id: &'static str,
    title: &'static str,
    open: bool,
    palette: LiquidGlassPalette,
) -> Stateful<Div> {
    div()
        .id(id)
        .cursor_pointer()
        .w_full()
        .py(px(2.0))
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .child(
            div()
                .text_xs()
                .font_semibold()
                .text_color(palette.text_primary())
                .child(title),
        )
        .child(
            div()
                .text_xs()
                .text_color(palette.text_secondary())
                .child(if open { "▾" } else { "▸" }),
        )
}

fn setting_toggle_row(
    id: &'static str,
    label: &'static str,
    active: bool,
    palette: LiquidGlassPalette,
    on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
) -> Div {
    div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .child(
            div()
                .text_xs()
                .text_color(palette.text_secondary())
                .child(label),
        )
        .child(
            action_chip(
                id,
                if active { "Actif" } else { "Inactif" },
                active,
                palette,
            )
            .on_click(on_click),
        )
}

fn setting_stepper_row(
    id_prefix: &'static str,
    label: &'static str,
    value: String,
    palette: LiquidGlassPalette,
    on_dec: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    on_inc: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
) -> Div {
    let dec_id = format!("{id_prefix}-dec");
    let inc_id = format!("{id_prefix}-inc");
    div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .child(
            div()
                .text_xs()
                .text_color(palette.text_secondary())
                .child(label),
        )
        .child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(4.0))
                .child(action_chip(dec_id, "−", false, palette).on_click(on_dec))
                .child(
                    div()
                        .min_w(px(42.0))
                        .text_xs()
                        .text_color(palette.text_primary())
                        .child(value),
                )
                .child(action_chip(inc_id, "+", false, palette).on_click(on_inc)),
        )
}

fn metric_row(label: &'static str, value: String, palette: LiquidGlassPalette) -> Div {
    div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .child(
            div()
                .text_xs()
                .text_color(palette.text_secondary())
                .child(label),
        )
        .child(
            div()
                .text_xs()
                .font_medium()
                .text_color(palette.text_primary())
                .child(value),
        )
}
