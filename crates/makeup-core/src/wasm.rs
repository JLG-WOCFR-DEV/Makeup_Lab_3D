//! Liaison indépendante du DOM, utilisable aussi dans Node et les workers.
use crate::{
    domain::MakeupLook,
    flow::{self, Coefficients, Patch},
    paint_engine::{PaintAtlas, PigmentModel, RegionGridMeta, atlas::unpack_region_grids},
    project_io, scoring,
};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn validate_look_json(text: &str) -> Result<String, String> {
    Ok(MakeupLook::parse(text)?.schema_version.clone())
}
#[wasm_bindgen]
pub fn flow_step(
    data: &mut [f32],
    mask: &[u8],
    patch_json: &str,
    coefficients_json: &str,
    steps: usize,
) -> Result<(), String> {
    let patch: Patch = serde_json::from_str(patch_json).map_err(|e| e.to_string())?;
    let coeff: Coefficients = serde_json::from_str(coefficients_json).map_err(|e| e.to_string())?;
    flow::advance(data, &mut vec![0.; data.len()], mask, patch, coeff, steps)
}
#[wasm_bindgen]
pub fn score_challenge(current: &str, target: &str) -> Result<String, String> {
    let parse = |text: &str| serde_json::from_str::<scoring::Grid>(text).map_err(|e| e.to_string());
    serde_json::to_string(&scoring::score_challenge(
        &parse(current)?,
        &parse(target)?,
    )?)
    .map_err(|e| e.to_string())
}
#[wasm_bindgen]
pub fn decode_project_summary(bytes: &[u8], mask: &[u8]) -> Result<String, String> {
    Ok(project_io::decode(bytes, mask)?.summary().to_string())
}

fn replay_atlas(
    look_json: &str,
    size: usize,
    mask: &[u8],
    grids_meta_json: &str,
    grids_blob: &[u8],
) -> Result<(MakeupLook, PaintAtlas), String> {
    let look = MakeupLook::parse(look_json)?;
    let metas: Vec<RegionGridMeta> =
        serde_json::from_str(grids_meta_json).map_err(|e| e.to_string())?;
    let grids = unpack_region_grids(&metas, grids_blob)?;
    let mut atlas = PaintAtlas::new(size, mask.to_vec(), grids)?;
    atlas.replay(&look)?;
    Ok((look, atlas))
}

/// Rejoue un look sur CPU WASM et renvoie les tampons Float32 LE `[scalar][material][tools]`.
#[wasm_bindgen]
pub fn replay_look_checkpoint(
    look_json: &str,
    size: usize,
    mask: &[u8],
    grids_meta_json: &str,
    grids_blob: &[u8],
) -> Result<Vec<u8>, String> {
    let (look, atlas) = replay_atlas(look_json, size, mask, grids_meta_json, grids_blob)?;
    let cp = atlas.checkpoint(&look)?;
    let mut out = Vec::with_capacity((cp.scalar.len() + cp.material.len() + cp.tools.len()) * 4);
    for f in cp.scalar.iter().chain(&cp.material).chain(&cp.tools) {
        out.extend_from_slice(&f.to_le_bytes());
    }
    Ok(out)
}

/// Rejoue et compose un look en textures RGBA8 concaténées (`color`, `surface`, `transmit`,
/// `brows`, `fuzz`, `finish`, puis `fx.{duo,glow,params,tint}` si un calque porte un fini FX).
#[wasm_bindgen]
pub fn replay_and_compose(
    look_json: &str,
    size: usize,
    mask: &[u8],
    grids_meta_json: &str,
    grids_blob: &[u8],
    overlay: bool,
    km: bool,
) -> Result<Vec<u8>, String> {
    let (look, atlas) = replay_atlas(look_json, size, mask, grids_meta_json, grids_blob)?;
    let model = if km {
        PigmentModel::PigmentKmV1
    } else {
        PigmentModel::Alpha
    };
    let composed = atlas.compose(&look, [0.52, 0.4, 0.32], [0.43, 0.25, 0.23], overlay, model);
    let tex_count = if composed.fx.is_some() { 10 } else { 6 };
    let mut out = Vec::with_capacity(composed.color.len() * tex_count);
    out.extend_from_slice(&composed.color);
    out.extend_from_slice(&composed.surface);
    out.extend_from_slice(&composed.transmit);
    out.extend_from_slice(&composed.brows);
    out.extend_from_slice(&composed.fuzz);
    out.extend_from_slice(&composed.finish);
    if let Some(fx) = composed.fx {
        out.extend_from_slice(&fx.duo);
        out.extend_from_slice(&fx.glow);
        out.extend_from_slice(&fx.params);
        out.extend_from_slice(&fx.tint);
    }
    Ok(out)
}
