//! Liaison indépendante du DOM, utilisable aussi dans Node et les workers.
use crate::{
    domain::MakeupLook,
    flow::{self, Coefficients, Patch},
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
