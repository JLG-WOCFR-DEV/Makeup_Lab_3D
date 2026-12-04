//! Liaison indépendante du DOM, utilisable aussi dans Node et les workers.
use crate::{
    domain::MakeupLook,
    flow::{self, Coefficients, Patch},
    geometry::{
        bvh::{Bvh, Ray, RayHit, Side},
        face_shape,
        hair_skull::{self, FibreSkullGuard, HairCardBinding, OutTangents},
        zone_outlines,
    },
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

/// Champ de distance signée sur grille UV (`zone-outlines-v1`).
#[wasm_bindgen]
pub fn signed_zone_field(classes: &[i8], size: usize, reach: f32) -> Result<Vec<f32>, String> {
    zone_outlines::signed_zone_field(classes, size, reach).map_err(str::to_owned)
}

fn parse_guard<'a>(
    cfg: &[f64],
    envelope: &'a [f64],
    offsets: &'a [f64],
    exclusions: &'a [f64],
    with_matrices: bool,
) -> Result<FibreSkullGuard<'a>, String> {
    let min_len = if with_matrices { 34 } else { 9 };
    if cfg.len() < min_len {
        return Err("Paramètres de garde crânienne incomplets.".into());
    }
    let to_root = if with_matrices {
        cfg[9..25].try_into().unwrap()
    } else {
        [0.0; 16]
    };
    let from_root_linear = if with_matrices {
        cfg[25..34].try_into().unwrap()
    } else {
        [0.0; 9]
    };
    Ok(FibreSkullGuard {
        centre: [cfg[0], cfg[1], cfg[2]],
        columns: cfg[3] as usize,
        rows: cfg[4] as usize,
        max_polar: cfg[5],
        envelope,
        offsets,
        exclusions,
        exclusion_count: cfg[6] as usize,
        to_root,
        from_root_linear,
        clearance: cfg[7],
        maximum_push: cfg[8],
    })
}

/// Exclusion crâne / ellipsoïdes (`hair-skull-fit-v2`).
/// `cfg` = `[cx, cy, cz, columns, rows, max_polar, exclusion_count, clearance, maximum_push]`.
/// Renvoie `[pousse(0|1), px, py, pz]`.
#[wasm_bindgen]
pub fn resolve_skull_exclusion(
    rx: f64,
    ry: f64,
    rz: f64,
    cfg: &[f64],
    envelope: &[f64],
    offsets: &[f64],
    exclusions: &[f64],
) -> Result<Vec<f64>, String> {
    let guard = parse_guard(cfg, envelope, offsets, exclusions, false)?;
    let mut out = [0.0; 3];
    let pushed =
        hair_skull::resolve_skull_exclusion(rx, ry, rz, &guard, &mut out).map_err(str::to_owned)?;
    Ok(vec![if pushed { 1.0 } else { 0.0 }, out[0], out[1], out[2]])
}

/// Plaquage des fibres (`hair-skull-fit-v2`).
/// Passer `guard_cfg` vide sans garde, et `tangents` / `out_tangents` vides sans tangentes.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn fit_fibre_buffers(
    binding_indices: &[u32],
    binding_weights: &[f32],
    source: &[f32],
    source_rest: &[f32],
    rotations: &[f32],
    rest: &[f32],
    normals: &[f32],
    tangents: &[f32],
    output: &mut [f32],
    out_normals: &mut [f32],
    out_tangents: &mut [f32],
    guard_cfg: &[f64],
    envelope: &[f64],
    offsets: &[f64],
    exclusions: &[f64],
) -> Result<usize, String> {
    let guard = if guard_cfg.is_empty() {
        None
    } else {
        Some(parse_guard(guard_cfg, envelope, offsets, exclusions, true)?)
    };
    let (t_in, t_out) = if tangents.is_empty() || out_tangents.is_empty() {
        (None, None)
    } else {
        (Some(tangents), Some(OutTangents::F32(out_tangents)))
    };
    hair_skull::fit_fibre_buffers(
        HairCardBinding {
            indices: binding_indices,
            weights: binding_weights,
        },
        source,
        source_rest,
        rotations,
        rest,
        normals,
        t_in,
        output,
        out_normals,
        t_out,
        guard.as_ref(),
    )
    .map_err(str::to_owned)
}

