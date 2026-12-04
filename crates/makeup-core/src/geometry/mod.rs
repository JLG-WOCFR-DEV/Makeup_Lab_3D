//! Noyaux géométriques purs (`#![forbid(unsafe_code)]`, sans dépendance DOM).
//!
//! - [`zone_outlines`] : champ de distance signée et dilatation BFS sur grille UV (`zone-outlines-v1`).
//! - [`hair_skull`] : exclusion crâne / oreilles / pommettes et déformation des fibres (`hair-skull-fit-v2`).
//! - [`bvh`] : hiérarchie AABB (SAH + médiane) et lancer de rayon Möller–Trumbore compatible `HairPicker`.
//! - [`face_shape`] : déformation morphologique pondérée (positions, normales, tangentes) et recalcul de normales lisses.

pub mod bvh;
pub mod face_shape;
pub mod hair_skull;
pub mod zone_outlines;
