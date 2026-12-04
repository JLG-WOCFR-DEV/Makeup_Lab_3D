//! Portage fidèle de `packages/paint-engine/src/` en Rust pur (`#![forbid(unsafe_code)]`).
//! Conserve la même arithmétique Float64 interne et les mêmes arrondis Float32 de stockage
//! que le moteur CPU de référence TypeScript.
pub mod atlas;
pub mod brush_transfer;
pub mod contact;
pub mod film;
pub mod fx;
pub mod optics;
pub mod pickup;
pub mod stamps;

use crate::domain::{Layer, MakeupLook, REGIONS, require};
use serde::Deserialize;

pub use atlas::{ComposedAtlas, ComposedFx, PaintAtlas, PaintCheckpoint};
pub use brush_transfer::{BrushTransferReport, FiniteBrushPlan, PlannedStamp, brush_capacity};
pub use contact::{
    BrushContactModel, BrushContactSpec, BrushStencilSpec, ContactBrush, ContactProfile,
    StencilShape, contact_area, contact_profile, contact_weight, face_target_bits, profile_weight,
    stencil_distance, stencil_mask, stencil_weight, subzone_cells,
};
pub use film::{FILM_HZ, FilmProfile, MaterialTotals, film_profile, wet_fraction};
pub use fx::{
    FxProfile, SparkleProfile, brow_gel_coverage, duochrome_shift_color, fresnel_weight,
    fx_profile, glitter_response, has_fx, sparkle_profile,
};
pub use optics::{KmCoefficients, KmLayer, PigmentModel, km_coefficients, km_layer, km_over};
pub use pickup::{
    PickupModel, PickupProfile, clean_tool, pickup_duration, pickup_profile, pickup_stamp,
    pickup_surface_stamp, tool_amount,
};
pub use stamps::{Stamp, grain_noise, stroke_stamps};

/// Grille de stockage d'un calque : tuile à sa propre résolution (`atlas-density-v1..v4`) ou atlas uniforme.
#[derive(Clone, Debug)]
pub struct LayerGrid {
    pub resolution: usize,
    pub x0: usize,
    pub y0: usize,
    pub width: usize,
    pub height: usize,
    pub mask: Vec<u8>,
}

impl LayerGrid {
    pub fn uniform(size: usize, mask: Vec<u8>) -> Self {
        Self {
            resolution: size,
            x0: 0,
            y0: 0,
            width: size,
            height: size,
            mask,
        }
    }
}

/// Grille régionale indexée par `(code_région, résolution)`.
#[derive(Clone, Debug)]
pub struct RegionGridEntry {
    pub region_code: u8,
    pub grid: LayerGrid,
}

/// Descripteur d'une grille régionale fournie pour un atlas adaptatif.
#[derive(Clone, Debug, Deserialize)]
pub struct RegionGridMeta {
    pub region: String,
    pub resolution: usize,
    pub x0: usize,
    pub y0: usize,
    pub width: usize,
    pub height: usize,
}

/// Tuile de stockage d'un calque dans un checkpoint ou une disposition.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LayerTile {
    pub id: String,
    pub region_code: u8,
    pub x: usize,
    pub y: usize,
    pub width: usize,
    pub height: usize,
    pub offset: usize,
    pub resolution: Option<usize>,
}

/// Disposition dense des tuiles d'un look.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PaintLayout {
    pub tiles: Vec<LayerTile>,
    pub count: usize,
    pub size: usize,
}

/// Code global d'une région canonique (1..=13), 0 si inconnue.
pub fn region_code(region: &str) -> u8 {
    REGIONS
        .iter()
        .position(|&name| name == region)
        .map_or(0, |index| (index + 1) as u8)
}

