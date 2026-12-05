//! Preuve d'intégration bout en bout sur Apple M4 Metal + fenêtre GPUI masquée (`render_to_image`)
//! — Lots 39b et 40d.
//!
//! Exécutée sur le thread principal macOS (`harness = false`) pendant `cargo test --locked`.
//! Vérifie sans ouvrir de fenêtre visible :
//! 1. la vraie tête MetaHuman `.glb` rendue par 5 pipelines Metal sur toute la fenêtre ;
//! 2. la mise en page plein écran à îlots (statut, rail d'étapes, dock, îlot d'actions, capsule
//!    d'outil bas centre) composée en verre liquide `studio-glass-v1` ;
//! 3. hors des îlots, la vue 3D identique au pixel près avec et sans verre ;
//! 4. l'ouverture du tiroir, de la liste d'étapes et du menu contextuel sans rendu 3D ;
//! 5. le ressort de la capsule (appui + glisser) et le repli opaque.
//!
//! Les captures sont écrites dans `output/lot40d-gpui/` (non versionné).
#![forbid(unsafe_code)]

use std::path::PathBuf;
use std::time::Instant;

use gpui_kit::{AppContext as _, px, size};
use makeup_desktop_gpui::{
    layout::IslandId, shell::NativeShellProfile, theme::SurfaceMode, ui::StudioView,
    viewport::MakeupViewportRenderer,
};

const WIN_W: f32 = 1280.0;
const WIN_H: f32 = 800.0;

fn output_dir() -> PathBuf {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../output/lot40d-gpui");
    std::fs::create_dir_all(&dir).expect("dossier de captures");
    dir
}

/// Pixels modifiés (> 4/255 sur un canal) dans un rectangle logique `(x, y, w, h)`.
fn changed_in(a: &image::RgbaImage, b: &image::RgbaImage, rect: [f32; 4]) -> usize {
    let scale = a.width() as f32 / WIN_W;
    let x0 = (rect[0] * scale) as u32;
    let y0 = (rect[1] * scale) as u32;
    let x1 = ((rect[0] + rect[2]) * scale).min(a.width() as f32) as u32;
    let y1 = ((rect[1] + rect[3]) * scale).min(a.height() as f32) as u32;
    let mut n = 0;
    for y in y0..y1 {
        for x in x0..x1 {
            let p = a.get_pixel(x, y);
            let q = b.get_pixel(x, y);
            if p[0].abs_diff(q[0]) > 4 || p[1].abs_diff(q[1]) > 4 || p[2].abs_diff(q[2]) > 4 {
                n += 1;
            }
        }
    }
    n
}

/// Pixels clairs (texte, icônes) dans un rectangle logique.
fn bright_in(img: &image::RgbaImage, rect: [f32; 4]) -> usize {
    let scale = img.width() as f32 / WIN_W;
    let mut n = 0;
    for y in (rect[1] * scale) as u32..((rect[1] + rect[3]) * scale) as u32 {
        for x in (rect[0] * scale) as u32..((rect[0] + rect[2]) * scale) as u32 {
            let p = img.get_pixel(x.min(img.width() - 1), y.min(img.height() - 1));
            if p[0] > 200 && p[1] > 200 && p[2] > 190 {
                n += 1;
            }
        }
    }
    n
}

