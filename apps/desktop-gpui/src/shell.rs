//! Intégration Native Shell (`nsh-platform-macos = 0.9.0`) pour la fenêtre macOS.
//!
//! Expose les métadonnées et capacités de la fenêtre native macOS (Vibrancy / backdrop,
//! transparence, apparence sombre, politique d'activation) sans code `unsafe`, et construit
//! les `WindowOptions` GPUI alignées sur le style Sillage / NSH.

use gpui_kit::{
    App, Size, TitlebarOptions, WindowBackgroundAppearance, WindowBounds, WindowOptions, point, px,
    size,
};

use crate::theme::{SurfaceMode, TITLEBAR_HEIGHT_PX};

/// Identifiant de bundle natif du studio desktop.
pub const APP_ID: &str = "fr.makeuplab.studio.desktop";
/// Titre par défaut de la fenêtre.
pub const WINDOW_TITLE: &str = "Makeup Lab 3D — Studio Natif";
/// Version verrouillée de `nsh-platform-macos`.
pub const NSH_MACOS_VERSION: &str = "0.9.0";

/// Profil de fenêtre native partagé entre la configuration GPUI et `nsh-platform-macos`.
#[derive(Clone, Debug, PartialEq)]
pub struct NativeShellProfile {
    pub app_id: String,
    pub title: String,
    pub surface_mode: SurfaceMode,
    pub vibrancy_supported: bool,
    pub backdrop_material: &'static str,
    pub titlebar_height_px: f32,
    pub display_p3: bool,
    /// Plein écran système (`F`, bouton ⛶) : fenêtre normale redimensionnable, donc
    /// `NSWindowCollectionBehavior::FullScreenPrimary`, comme NSH le choisit pour une
    /// fenêtre de niveau normal maximisable (`Limits::standalone()`).
    pub fullscreen_primary: bool,
    pub nsh_crate_version: &'static str,
}

impl NativeShellProfile {
    #[must_use]
    pub fn for_surface_mode(surface_mode: SurfaceMode) -> Self {
        let is_macos = cfg!(target_os = "macos");
        let vibrancy = is_macos && surface_mode.is_glass();
        Self {
            app_id: APP_ID.to_owned(),
            title: WINDOW_TITLE.to_owned(),
            surface_mode,
            vibrancy_supported: is_macos,
            backdrop_material: if vibrancy {
                "NSVisualEffectView · behindWindow (Liquid Glass)"
            } else {
                "Opaque · .solid-ui"
            },
            titlebar_height_px: TITLEBAR_HEIGHT_PX,
            // `gpui-fast-apple 0.1.10` déclenche une assertion ObjC sur `-[CAMetalLayer setColorspace:]`
            // en profil debug si `use_display_p3: true` (`^v` au lieu de `^{CGColorSpace=}`).
            display_p3: false,
            fullscreen_primary: is_macos,
            nsh_crate_version: NSH_MACOS_VERSION,
        }
    }

    /// Construit la configuration `nsh_platform_macos::AppOptions` prête pour l'hébergement NSH.
    #[cfg(target_os = "macos")]
    #[must_use]
    pub fn build_nsh_app_options(&self, window_size: (i32, i32)) -> nsh_platform_macos::AppOptions {
        nsh_platform_macos::AppOptions {
            app_id: self.app_id.clone(),
            title: self.title.clone(),
            size: window_size,
            appearance: nsh_platform_macos::Appearance::Dark,
            activation_policy: nsh_platform_macos::ActivationPolicy::Regular,
            limits: nsh_platform_macos::Limits::standalone(),
            transparent: self.surface_mode.is_glass(),
            fps: false,
            ..Default::default()
        }
    }

    /// Construit les `WindowOptions` GPUI alignées (TitleBar transparente 34 px, Vibrancy Blurred).
    #[must_use]
    pub fn build_gpui_window_options(
        &self,
        window_size: Size<gpui_kit::Pixels>,
        visible: bool,
        cx: &App,
    ) -> WindowOptions {
        WindowOptions {
            window_bounds: Some(WindowBounds::centered(None, window_size, cx)),
            titlebar: Some(TitlebarOptions {
                title: Some(self.title.clone().into()),
                appears_transparent: true,
                traffic_light_position: Some(point(px(12.0), px(10.0))),
            }),
            focus: visible,
            show: visible,
            is_movable: true,
            app_owns_titlebar_drag: true,
            is_resizable: true,
            is_minimizable: true,
            window_background: if self.surface_mode.is_glass() {
                WindowBackgroundAppearance::Blurred
            } else {
                WindowBackgroundAppearance::Opaque
            },
            app_id: Some(self.app_id.clone()),
            window_min_size: Some(size(px(960.0), px(620.0))),
            use_display_p3: self.display_p3,
            ..Default::default()
        }
    }

    /// Résumé lisible affiché dans la TitleBar et la section Performance.
    #[must_use]
    pub fn badge_label(&self) -> String {
        if self.surface_mode.is_glass() {
            format!("NSH {} · Vibrancy", self.nsh_crate_version)
        } else {
            format!("NSH {} · Opaque", self.nsh_crate_version)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_shell_profile_configures_vibrancy_and_nsh_options() {
        let glass = NativeShellProfile::for_surface_mode(SurfaceMode::LiquidGlass);
        assert_eq!(glass.app_id, APP_ID);
        assert!((glass.titlebar_height_px - 34.0).abs() < f32::EPSILON);
        assert_eq!(glass.nsh_crate_version, "0.9.0");

        #[cfg(target_os = "macos")]
        {
            assert!(glass.vibrancy_supported);
            assert!(!glass.display_p3);
            assert!(glass.fullscreen_primary);
            let opts = glass.build_nsh_app_options((1280, 800));
            assert_eq!(opts.app_id, APP_ID);
            assert_eq!(opts.title, WINDOW_TITLE);
            assert_eq!(opts.size, (1280, 800));
            assert_eq!(opts.appearance, nsh_platform_macos::Appearance::Dark);
            assert!(opts.transparent);

            let opaque = NativeShellProfile::for_surface_mode(SurfaceMode::Opaque);
            let opaque_opts = opaque.build_nsh_app_options((1280, 800));
            assert!(!opaque_opts.transparent);
            assert!(opaque.badge_label().contains("Opaque"));
        }
    }
}
