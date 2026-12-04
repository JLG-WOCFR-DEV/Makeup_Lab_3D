//! Pilote du harnais. Les chronomètres excluent fichiers, processus, copies initiales et JSON.
#![forbid(unsafe_code)]
use makeup_core::{
    domain::{MakeupLook, Product},
    flow::{self, Patch},
    geometry::{
        bvh::{Bvh, Ray, Side},
        face_shape,
        hair_skull::{self, FibreSkullGuard, HairCardBinding, OutTangents},
        zone_outlines,
    },
    paint_engine::{PaintAtlas, PigmentModel, RegionGridMeta, atlas::unpack_region_grids},
    project_io,
    scoring::{Composite, Grid, challenge_grid, score_challenge},
};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::json;
use std::{env, fs, hint::black_box, time::Instant};
type Error = Box<dyn std::error::Error>;
fn read<T: DeserializeOwned>(name: &str) -> Result<T, Error> {
    Ok(serde_json::from_slice(&fs::read(name)?)?)
}
fn read_f32s(path: &str) -> Result<Vec<f32>, Error> {
    let bytes = fs::read(path)?;
    Ok(bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
        .collect())
}
fn read_f64s(path: &str) -> Result<Vec<f64>, Error> {
    let bytes = fs::read(path)?;
    Ok(bytes
        .chunks_exact(8)
        .map(|b| f64::from_le_bytes(b.try_into().unwrap()))
        .collect())
}
fn read_u32s(path: &str) -> Result<Vec<u32>, Error> {
    let bytes = fs::read(path)?;
    Ok(bytes
        .chunks_exact(4)
        .map(|b| u32::from_le_bytes(b.try_into().unwrap()))
        .collect())
}
fn median(mut times: Vec<f64>) -> f64 {
    times.sort_by(f64::total_cmp);
    times[times.len() / 2]
}
fn write_f32s(path: &str, data: &[f32]) -> Result<(), Error> {
    let mut bytes = Vec::with_capacity(data.len() * 4);
    for f in data {
        bytes.extend_from_slice(&f.to_le_bytes());
    }
    fs::write(path, bytes)?;
    Ok(())
}
fn write_f64s(path: &str, data: &[f64]) -> Result<(), Error> {
    let mut bytes = Vec::with_capacity(data.len() * 8);
    for f in data {
        bytes.extend_from_slice(&f.to_le_bytes());
    }
    fs::write(path, bytes)?;
    Ok(())
}
fn write_i16s(path: &str, data: &[i16]) -> Result<(), Error> {
    let mut bytes = Vec::with_capacity(data.len() * 2);
    for v in data {
        bytes.extend_from_slice(&v.to_le_bytes());
    }
    fs::write(path, bytes)?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HairSkullMeta {
    centre: [f64; 3],
    columns: usize,
    rows: usize,
    max_polar: f64,
    exclusion_count: usize,
    to_root: [f64; 16],
    from_root_linear: [f64; 9],
    clearance: f64,
    maximum_push: f64,
    packed_tangents: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FaceShapeMeta {
    weights: Vec<f64>,
    to_local: [f64; 16],
    normal_to_local: [f64; 9],
}
fn main() -> Result<(), Error> {
    let args: Vec<_> = env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("look") => {
            for path in &args[1..] {
                println!(
                    "{}",
                    MakeupLook::parse(&fs::read_to_string(path)?)?.schema_version
                )
            }
        }
        Some("project") if args.len() == 4 => {
            let mask = fs::read(&args[2])?;
            let p = project_io::decode(&fs::read(&args[1])?, &mask)?;
            fs::write(&args[3], project_io::encode(&p, &mask)?)?;
            println!("{}", p.summary())
        }
        Some("flow") if args.len() == 7 => {
            let patch: Patch = read(&args[1])?;
            let product: Product = read(&args[2])?;
            let cfg = flow::coefficients(&product, patch.width);
            let mask = fs::read(&args[3])?;
            let bytes = fs::read(&args[4])?;
            let src: Vec<_> = bytes
                .chunks_exact(4)
                .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
                .collect();
            let mut field = src.clone();
            let mut scratch = vec![0.; field.len()];
            let mut times = vec![];
            let steps = args[6].parse()?;
            for rep in 0..8 {
                field.copy_from_slice(&src);
                let start = Instant::now();
                flow::advance(
                    black_box(&mut field),
                    &mut scratch,
                    &mask,
                    patch,
                    cfg,
                    steps,
                )?;
                if rep > 0 {
                    times.push(start.elapsed().as_secs_f64() * 1000.)
                }
            }
            write_f32s(&args[5], &field)?;
            println!("{}", json!({"ms":median(times),"coefficients":cfg}))
        }
        Some("grid") if args.len() == 8 => {
            let grid = challenge_grid(
                Composite {
                    size: args[1].parse()?,
                    mask: &fs::read(&args[2])?,
                    color: &fs::read(&args[3])?,
                    transmit: &fs::read(&args[4])?,
                    surface: &fs::read(&args[5])?,
                },
                args[6].parse()?,
            )?;
            fs::write(&args[7], serde_json::to_vec(&grid)?)?;
        }
        Some("score") if args.len() == 4 => {
            let c: Grid = read(&args[1])?;
            let t: Grid = read(&args[2])?;
            let mut times = vec![];
            for rep in 0..8 {
                let start = Instant::now();
                let s = black_box(score_challenge(black_box(&c), &t)?);
                if rep > 0 {
                    times.push(start.elapsed().as_secs_f64() * 1000.)
                }
                drop(s)
            }
            fs::write(&args[3], serde_json::to_vec(&score_challenge(&c, &t)?)?)?;
            println!("{}", json!({"ms":median(times)}))
        }
        Some("paint") if args.len() == 10 => {
            let look = MakeupLook::parse(&fs::read_to_string(&args[1])?)?;
            let size: usize = args[2].parse()?;
            let mask = fs::read(&args[3])?;
            let metas: Vec<RegionGridMeta> = read(&args[4])?;
            let grids_blob = fs::read(&args[5])?;
            let grids = unpack_region_grids(&metas, &grids_blob)?;
            let overlay = args[6] == "1";
            let model = match args[7].as_str() {
                "pigment-km-v1" => PigmentModel::PigmentKmV1,
                _ => PigmentModel::Alpha,
            };
            let prefix = &args[8];
            let reps: usize = args[9].parse()?;
            let mut atlas = PaintAtlas::new(size, mask, grids)?;
            let mut replay_times = Vec::new();
            let mut compose_times = Vec::new();
            let mut total_times = Vec::new();
            let mut last_composed = None;
            for rep in 0..=reps {
                let t0 = Instant::now();
                atlas.replay(black_box(&look))?;
                let t1 = Instant::now();
                let composed = black_box(atlas.compose(
                    black_box(&look),
                    [0.52, 0.4, 0.32],
                    [0.43, 0.25, 0.23],
                    overlay,
                    model,
                ));
                let t2 = Instant::now();
                if rep > 0 {
                    replay_times.push((t1 - t0).as_secs_f64() * 1000.0);
                    compose_times.push((t2 - t1).as_secs_f64() * 1000.0);
                    total_times.push((t2 - t0).as_secs_f64() * 1000.0);
                }
                last_composed = Some(composed);
            }
            let cp = atlas.checkpoint(&look)?;
            let composed = last_composed.unwrap();
            write_f32s(&format!("{prefix}.scalar.bin"), &cp.scalar)?;
            write_f32s(&format!("{prefix}.material.bin"), &cp.material)?;
            write_f32s(&format!("{prefix}.tools.bin"), &cp.tools)?;
            fs::write(format!("{prefix}.color.bin"), &composed.color)?;
            fs::write(format!("{prefix}.surface.bin"), &composed.surface)?;
            fs::write(format!("{prefix}.transmit.bin"), &composed.transmit)?;
            fs::write(format!("{prefix}.brows.bin"), &composed.brows)?;
            fs::write(format!("{prefix}.fuzz.bin"), &composed.fuzz)?;
            fs::write(format!("{prefix}.finish.bin"), &composed.finish)?;
            let has_fx = if let Some(fx) = &composed.fx {
                fs::write(format!("{prefix}.fx.duo.bin"), &fx.duo)?;
                fs::write(format!("{prefix}.fx.glow.bin"), &fx.glow)?;
                fs::write(format!("{prefix}.fx.params.bin"), &fx.params)?;
                fs::write(format!("{prefix}.fx.tint.bin"), &fx.tint)?;
                true
            } else {
                false
            };
            println!(
                "{}",
                json!({
                    "replayMs": median(replay_times),
                    "composeMs": median(compose_times),
                    "totalMs": median(total_times),
                    "hasFx": has_fx,
                    "cells": cp.layout.count,
                    "toolsLen": cp.tools.len()
                })
            );
        }
        Some("zone") if args.len() == 6 => {
            let raw = fs::read(&args[1])?;
            let classes: Vec<i8> = raw.into_iter().map(|b| b as i8).collect();
            let size: usize = args[2].parse()?;
            let reach: f32 = args[3].parse()?;
            let out_path = &args[4];
            let reps: usize = args[5].parse()?;
            let mut times = Vec::new();
            let mut last = Vec::new();
            for rep in 0..=reps {
                let t0 = Instant::now();
                let f = black_box(zone_outlines::signed_zone_field(
                    black_box(&classes),
                    size,
                    reach,
                )?);
                if rep > 0 {
                    times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
                last = f;
            }
            write_f32s(out_path, &last)?;
            println!("{}", json!({ "ms": median(times) }));
        }
        Some("hair-skull") if args.len() == 5 => {
            let meta: HairSkullMeta = read(&args[1])?;
            let prefix = &args[2];
            let out_prefix = &args[3];
            let reps: usize = args[4].parse()?;
            let envelope = read_f64s(&format!("{prefix}.envelope.bin"))?;
            let offsets = read_f64s(&format!("{prefix}.offsets.bin"))?;
            let exclusions = read_f64s(&format!("{prefix}.exclusions.bin"))?;
            let points = read_f64s(&format!("{prefix}.points.bin"))?;
            let binding_indices = read_u32s(&format!("{prefix}.indices.bin"))?;
            let binding_weights = read_f32s(&format!("{prefix}.weights.bin"))?;
            let source = read_f32s(&format!("{prefix}.source.bin"))?;
            let source_rest = read_f32s(&format!("{prefix}.source_rest.bin"))?;
            let rotations = read_f32s(&format!("{prefix}.rotations.bin"))?;
            let rest = read_f32s(&format!("{prefix}.rest.bin"))?;
            let normals = read_f32s(&format!("{prefix}.normals.bin"))?;
            let tangents = read_f32s(&format!("{prefix}.tangents.bin"))?;
            let guard = FibreSkullGuard {
                centre: meta.centre,
                columns: meta.columns,
                rows: meta.rows,
                max_polar: meta.max_polar,
                envelope: &envelope,
                offsets: &offsets,
                exclusions: &exclusions,
                exclusion_count: meta.exclusion_count,
                to_root: meta.to_root,
                from_root_linear: meta.from_root_linear,
                clearance: meta.clearance,
                maximum_push: meta.maximum_push,
            };
            let point_count = points.len() / 3;
            let mut excl_out = vec![0.0f64; point_count * 4];
            let mut excl_times = Vec::new();
            for rep in 0..=reps {
                let t0 = Instant::now();
                let mut tmp = [0.0f64; 3];
                for p in 0..point_count {
                    let pushed = hair_skull::resolve_skull_exclusion(
                        black_box(points[p * 3]),
                        points[p * 3 + 1],
                        points[p * 3 + 2],
                        &guard,
                        &mut tmp,
                    )?;
                    excl_out[p * 4] = if pushed { 1.0 } else { 0.0 };
                    excl_out[p * 4 + 1] = tmp[0];
                    excl_out[p * 4 + 2] = tmp[1];
                    excl_out[p * 4 + 3] = tmp[2];
                }
                if rep > 0 {
                    excl_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            write_f64s(&format!("{out_prefix}.excl.bin"), &excl_out)?;

            let mut output = vec![0.0f32; rest.len()];
            let mut out_normals = vec![0.0f32; normals.len()];
            let mut out_tan_f32 = vec![0.0f32; tangents.len()];
            let mut out_tan_i16 = vec![0i16; tangents.len()];
            let binding = HairCardBinding {
                indices: &binding_indices,
                weights: &binding_weights,
            };
            let mut fit_times = Vec::new();
            let mut pushed_sections = 0usize;
            for rep in 0..=reps {
                let t0 = Instant::now();
                pushed_sections = if meta.packed_tangents {
                    black_box(hair_skull::fit_fibre_buffers(
                        binding,
                        black_box(&source),
                        &source_rest,
                        &rotations,
                        &rest,
                        &normals,
                        Some(&tangents),
                        &mut output,
                        &mut out_normals,
                        Some(OutTangents::I16(&mut out_tan_i16)),
                        Some(&guard),
                    )?)
                } else {
                    black_box(hair_skull::fit_fibre_buffers(
                        binding,
                        black_box(&source),
                        &source_rest,
                        &rotations,
                        &rest,
                        &normals,
                        Some(&tangents),
                        &mut output,
                        &mut out_normals,
                        Some(OutTangents::F32(&mut out_tan_f32)),
                        Some(&guard),
                    )?)
                };
                if rep > 0 {
                    fit_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            write_f32s(&format!("{out_prefix}.pos.bin"), &output)?;
            write_f32s(&format!("{out_prefix}.norm.bin"), &out_normals)?;
            if meta.packed_tangents {
                write_i16s(&format!("{out_prefix}.tan.bin"), &out_tan_i16)?;
            } else {
                write_f32s(&format!("{out_prefix}.tan.bin"), &out_tan_f32)?;
            }
            println!(
                "{}",
                json!({
                    "exclMs": median(excl_times),
                    "fitMs": median(fit_times),
                    "pushedSections": pushed_sections
                })
            );
        }
        Some("bvh") if args.len() == 8 => {
            let positions = read_f32s(&args[1])?;
            let indices = read_u32s(&args[2])?;
            let rays_raw = read_f64s(&args[3])?;
            let side = match args[4].as_str() {
                "front" => Side::Front,
                "back" => Side::Back,
                _ => Side::Double,
            };
            let margin: f64 = args[5].parse()?;
            let out_path = &args[6];
            let reps: usize = args[7].parse()?;
            let ray_count = rays_raw.len() / 8;
            let mut build_times = Vec::new();
            let mut bvh = Bvh::build(&positions, Some(&indices), margin)?;
            for rep in 0..=reps {
                let t0 = Instant::now();
                bvh = black_box(Bvh::build(black_box(&positions), Some(&indices), margin)?);
                if rep > 0 {
                    build_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            let mut out = vec![0.0f64; ray_count * 10];
            let mut ray_times = Vec::new();
            let mut hits = 0usize;
            for rep in 0..=reps {
                hits = 0;
                let t0 = Instant::now();
                for r in 0..ray_count {
                    let o = r * 8;
                    let ray = Ray {
                        origin: [rays_raw[o], rays_raw[o + 1], rays_raw[o + 2]],
                        direction: [rays_raw[o + 3], rays_raw[o + 4], rays_raw[o + 5]],
                        near: rays_raw[o + 6],
                        far: rays_raw[o + 7],
                    };
                    let d = r * 10;
                    if let Some(hit) =
                        black_box(bvh.raycast_closest(&positions, Some(&indices), ray, side)?)
                    {
                        hits += 1;
                        out[d] = 1.0;
                        out[d + 1] = hit.triangle_index as f64;
                        out[d + 2] = hit.distance;
                        out[d + 3] = hit.point[0];
                        out[d + 4] = hit.point[1];
                        out[d + 5] = hit.point[2];
                        out[d + 6] = hit.barycentric[0];
                        out[d + 7] = hit.barycentric[1];
                        out[d + 8] = hit.barycentric[2];
                        out[d + 9] = if hit.back_face { 1.0 } else { 0.0 };
                    } else {
                        out[d..d + 10].fill(0.0);
                    }
                }
                if rep > 0 {
                    ray_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            write_f64s(out_path, &out)?;
            println!(
                "{}",
                json!({
                    "buildMs": median(build_times),
                    "raycastMs": median(ray_times),
                    "hits": hits,
                    "nodes": bvh.node_count()
                })
            );
        }
        Some("face-shape") if args.len() == 5 => {
            let meta: FaceShapeMeta = read(&args[1])?;
            let prefix = &args[2];
            let out_prefix = &args[3];
            let reps: usize = args[4].parse()?;
            let base_pos = read_f32s(&format!("{prefix}.pos.bin"))?;
            let base_norm = read_f32s(&format!("{prefix}.norm.bin"))?;
            let base_tan = read_f32s(&format!("{prefix}.tan.bin"))?;
            let packed = read_f32s(&format!("{prefix}.fields.bin"))?;
            let indices = read_u32s(&format!("{prefix}.indices.bin"))?;
            let stride = (base_pos.len() / 3) * 12;
            let fields: Vec<&[f32]> = (0..meta.weights.len())
                .map(|k| &packed[k * stride..(k + 1) * stride])
                .collect();
            let mut out_pos = vec![0.0f32; base_pos.len()];
            let mut out_norm = vec![0.0f32; base_norm.len()];
            let mut out_tan = vec![0.0f32; base_tan.len()];
            let mut deform_times = Vec::new();
            for rep in 0..=reps {
                let t0 = Instant::now();
                face_shape::deform_face_buffers(
                    black_box(&mut out_pos),
                    &mut out_norm,
                    Some(&mut out_tan),
                    &base_pos,
                    &base_norm,
                    Some(&base_tan),
                    &fields,
                    &meta.weights,
                    &meta.to_local,
                    &meta.normal_to_local,
                )?;
                if rep > 0 {
                    deform_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            let mut smooth_norm = vec![0.0f32; base_pos.len()];
            let mut normals_times = Vec::new();
            for rep in 0..=reps {
                let t0 = Instant::now();
                face_shape::recompute_smooth_normals(
                    black_box(&out_pos),
                    Some(&indices),
                    black_box(&mut smooth_norm),
                )?;
                if rep > 0 {
                    normals_times.push(t0.elapsed().as_secs_f64() * 1000.0);
                }
            }
            write_f32s(&format!("{out_prefix}.pos.bin"), &out_pos)?;
            write_f32s(&format!("{out_prefix}.norm.bin"), &out_norm)?;
            write_f32s(&format!("{out_prefix}.tan.bin"), &out_tan)?;
            write_f32s(&format!("{out_prefix}.smooth.bin"), &smooth_norm)?;
            println!(
                "{}",
                json!({
                    "deformMs": median(deform_times),
                    "normalsMs": median(normals_times)
                })
            );
        }
        _ => {
            return Err(
                "Commande attendue : look, project, flow, grid, score, paint, zone, hair-skull, bvh ou face-shape".into(),
            )
        }
    }
    Ok(())
}
