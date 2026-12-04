//! Pilote du harnais. Les chronomètres excluent fichiers, processus, copies initiales et JSON.
#![forbid(unsafe_code)]
use makeup_core::{
    domain::{MakeupLook, Product},
    flow::{self, Patch},
    paint_engine::{PaintAtlas, PigmentModel, RegionGridMeta, atlas::unpack_region_grids},
    project_io,
    scoring::{Composite, Grid, challenge_grid, score_challenge},
};
use serde::de::DeserializeOwned;
use serde_json::json;
use std::{env, fs, hint::black_box, time::Instant};
type Error = Box<dyn std::error::Error>;
fn read<T: DeserializeOwned>(name: &str) -> Result<T, Error> {
    Ok(serde_json::from_slice(&fs::read(name)?)?)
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
        _ => return Err("Commande attendue : look, project, flow, grid, score ou paint".into()),
    }
    Ok(())
}
