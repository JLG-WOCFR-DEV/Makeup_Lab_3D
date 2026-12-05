//! Studio natif Rust/GPUI (`apps/desktop-gpui`) — Lots 39a, 39b & 40d.
//!
//! Assemble :
//! - le chargeur MetaHuman glTF/GLB + BVH `makeup-core` (`avatar_loader`) avec repli procédural ;
//! - le thème « Liquid Glass » / Sillage (`theme`), avec bascule verre liquide / opaque (`.solid-ui`) ;
//! - l'état synchronisé du studio, la caméra orbitale, la distinction clic droit bref / orbite
//!   et les réglages des 5 pipelines matériaux (`state`) ;
//! - le profil Native Shell macOS (`shell`) adossé à `nsh-platform-macos 0.7.2` ;
//! - le pont de rendu Metal multi-pipelines (`viewport`) sur `crates/makeup-render` (`wgpu 30.0.1`)
//!   et `crates/makeup-core` ;
//! - la mise en page plein écran à îlots et le verre liquide `studio-glass-v1` (`layout`, Lot 40d) ;
//! - les overlays GPUI (`ui`) : TitleBar 34 px, panneau gauche d'options graphiques repliable,
//!   dock vertical d'outils pinceaux, peinture 3D au pointeur et menu contextuel façon Photoshop.
#![forbid(unsafe_code)]

pub mod avatar_loader;
pub mod layout;
pub mod shell;
pub mod state;
pub mod theme;
pub mod ui;
pub mod viewport;
