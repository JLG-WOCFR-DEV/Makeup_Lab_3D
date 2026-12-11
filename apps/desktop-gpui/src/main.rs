//! Point d'entrée du studio natif Rust `apps/desktop-gpui/` (GPUI + `nsh-platform-macos` + `makeup-render`).
#![forbid(unsafe_code)]

use std::time::Instant;

use gpui_kit::{AppContext as _, px, size};
use makeup_desktop_gpui::{
    layout::{LayoutInputs, compute_islands, glass_uniform_for},
    shell::NativeShellProfile,
    state::{HairRenderMode, RenderSettings},
    theme::SurfaceMode,
    ui::StudioView,
    viewport::{MakeupViewportRenderer, view_extent},
};
use makeup_render::{GlassSpring, STUDIO_GLASS_MODEL};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let headless_check = args.iter().any(|arg| arg == "--headless-check");
    let capture_mode = args.iter().any(|arg| arg == "--capture");

    let boot_start = Instant::now();
    let mut renderer = MakeupViewportRenderer::new()?;

    if headless_check {
        let settings = RenderSettings::default();
        // Passe de chauffe + passe mesurée représentative du rendu interactif 5 pipelines (Cards).
        let _warmup = renderer.render_frame(&settings)?;
        let frame = renderer.render_frame(&settings)?;
        // Passe mesurée en mode Mèches 3D (SAFE-Hair) sur la même tête MetaHuman.
        let mut strands_settings = settings;
        strands_settings.hair_mode = HairRenderMode::Strands;
        let _warmup_strands = renderer.render_frame(&strands_settings)?;
        let strands_frame = renderer.render_frame(&strands_settings)?;
        let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);

        // Plein écran à îlots 1280×800 : vue 3D au rapport de la fenêtre + verre liquide sur
        // les îlots de la disposition par défaut (statut, rail, dock, actions, capsule).
        let mut full = settings;
        full.view_aspect = 1280.0 / 800.0;
        let (vw, vh) = view_extent(&full);
        let islands = compute_islands(&LayoutInputs {
            window_w: 1280.0,
            window_h: 800.0,
            mirror: false,
            options_open: false,
            step_menu_open: false,
            context_menu: None,
        });
        renderer.set_glass(glass_uniform_for(
            &islands,
            1280.0,
            800.0,
            vw,
            vh,
            &GlassSpring::default(),
            false,
        ));
        let _warm_glass = renderer.render_frame(&full)?;
        let glass_frame = renderer.render_frame(&full)?;
        println!(
            "adaptateur={} backend={} avatar=\"{}\" skin_verts={} skin_tris={} total_tris={} pipelines={} resolution={}x{} gpu_ms={:.3} strands={} strands_tris={} gpu_strands_ms={:.3} allocs={} nsh={} vue_plein_ecran={}x{} gpu_plein_ecran_ms={:.3} verre={} formes={} verre_ms={:.3} allocs_plein_ecran={} boot_ms={:.3}",
            frame.adapter_name,
            frame.backend_label,
            frame.avatar_label,
            frame.skin_vertices,
            frame.skin_triangles,
            frame.total_triangles,
            frame.active_pipelines,
            frame.width,
            frame.height,
            frame.render_ms,
            renderer.strand_count(),
            renderer.strand_triangle_count(),
            strands_frame.render_ms,
            frame.allocation_count,
            shell.nsh_crate_version,
            glass_frame.width,
            glass_frame.height,
            glass_frame.render_ms,
            STUDIO_GLASS_MODEL,
            glass_frame.glass_shapes,
            glass_frame.glass_ms,
            glass_frame.allocation_count,
            boot_start.elapsed().as_secs_f64() * 1000.0
        );
        return Ok(());
    }

    let visible = !capture_mode;
    let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);

    gpui_kit::application().run(move |cx| {
        gpui_kit::init(cx);
        let options = shell.build_gpui_window_options(size(px(1280.0), px(800.0)), visible, cx);
        // gpui-kit 0.13 : la fenêtre s'ouvre de façon asynchrone ; la tâche est détachée pour ne pas
        // annuler l'ouverture, puis la suite reprend sur le fil principal une fois la fenêtre prête.
        let opening = gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|cx| StudioView::new(renderer, cx).expect("initialisation StudioView"))
        });
        cx.spawn(async move |cx| {
            let (window, view) = opening.await.expect("création fenêtre GPUI Studio");
            cx.update(|cx| on_window_opened(cx, window, view, capture_mode));
        })
        .detach();
    });

    Ok(())
}

/// Suite du démarrage une fois la fenêtre ouverte : composition masquée en mode `--capture`.
fn on_window_opened(
    cx: &mut gpui_kit::App,
    window: gpui_kit::AnyWindowHandle,
    view: gpui_kit::Entity<StudioView>,
    capture_mode: bool,
) {
    if capture_mode {
        let _ = &view;
        let compose_start = Instant::now();
        window
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                #[cfg(feature = "capture")]
                {
                    let rendered = window
                        .render_to_image()
                        .expect("rendu GPUI hors écran (capture)");
                    println!(
                        "capture_gpui={}x{} compose_ms={:.3}",
                        rendered.width(),
                        rendered.height(),
                        compose_start.elapsed().as_secs_f64() * 1000.0
                    );
                }
                #[cfg(not(feature = "capture"))]
                {
                    println!(
                        "compose_sans_capture_ms={:.3}",
                        compose_start.elapsed().as_secs_f64() * 1000.0
                    );
                }
            })
            .expect("composition fenêtre masquée");
        cx.quit();
    } else {
        let _ = (&window, &view);
    }
}
