//! Interface GPUI en overlays « Liquid Glass » (TitleBar custom 34 px, panneau gauche
//! d'options graphiques repliable, dock vertical d'outils pinceaux, menu contextuel clic droit
//! façon Photoshop et viewport plein écran `wgpu` Metal).

use std::sync::Arc;

use gpui_kit::{
    App, Context, Div, FocusHandle, IntoElement, KeyDownEvent, MouseButton, MouseDownEvent,
    ObjectFit, Render, RenderImage, SharedString, Stateful, Window, base::StyledExt, div, img,
    prelude::*, px,
};

use crate::{
    shell::NativeShellProfile,
    state::{
        BrushTool, CONTEXT_MENU_WIDTH_PX, GraphicsSection, LightingPreset, StudioState,
        ToneMappingChoice,
    },
    theme::{LiquidGlassPalette, TITLEBAR_HEIGHT_PX},
    viewport::{MakeupViewportRenderer, RenderedFrame, rgba_to_render_image},
};

/// Largeur du dock vertical d'outils pinceaux flottant à gauche.
const DOCK_WIDTH_PX: f32 = 76.0;
/// Largeur du panneau gauche d'options graphiques.
const LEFT_PANEL_WIDTH_PX: f32 = 274.0;

/// Vue principale du studio natif GPUI.
pub struct StudioView {
    renderer: MakeupViewportRenderer,
    state: StudioState,
    frame: RenderedFrame,
    frame_image: Arc<RenderImage>,
    focus_handle: FocusHandle,
}

impl StudioView {
    /// Initialise la vue avec un premier rendu Metal prêt à être composé.
    pub fn new(
        mut renderer: MakeupViewportRenderer,
        cx: &mut Context<Self>,
    ) -> Result<Self, String> {
        let state = StudioState::default();
        let frame = renderer.render_frame(&state.render)?;
        let frame_image = rgba_to_render_image(frame.width, frame.height, &frame.rgba)?;
        let focus_handle = cx.focus_handle();
        Ok(Self {
            renderer,
            state,
            frame,
            frame_image,
            focus_handle,
        })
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
        cx.notify();
    }

