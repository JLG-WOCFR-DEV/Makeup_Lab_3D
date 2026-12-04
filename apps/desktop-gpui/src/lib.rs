//! Fondation du studio natif Rust/GPUI (`apps/desktop-gpui`) — Lot 39a.
//!
//! Assemble :
//! - le thème « Liquid Glass » / Sillage (`theme`), avec bascule verre liquide / opaque (`.solid-ui`) ;
//! - l'état synchronisé du studio, des outils pinceaux et du menu contextuel clic droit (`state`) ;
//! - le profil Native Shell macOS (`shell`) adossé à `nsh-platform-macos 0.7.2` ;
//! - le pont de rendu Metal hors-écran (`viewport`) sur `crates/makeup-render` (`wgpu 30.0.1`) et `crates/makeup-core` ;
//! - les overlays GPUI (`ui`) : TitleBar 34 px, panneau gauche options graphiques repliable,
//!   dock vertical d'outils pinceaux et menu contextuel clic droit façon Photoshop.
#![forbid(unsafe_code)]

pub mod shell;
pub mod state;
pub mod theme;
pub mod ui;
pub mod viewport;