fn main() {
    let start = Instant::now();
    let renderer =
        MakeupViewportRenderer::new().expect("initialisation Metal 5 pipelines MetaHuman");
    assert!(
        renderer.avatar_source().is_metahuman(),
        "la capture GPUI doit utiliser la vraie tête MetaHuman (.glb)"
    );
    let shell = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);
    #[cfg(target_os = "macos")]
    {
        let nsh_opts = shell.build_nsh_app_options((1280, 800));
        assert!(nsh_opts.transparent);
        assert_eq!(nsh_opts.app_id, "fr.makeuplab.studio.desktop");
        assert!(shell.fullscreen_primary);
    }

    gpui_kit::application().run(move |cx| {
        gpui_kit::init(cx);
        let options = shell.build_gpui_window_options(size(px(WIN_W), px(WIN_H)), false, cx);
        let (window, view) = gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|cx| StudioView::new(renderer, cx).expect("initialisation StudioView"))
        })
        .expect("ouverture fenêtre masquée GPUI");

        let capture = |cx: &mut gpui_kit::App, label: &str| -> image::RgbaImage {
            window
                .update(cx, |_, window, cx| {
                    window.draw(cx).clear(cx);
                    window
                        .render_to_image()
                        .unwrap_or_else(|e| panic!("capture fenêtre masquée ({label}) : {e}"))
                })
                .expect("mise à jour fenêtre masquée")
        };
        let dir = output_dir();

        // Passe 1 : plein écran à îlots en verre liquide.
        let glass = capture(cx, "verre");
        assert!(
            glass.width() >= 1280 && glass.height() >= 800,
            "dimensions capture GPUI inattendues : {}x{}",
            glass.width(),
            glass.height()
        );
        glass.save(dir.join("01-plein-ecran-verre.png")).expect("png");

        let (islands, frame, capsule_text, renders) = view.read_with(cx, |studio, _| {
            let islands = studio.islands();
            let capsule = islands
                .iter()
                .find(|i| i.id == IslandId::Capsule)
                .copied()
                .expect("capsule toujours visible");
            (
                islands,
                studio.last_frame().clone(),
                capsule,
                studio.render_count(),
            )
        });
        let ids: Vec<IslandId> = islands.iter().map(|i| i.id).collect();
        for expected in [
            IslandId::Status,
            IslandId::StepRail,
            IslandId::BrushDock,
            IslandId::TopActions,
            IslandId::Capsule,
        ] {
            assert!(ids.contains(&expected), "îlot manquant : {expected:?}");
        }
        assert!((capsule_text.x + capsule_text.w * 0.5 - WIN_W * 0.5).abs() <= 1.0);
        assert_eq!(frame.glass_shapes as usize, islands.len());
        assert_eq!((frame.width, frame.height), (819, 512), "vue 3D au rapport de la fenêtre");
        assert_eq!(frame.allocation_count, 1);

        let warm_skin_pixels = glass
            .pixels()
            .filter(|p| p[0] > 55 && p[0] > p[1] && p[1] > p[2])
            .count();
        assert!(
            warm_skin_pixels > 10_000,
            "tête MetaHuman peau absente dans la composition GPUI : {warm_skin_pixels} px"
        );
        let capsule_bright = bright_in(&glass, capsule_text.rect());
        assert!(
            capsule_bright > 150,
            "contenu de la capsule illisible : {capsule_bright} px clairs"
        );

        let identity = view
            .read_with(cx, |studio, _| studio.verify_glass_identity())
            .expect("preuve d'identité");
        assert_eq!(
            identity.outside_changed, 0,
            "vue 3D modifiée hors îlots : {identity:?}"
        );
        assert!(identity.inside_changed * 2 > identity.inside_total, "{identity:?}");

        // Passe 2 : tiroir d'options + liste des étapes, sans rendu 3D ni réallocation.
        view.update(cx, |studio, cx| {
            studio.set_options_open(true, cx);
            studio.set_step_menu_open(true, cx);
        });
        let drawers = capture(cx, "tiroirs");
        drawers.save(dir.join("02-tiroir-et-etapes.png")).expect("png");
        let (islands2, frame2, renders2, identity2) = view.read_with(cx, |studio, _| {
            (
                studio.islands(),
                studio.last_frame().clone(),
                studio.render_count(),
                studio.verify_glass_identity().expect("identité"),
            )
        });
        assert_eq!(renders2, renders, "ouvrir un îlot a relancé le rendu 3D");
        assert_eq!(frame2.allocation_count, 1);
        assert_eq!(identity2.outside_changed, 0, "{identity2:?}");
        let panel = islands2
            .iter()
            .find(|i| i.id == IslandId::OptionsPanel)
            .expect("tiroir ouvert");
        let step_menu = islands2
            .iter()
            .find(|i| i.id == IslandId::StepMenu)
            .expect("liste ouverte");
        let panel_diff = changed_in(&glass, &drawers, panel.rect());
        let menu_diff = changed_in(&glass, &drawers, step_menu.rect());
        assert!(panel_diff > 5_000, "tiroir invisible : {panel_diff} px");
        assert!(menu_diff > 2_000, "liste d'étapes invisible : {menu_diff} px");

        // Passe 3 : ressort de la capsule (appui + glisser).
        view.update(cx, |studio, cx| {
            studio.set_options_open(false, cx);
            studio.set_step_menu_open(false, cx);
            studio.simulate_capsule_press(48.0, -6.0, cx);
        });
        let pressed = capture(cx, "capsule enfoncée");
        pressed.save(dir.join("03-capsule-ressort.png")).expect("png");
        let mut around = capsule_text.rect();
        around[0] -= 20.0;
        around[1] -= 20.0;
        around[2] += 40.0;
        around[3] += 40.0;
        let spring_diff = changed_in(&glass, &pressed, around);
        assert!(spring_diff > 500, "ressort invisible : {spring_diff} px");
        view.update(cx, |studio, cx| studio.simulate_capsule_release(cx));

        // Passe 4 : menu contextuel clic droit en îlot de verre.
        view.update(cx, |studio, cx| {
            studio.open_context_menu_at(640.0, 400.0, WIN_W, WIN_H, cx);
            assert!(studio.state().context_menu.open);
        });
        let with_menu = capture(cx, "menu contextuel");
        let menu_changed = changed_in(&glass, &with_menu, [640.0, 400.0, 248.0, 304.0]);
        assert!(
            menu_changed > 1_000,
            "menu contextuel clic droit invisible : {menu_changed} px"
        );

        // Passe 5 : repli opaque (préférence Verre liquide / Opaque).
        view.update(cx, |studio, cx| {
            studio.close_context_menu(cx);
            studio.toggle_surface_mode(cx);
        });
        let opaque = capture(cx, "opaque");
        opaque.save(dir.join("04-repli-opaque.png")).expect("png");
        let (opaque_identity, opaque_frame) = view.read_with(cx, |studio, _| {
            (
                studio.verify_glass_identity().expect("identité opaque"),
                studio.last_frame().clone(),
            )
        });
        assert_eq!(opaque_frame.glass_shapes, 0);
        assert_eq!(opaque_identity.inside_changed + opaque_identity.outside_changed, 0);
        let glass_vs_opaque = changed_in(&glass, &opaque, capsule_text.rect());
        assert!(glass_vs_opaque > 500, "le repli opaque doit changer la capsule");

        println!(
            "gpui_capture_ok={}x{} avatar=\"{}\" pipelines={} vue={}x{} ilots={} skin_px={} capsule_px_clairs={} hors_ilots_identiques={} empreinte_modifiee={}/{} tiroir_px={} etapes_px={} ressort_px={} menu_px={} rendus_3d_constants={} gpu_ms={:.3} verre_ms={:.3} total_ms={:.3}",
            glass.width(),
            glass.height(),
            frame.avatar_label,
            frame.active_pipelines,
            frame.width,
            frame.height,
            islands.len(),
            warm_skin_pixels,
            capsule_bright,
            identity.outside_total,
            identity.inside_changed,
            identity.inside_total,
            panel_diff,
            menu_diff,
            spring_diff,
            menu_changed,
            renders2 == renders,
            frame.render_ms,
            frame.glass_ms,
            start.elapsed().as_secs_f64() * 1000.0
        );
        cx.quit();
    });
}
