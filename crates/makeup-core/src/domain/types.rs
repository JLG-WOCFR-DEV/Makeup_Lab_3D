use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
pub type Attributes = BTreeMap<String, Value>;
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Parameters {
    pub viscosity: f64,
    pub adhesion: f64,
    pub grain: f64,
    pub pigment_strength: f64,
    pub spread: f64,
    pub wetness: f64,
    pub roughness: f64,
    pub specular: f64,
    pub optical_tint_linear: [f64; 3],
    pub seed: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Product {
    pub id: String,
    pub family: String,
    pub allowed_regions: Vec<String>,
    pub parameters: Parameters,
    #[serde(flatten)]
    pub attributes: Attributes,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Atlas {
    pub id: String,
    pub atlas_version: String,
    pub topology_version: String,
    pub width: u32,
    pub height: u32,
    pub region_mask_version: String,
    pub handedness: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Model {
    pub model: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FlowEvent {
    pub tick: u32,
    pub enabled: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Simulation {
    pub model: String,
    pub tick: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flow_events: Option<Vec<FlowEvent>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanEvent {
    pub id: String,
    pub product_id: String,
    pub after_stroke_id: Option<String>,
    pub tick: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShadeSwap {
    pub model: String,
    pub id: String,
    pub after_stroke_id: Option<String>,
    pub clean_count: usize,
    pub from: Product,
    pub to: Product,
}
/// Matrice symétrique du disque unité de peau vers l'atlas, v vers le haut (`skin-width.ts`).
pub type Footprint = [f64; 3];
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Uv {
    pub u: f64,
    pub v: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FaceGem {
    pub model: String,
    pub id: String,
    pub kind: String,
    pub size: String,
    pub uv: Uv,
    pub twist: f64,
    pub group: u32,
    pub after_stroke_id: Option<String>,
    pub clean_count: usize,
    pub swap_count: usize,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layer {
    pub id: String,
    pub product_id: String,
    pub region: String,
    pub order: i32,
    pub visible: bool,
    pub opacity: f64,
    #[serde(flatten)]
    pub attributes: Attributes,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stroke {
    pub id: String,
    pub layer_id: String,
    pub mode: String,
    #[serde(rename = "radiusUV")]
    pub radius_uv: f64,
    pub load: f64,
    pub seed: u32,
    pub samples: Vec<Sample>,
    #[serde(flatten)]
    pub attributes: Attributes,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub uv: Uv,
    pub pressure: f64,
    pub angle_rad: f64,
    pub t_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub simulation_tick: Option<u32>,
    /// brush-contact-v4 : ovale de l'atlas [uu, uv, vv] qui donne un rond sur la peau.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footprint: Option<Footprint>,
    #[serde(flatten)]
    pub attributes: Attributes,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LookData {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub schema_version: String,
    pub atlas: Atlas,
    pub products: Vec<Product>,
    pub layers: Vec<Layer>,
    pub strokes: Vec<Stroke>,
    pub checkpoints: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metadata: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub brush_reserves: Option<BTreeMap<String, f64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub simulation: Option<Simulation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_clean_events: Option<Vec<CleanEvent>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub atlas_density: Option<Model>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shade_swaps: Option<Vec<ShadeSwap>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paint_mapping: Option<Model>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub face_gems: Option<Vec<FaceGem>>,
}