/// Résolution de la grille d'une région pour le modèle de densité du look.
pub fn density_resolution(look: &MakeupLook, size: usize, region: &str) -> Result<usize, String> {
    let Some(model) = look.density_model() else {
        return Ok(size);
    };
    let factor = match (model, region) {
        ("atlas-density-v4", "rightCheek" | "leftCheek") => 0.75,
        (_, "rightCheek" | "leftCheek") => 1.0,
        (_, "upperLip" | "lowerLip" | "rightEyelid" | "leftEyelid") => 2.0,
        (_, "faceSkin") => 0.5,
        (
            "atlas-density-v2" | "atlas-density-v3" | "atlas-density-v4",
            "rightEyebrow" | "leftEyebrow",
        ) => 2.0,
        (
            "atlas-density-v3" | "atlas-density-v4",
            "neck" | "outerSkin" | "rightEyelashes" | "leftEyelashes",
        ) => 2.0,
        _ => return Err("Région absente du modèle de densité".into()),
    };
    Ok((size as f64 * factor).round() as usize)
}

pub(crate) fn find_region_grid(
    grids: &[RegionGridEntry],
    code: u8,
    resolution: usize,
) -> Option<usize> {
    grids
        .iter()
        .position(|g| g.region_code == code && g.grid.resolution == resolution)
}

/// Construit la disposition dense des tuiles, identique à `buildPaintLayout`.
pub fn build_paint_layout(
    size: usize,
    mask: &[u8],
    look: &MakeupLook,
    layers: &[Layer],
    region_grids: &[RegionGridEntry],
) -> Result<PaintLayout, String> {
    require(
        mask.len() == size * size,
        "Masque incompatible avec l’atlas",
    )?;
    let mut bounds = [(size, size, 0usize, 0usize, false); 13];
    for y in 0..size {
        let row = y * size;
        for x in 0..size {
            let code = mask[row + x];
            if code == 0 {
                continue;
            }
            let idx = usize::from(code - 1);
            require(idx < 13, "Région inconnue dans le masque")?;
            let b = &mut bounds[idx];
            if !b.4 {
                *b = (x, y, x, y, true);
            } else {
                b.0 = b.0.min(x);
                b.1 = b.1.min(y);
                b.2 = b.2.max(x);
                b.3 = b.3.max(y);
            }
        }
    }
    let has_density = look.density_model().is_some();
    let mut count = 0usize;
    let mut tiles = Vec::with_capacity(layers.len());
    for layer in layers {
        let code = region_code(&layer.region);
        require(code > 0, "Région non simulée")?;
        let resolution = if has_density {
            density_resolution(look, size, &layer.region)?
        } else {
            size
        };
        let tile = if resolution == size {
            let (x0, y0, x1, y1, present) = bounds[usize::from(code - 1)];
            require(present, "Région vide dans le masque")?;
            LayerTile {
                id: layer.id.clone(),
                region_code: code,
                x: x0,
                y: y0,
                width: x1 - x0 + 1,
                height: y1 - y0 + 1,
                offset: count,
                resolution: None,
            }
        } else {
            let idx = find_region_grid(region_grids, code, resolution)
                .ok_or("Grille de région absente pour l'atlas adaptatif")?;
            let grid = &region_grids[idx].grid;
            LayerTile {
                id: layer.id.clone(),
                region_code: code,
                x: grid.x0,
                y: grid.y0,
                width: grid.width,
                height: grid.height,
                offset: count,
                resolution: Some(resolution),
            }
        };
        count += tile.width * tile.height;
        tiles.push(tile);
    }
    Ok(PaintLayout {
        tiles,
        count: count.max(1),
        size,
    })
}

/// Voisinage de couture pour les calques denses, dans le même ordre que `SEAM_NEIGHBOURS`.
pub(crate) const SEAM_NEIGHBOURS: [(isize, isize); 9] = [
    (0, 0),
    (-1, 0),
    (1, 0),
    (0, -1),
    (0, 1),
    (-1, -1),
    (1, -1),
    (-1, 1),
    (1, 1),
];
