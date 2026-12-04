//! Point d'entrée du studio natif Rust `apps/desktop-gpui/` (GPUI + `nsh-platform-macos` + `makeup-render`).
#![forbid(unsafe_code)]

use std::time::Instant;

use gpui_kit::{AppContext as _, px, size};
use makeup_desktop_gpui::{
    shell::NativeShellProfile, state::RenderSettings, theme::SurfaceMode, ui::StudioView,
    viewport::MakeupViewportRenderer,
};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let headless_check = args.iter().any(|arg| arg == "--headless-check");
    let capture_mode = args.iter().any(|arg| arg == "--capture");

    let boot_start = Instant::now();
    let mut renderer = MakeupViewportRenderer::new()?;

    if headless_check {
        let settings = RenderSettings::default();
        // Passe de chauffe + passe mesurée représentative du rendu interactif 5 pipelines.
        let _warmup = renderer.render_frame(&settings)?;
        let frame = renderer.render_frame(&settings)?;
        let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);
        println!(
            "adaptateur={} backend={} avatar=\"{}\" skin_verts={} skin_tris={} total_tris={} pipelines={} resolution={}x{} gpu_ms={:.3} allocs={} nsh={} boot_ms={:.3}",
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
            frame.allocation_count,
            shell.nsh_crate_version,
            boot_start.elapsed().as_secs_f64() * 1000.0
        );
        return Ok(());
    }

    let visible = !capture_mode;
    let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);

    gpui_kit::application().run(move |cx| {
        gpui_kit::init(cx);
        let options = shell.build_gpui_window_options(size(px(1280.0), px(800.0)), visible, cx);
        let (window, view) = gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|cx| StudioView::new(renderer, cx).expect("initialisation StudioView"))
        })
        .expect("création fenêtre GPUI Studio");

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
    });

    Ok(())
}
