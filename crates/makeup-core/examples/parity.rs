//! Pilote du harnais. Les chronomètres excluent fichiers, processus, copies initiales et JSON.
#![forbid(unsafe_code)]
use makeup_core::{
    domain::{MakeupLook, Product},
    flow::{self, Patch},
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
            fs::write(
                &args[5],
                field
                    .iter()
                    .flat_map(|x| x.to_le_bytes())
                    .collect::<Vec<_>>(),
            )?;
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
        _ => return Err("Commande attendue : look, project, flow ou score".into()),
    }
    Ok(())
}