    fn rerender_viewport(&mut self) {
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

    fn apply_viewport_click(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.state.context_menu.open {
            self.state.close_context_menu();
            cx.notify();
            return;
        }
        let vp = window.viewport_size();
        let w = f32::from(vp.width).max(1.0);
        let h = f32::from(vp.height).max(1.0);
        let u = (f32::from(event.position.x) / w).clamp(0.05, 0.95);
        let v = (1.0 - f32::from(event.position.y) / h).clamp(0.05, 0.95);
        if let Err(err) = self.renderer.apply_brush_at_uv([u, v], &self.state) {
            self.state.status_line = format!("Erreur pinceau GPU : {err}");
        } else {
            self.state.brush.consume_stamp();
            self.state.status_line = format!(
                "{} appliqué ({:.0} px · {:.0} %)",
                self.state.brush.tool.dock_label(),
                self.state.brush.radius_px,
                self.state.brush.opacity * 100.0
            );
            self.rerender_viewport();
        }
        cx.notify();
    }

    fn render_titlebar(
        &self,
        palette: LiquidGlassPalette,
        shell: &NativeShellProfile,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let gpu_badge = format!(
            "{} · {} · wgpu 30.0.1",
            self.frame.adapter_name, self.frame.backend_label
        );
        let mirror_active = self.state.render.dressing_mirror;
        let glass_active = self.state.render.surface_mode.is_glass();
        let panel_open = self.state.left_panel_open;

        div()
            .id("titlebar")
            .h(px(TITLEBAR_HEIGHT_PX))
            .w_full()
            .pl(px(78.0))
            .pr(px(12.0))
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .bg(palette.titlebar_bg())
            .border_b_1()
            .border_color(palette.titlebar_border())
            .on_mouse_down(MouseButton::Left, |_, window, _| {
                window.start_window_move();
            })
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_xs()
                            .font_semibold()
                            .text_color(palette.text_primary())
                            .child("Makeup Lab 3D"),
                    )
                    .child(pill_badge(palette, gpu_badge))
                    .child(pill_badge(palette, shell.badge_label())),
            )
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(6.0))
                    .child(
                        action_chip("tb-options", "Options", panel_open, palette).on_click(
                            cx.listener(|view, _, _, cx| {
                                view.state.toggle_left_panel();
                                cx.notify();
                            }),
                        ),
                    )
                    .child(
                        action_chip("tb-mirror", "Miroir de loge", mirror_active, palette)
                            .on_click(cx.listener(|view, _, _, cx| {
                                view.state.toggle_mirror();
                                view.rerender_viewport();
                                cx.notify();
                            })),
                    )
                    .child(
                        action_chip(
                            "tb-surface",
                            self.state.render.surface_mode.label(),
                            glass_active,
                            palette,
                        )
                        .on_click(cx.listener(|view, _, _, cx| {
                            view.state.toggle_surface_mode();
                            view.rerender_viewport();
                            cx.notify();
                        })),
                    ),
            )
    }

    fn render_brush_dock(
        &self,
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let current_tool = self.state.brush.tool;
        let symmetry = self.state.brush.symmetry;
        let size_label = format!("{:.0} px", self.state.brush.radius_px);
        let reserve_label = format!("{:.0} %", self.state.brush.reserve * 100.0);

        div()
            .id("brush-dock")
            .w(px(DOCK_WIDTH_PX))
            .p(px(6.0))
            .flex()
            .flex_col()
            .gap(px(6.0))
            .rounded(px(14.0))
            .bg(palette.dock_bg())
            .border_1()
            .border_color(palette.border())
            .child(
                dock_button(
                    "dock-deposit",
                    BrushTool::Deposit.short_glyph(),
                    BrushTool::Deposit.dock_label(),
                    current_tool == BrushTool::Deposit,
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.set_tool(BrushTool::Deposit);
                    cx.notify();
                })),
            )
            .child(
                dock_button(
                    "dock-blend",
                    BrushTool::Blend.short_glyph(),
                    BrushTool::Blend.dock_label(),
                    current_tool == BrushTool::Blend,
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.set_tool(BrushTool::Blend);
                    cx.notify();
                })),
            )
            .child(
                dock_button(
                    "dock-erase",
                    BrushTool::Erase.short_glyph(),
                    BrushTool::Erase.dock_label(),
                    current_tool == BrushTool::Erase,
                    palette,
                )
                .on_click(cx.listener(|view, _, _, cx| {
                    view.state.set_tool(BrushTool::Erase);
                    cx.notify();
                })),
            )
            .child(divider(palette))
            .child(
                dock_button("dock-symmetry", "S", "Symétrie", symmetry, palette).on_click(
                    cx.listener(|view, _, _, cx| {
                        view.state.toggle_symmetry();
                        cx.notify();
                    }),
                ),
            )
            .child(
                dock_button(
                    "dock-size",
                    &size_label,
                    "Taille",
                    self.state.context_menu.open,
                    palette,
                )
                .on_click(cx.listener(|view, _, window, cx| {
                    let vp = window.viewport_size();
                    view.state.open_context_menu(
                        DOCK_WIDTH_PX + 28.0,
                        180.0,
                        f32::from(vp.width),
                        f32::from(vp.height),
                    );
                    cx.notify();
                })),
            )
            .child(
                dock_button("dock-reload", &reserve_label, "Recharger", false, palette).on_click(
                    cx.listener(|view, _, _, cx| {
                        view.state.reload_brush();
                        cx.notify();
                    }),
                ),
            )
            .child(
                dock_button("dock-undo", "↶", "Annuler", false, palette).on_click(cx.listener(
                    |view, _, _, cx| {
                        if view.state.undo_stroke() {
                            let _ = view.renderer.reset_demo_look();
                            view.rerender_viewport();
                        }
                        cx.notify();
                    },
                )),
            )
    }

    fn render_graphics_panel(
        &self,
        palette: LiquidGlassPalette,
        shell: &NativeShellProfile,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let r = &self.state.render;
        let sections = &self.state.sections;

        div()
            .id("graphics-panel")
            .w(px(LEFT_PANEL_WIDTH_PX))
            .p(px(12.0))
            .flex()
            .flex_col()
            .gap(px(10.0))
            .rounded(px(14.0))
            .bg(palette.panel_bg())
            .border_1()
            .border_color(palette.border())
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
                            .child(format!("{}²", r.render_resolution)),
                    ),
            )
            .child(divider(palette))
            // Section 1 : Rendu & Peau PBR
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
                        .gap(px(6.0))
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
            // Section 2 : Éclairage & Tone Mapping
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
                        .gap(px(6.0))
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
            // Section 3 : Visage vivant & Salon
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
                            .gap(px(6.0))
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
            // Section 4 : Performance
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
                        .gap(px(5.0))
                        .pl(px(4.0))
                        .child(metric_row(
                            "Temps GPU Metal",
                            format!("{:.2} ms", self.frame.render_ms),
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
                                        &format!("{}×{}", r.render_resolution, r.render_resolution),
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
        palette: LiquidGlassPalette,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let menu = self.state.context_menu;
        let brush = self.state.brush;

        div()
            .id("brush-context-menu")
            .absolute()
            .left(px(menu.anchor_x))
            .top(px(menu.anchor_y))
            .w(px(CONTEXT_MENU_WIDTH_PX))
            .p(px(12.0))
            .flex()
            .flex_col()
            .gap(px(9.0))
            .rounded(px(14.0))
            .bg(palette.context_menu_bg())
            .border_1()
            .border_color(palette.border())
            .on_mouse_down(MouseButton::Left, |_, _, cx| {
                cx.stop_propagation();
            })
            .on_mouse_down(MouseButton::Right, |_, _, cx| {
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
            // Outil : Déposer / Estomper / Gommer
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
            // Taille - / +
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
            // Opacité - / +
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
            // Symétrie
            .child(setting_toggle_row(
                "ctx-symmetry",
                "Symétrie",
                brush.symmetry,
                palette,
                cx.listener(|view, _, _, cx| {
                    view.state.toggle_symmetry();
                    cx.notify();
                }),
            ))
            .child(divider(palette))
            // Recharger + Fermer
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
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = self.state.palette();
        let shell = NativeShellProfile::for_surface_mode(self.state.render.surface_mode);
        let show_left_panel = self.state.left_panel_open && !self.state.render.dressing_mirror;
        let show_dock = !self.state.render.dressing_mirror;

        div()
            .id("studio-root")
            .track_focus(&self.focus_handle)
            .size_full()
            .relative()
            .flex()
            .flex_col()
            .overflow_hidden()
            .bg(palette.window_bg())
            .text_color(palette.text_primary())
            .on_key_down(cx.listener(|view, event: &KeyDownEvent, _, cx| {
                match event.keystroke.key.as_str() {
                    "escape" => {
                        if view.state.context_menu.open {
                            view.state.close_context_menu();
                            cx.notify();
                        }
                    }
                    "[" => {
                        view.state.step_radius(-4.0);
                        cx.notify();
                    }
                    "]" => {
                        view.state.step_radius(4.0);
                        cx.notify();
                    }
                    "m" => {
                        view.state.toggle_mirror();
                        view.rerender_viewport();
                        cx.notify();
                    }
                    _ => {}
                }
            }))
            // TitleBar Sillage / NSH 34 px
            .child(self.render_titlebar(palette, &shell, cx))
            // Zone principale plein écran avec viewport Metal + overlays flottants
            .child(
                div()
                    .id("viewport-stage")
                    .relative()
                    .flex_1()
                    .w_full()
                    .overflow_hidden()
                    .on_mouse_down(
                        MouseButton::Right,
                        cx.listener(|view, event: &MouseDownEvent, window, cx| {
                            let vp = window.viewport_size();
                            view.state.open_context_menu(
                                f32::from(event.position.x),
                                f32::from(event.position.y),
                                f32::from(vp.width),
                                f32::from(vp.height),
                            );
                            cx.notify();
                        }),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|view, event: &MouseDownEvent, window, cx| {
                            view.apply_viewport_click(event, window, cx);
                        }),
                    )
                    // Rendu 3D Peau PBR + maquillage KM (Metal offscreen -> BGRA RenderImage)
                    .child(
                        div()
                            .inset_0()
                            .absolute()
                            .flex()
                            .items_center()
                            .justify_center()
                            .child(
                                img(self.frame_image.clone())
                                    .size_full()
                                    .object_fit(ObjectFit::Contain),
                            ),
                    )
                    // Dock vertical d'outils pinceaux + Panneau gauche options graphiques
                    .when(show_dock, |stage| {
                        stage.child(
                            div()
                                .absolute()
                                .top(px(14.0))
                                .left(px(14.0))
                                .flex()
                                .flex_row()
                                .items_start()
                                .gap(px(10.0))
                                .on_mouse_down(MouseButton::Left, |_, _, cx| {
                                    cx.stop_propagation();
                                })
                                .on_mouse_down(MouseButton::Right, |_, _, cx| {
                                    cx.stop_propagation();
                                })
                                .child(self.render_brush_dock(palette, cx))
                                .when(show_left_panel, |row| {
                                    row.child(self.render_graphics_panel(palette, &shell, cx))
                                }),
                        )
                    })
                    // Pilule d'état discrète en bas à droite
                    .child(
                        div()
                            .absolute()
                            .right(px(14.0))
                            .bottom(px(14.0))
                            .px(px(10.0))
                            .py(px(6.0))
                            .rounded(px(10.0))
                            .bg(palette.dock_bg())
                            .border_1()
                            .border_color(palette.border())
                            .text_xs()
                            .text_color(palette.text_secondary())
                            .child(format!(
                                "{} · Clic droit : pinceau rapide",
                                self.state.status_line
                            )),
                    ),
            )
            // Menu contextuel clic droit façon Photoshop (ancré et clampé dans la fenêtre)
            .when(self.state.context_menu.open, |root| {
                root.child(self.render_context_menu(palette, cx))
            })
    }
}

fn pill_badge(palette: LiquidGlassPalette, text: impl Into<SharedString>) -> Div {
    div()
        .px(px(8.0))
        .py(px(2.0))
        .rounded(px(999.0))
        .bg(palette.chip_bg())
        .border_1()
        .border_color(palette.divider())
        .text_xs()
        .text_color(palette.text_secondary())
        .child(text.into())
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
        .px(px(8.0))
        .py(px(4.0))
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
    id: &'static str,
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
        .id(id)
        .cursor_pointer()
        .w_full()
        .min_h(px(44.0))
        .px(px(4.0))
        .py(px(5.0))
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
        .child(div().text_xs().text_color(sub_fg).child(label.to_owned()))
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
                        .min_w(px(44.0))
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
