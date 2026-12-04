//! Preuve d'intégration bout en bout sur Apple M4 Metal + fenêtre GPUI masquée (`render_to_image`).
//!
//! Exécutée sur le thread principal macOS (`harness = false`) pendant `cargo test --locked`.
//! Vérifie sans ouvrir de fenêtre visible :
//! 1. Le rendu hors-écran `makeup-render` Metal + composition GPUI du studio Liquid Glass ;
//! 2. La présence des pixels peau PBR + chrome Liquid Glass dans la capture GPUI ;
//! 3. L'ouverture du menu contextuel clic droit façon Photoshop (différence pixel mesurée).
#![forbid(unsafe_code)]

use std::time::Instant;

use gpui_kit::{AppContext as _, px, size};
use makeup_desktop_gpui::{
    shell::NativeShellProfile, theme::SurfaceMode, ui::StudioView, viewport::MakeupViewportRenderer,
};

fn main() {
    let start = Instant::now();
    let renderer = MakeupViewportRenderer::new().expect("initialisation Metal makeup-render");
    let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);
    #[cfg(target_os = "macos")]
    {
        let nsh_opts = shell.build_nsh_app_options((1280, 800));
        assert!(nsh_opts.transparent);
        assert_eq!(nsh_opts.app_id, "fr.makeuplab.studio.desktop");
    }

    gpui_kit::application().run(move |cx| {
        gpui_kit::init(cx);
        let options = shell.build_gpui_window_options(size(px(1280.0), px(800.0)), false, cx);
        let (window, view) = gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|cx| StudioView::new(renderer, cx).expect("initialisation StudioView"))
        })
        .expect("ouverture fenêtre masquée GPUI");

        // Passe 1 : Studio Liquid Glass + viewport Metal PBR
        let baseline = window
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                window
                    .render_to_image()
                    .expect("capture fenêtre masquée GPUI (passe 1)")
            })
            .expect("mise à jour fenêtre masquée (passe 1)");

        assert!(
            baseline.width() >= 1280 && baseline.height() >= 800,
            "dimensions capture GPUI inattendues : {}x{}",
            baseline.width(),
            baseline.height()
        );

        let warm_skin_pixels = baseline
            .pixels()
            .filter(|p| p[0] > 70 && p[0] > p[1] && p[1] > p[2])
            .count();
        let dark_glass_pixels = baseline
            .pixels()
            .filter(|p| p[0] < 36 && p[1] < 40 && p[2] < 48)
            .count();

        assert!(
            warm_skin_pixels > 10_000,
            "viewport Metal peau absent dans la composition GPUI : {warm_skin_pixels} px"
        );
        assert!(
            dark_glass_pixels > 50_000,
            "chrome Liquid Glass sombre absent dans la composition GPUI : {dark_glass_pixels} px"
        );

        // Passe 2 : Ouverture du menu contextuel clic droit pinceau à (640, 400)
        view.update(cx, |studio, cx| {
            studio.open_context_menu_at(640.0, 400.0, 1280.0, 800.0, cx);
            assert!(studio.state().context_menu.open);
        });

        let with_menu = window
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                window
                    .render_to_image()
                    .expect("capture fenêtre masquée GPUI (passe 2 menu contextuel)")
            })
            .expect("mise à jour fenêtre masquée (passe 2)");

        assert_eq!(baseline.dimensions(), with_menu.dimensions());
        let changed_pixels = baseline
            .pixels()
            .zip(with_menu.pixels())
            .filter(|(a, b)| {
                a[0].abs_diff(b[0]) > 4 || a[1].abs_diff(b[1]) > 4 || a[2].abs_diff(b[2]) > 4
            })
            .count();
        assert!(
            changed_pixels > 1_000,
            "menu contextuel clic droit invisible dans la capture GPUI : {changed_pixels} px modifiés"
        );

        let gpu_ms = view.read(cx).last_frame().render_ms;
        println!(
            "gpui_capture_ok={}x{} skin_px={} glass_px={} menu_diff_px={} gpu_ms={:.3} total_ms={:.3}",
            baseline.width(),
            baseline.height(),
            warm_skin_pixels,
            dark_glass_pixels,
            changed_pixels,
            gpu_ms,
            start.elapsed().as_secs_f64() * 1000.0
        );
        cx.quit();
    });
}