fn parse_ray_and_side(ray: &[f64], side: u8) -> Result<(Ray, Side), String> {
    if ray.len() < 6 {
        return Err("Rayon incomplet.".into());
    }
    let near = if ray.len() >= 7 { ray[6] } else { 0.0 };
    let far = if ray.len() >= 8 {
        ray[7]
    } else {
        f64::INFINITY
    };
    let s = match side {
        0 => Side::Front,
        1 => Side::Back,
        _ => Side::Double,
    };
    Ok((
        Ray {
            origin: [ray[0], ray[1], ray[2]],
            direction: [ray[3], ray[4], ray[5]],
            near,
            far,
        },
        s,
    ))
}

fn push_hit(out: &mut Vec<f64>, hit: &RayHit) {
    out.extend_from_slice(&[
        hit.triangle_index as f64,
        hit.distance,
        hit.point[0],
        hit.point[1],
        hit.point[2],
        hit.barycentric[0],
        hit.barycentric[1],
        hit.barycentric[2],
        if hit.back_face { 1.0 } else { 0.0 },
    ]);
}

/// Poignée WASM d’une BVH réutilisable pour lancer des rayons sur un maillage.
#[wasm_bindgen]
pub struct GeometryBvh {
    inner: Bvh,
}

#[wasm_bindgen]
impl GeometryBvh {
    #[wasm_bindgen(constructor)]
    pub fn new(positions: &[f32], indices: &[u32], margin: f64) -> Result<GeometryBvh, String> {
        let idx = if indices.is_empty() {
            None
        } else {
            Some(indices)
        };
        let inner = Bvh::build(positions, idx, margin).map_err(str::to_owned)?;
        Ok(Self { inner })
    }

    pub fn raycast(
        &self,
        positions: &[f32],
        indices: &[u32],
        ray: &[f64],
        side: u8,
        all_hits: bool,
    ) -> Result<Vec<f64>, String> {
        let (r, s) = parse_ray_and_side(ray, side)?;
        let idx = if indices.is_empty() {
            None
        } else {
            Some(indices)
        };
        let mut out = Vec::new();
        if all_hits {
            for hit in &self
                .inner
                .raycast_all(positions, idx, r, s)
                .map_err(str::to_owned)?
            {
                push_hit(&mut out, hit);
            }
        } else if let Some(hit) = self
            .inner
            .raycast_closest(positions, idx, r, s)
            .map_err(str::to_owned)?
        {
            push_hit(&mut out, &hit);
        }
        Ok(out)
    }
}

/// Déformation morphologique (`face-shape-kernel`) sur tampons `f32` non entrelacés.
/// `params` concatène `to_local[16]`, `normal_to_local[9]` puis `weights[k]`.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn deform_face_buffers(
    out_positions: &mut [f32],
    out_normals: &mut [f32],
    out_tangents: &mut [f32],
    base_positions: &[f32],
    base_normals: &[f32],
    base_tangents: &[f32],
    packed_fields: &[f32],
    params: &[f64],
) -> Result<(), String> {
    if params.len() < 25 {
        return Err("Matrices to_local / normal_to_local incomplètes.".into());
    }
    let weights = &params[25..];
    let stride = (out_positions.len() / 3) * 12;
    if packed_fields.len() < stride.saturating_mul(weights.len()) {
        return Err("Tampon packed_fields insuffisant.".into());
    }
    let fields: Vec<&[f32]> = (0..weights.len())
        .map(|k| &packed_fields[k * stride..(k + 1) * stride])
        .collect();
    let (bt, ot) = if base_tangents.is_empty() || out_tangents.is_empty() {
        (None, None)
    } else {
        (Some(base_tangents), Some(out_tangents))
    };
    face_shape::deform_face_buffers(
        out_positions,
        out_normals,
        ot,
        base_positions,
        base_normals,
        bt,
        &fields,
        weights,
        params[0..16].try_into().unwrap(),
        params[16..25].try_into().unwrap(),
    )
    .map_err(str::to_owned)
}

/// Recalcul de normales lisses pondérées par l’aire sur tampons `f32`.
#[wasm_bindgen]
pub fn recompute_smooth_normals(
    positions: &[f32],
    indices: &[u32],
    out_normals: &mut [f32],
) -> Result<(), String> {
    let idx = if indices.is_empty() {
        None
    } else {
        Some(indices)
    };
    face_shape::recompute_smooth_normals(positions, idx, out_normals).map_err(str::to_owned)
}
