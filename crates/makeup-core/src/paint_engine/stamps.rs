//! Rééchantillonnage à pas UV constant (`strokeStamps`) et bruit de grain déterministe (`grainNoise`).
use crate::domain::{Sample, Uv};
use crate::paint_engine::contact::BrushContactSpec;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stamp {
    pub uv: Uv,
    pub pressure: f64,
    pub t_ms: f64,
    pub angle_rad: f64,
    pub simulation_tick: Option<u32>,
    pub weight: f64,
}

impl From<&Sample> for Stamp {
    fn from(s: &Sample) -> Self {
        Self {
            uv: s.uv,
            pressure: s.pressure,
            t_ms: s.t_ms,
            angle_rad: s.angle_rad,
            simulation_tick: s.simulation_tick,
            weight: 1.0,
        }
    }
}

/// Un espacement UV fixe rend le rejeu indépendant de la densité d'événements pointeur.
pub fn stroke_stamps(
    samples: &[Sample],
    radius: f64,
    contact: Option<&BrushContactSpec>,
) -> Vec<Stamp> {
    if samples.is_empty() {
        return Vec::new();
    }
    let factor = contact.map_or(0.22, |c| c.brush.spacing());
    let spacing = (radius * factor).max(1.0 / 4096.0);
    let mut stamps = Vec::with_capacity(samples.len());
    stamps.push(Stamp::from(&samples[0]));
    let mut remaining = spacing;
    for pair in samples.windows(2) {
        let a = &pair[0];
        let b = &pair[1];
        let length = (b.uv.u - a.uv.u).hypot(b.uv.v - a.uv.v);
        if length == 0.0 {
            continue;
        }
        let mut distance = remaining;
        while distance <= length + 1e-10 {
            let t = distance / length;
            stamps.push(Stamp {
                uv: Uv {
                    u: a.uv.u + (b.uv.u - a.uv.u) * t,
                    v: a.uv.v + (b.uv.v - a.uv.v) * t,
                },
                pressure: a.pressure + (b.pressure - a.pressure) * t,
                t_ms: a.t_ms + (b.t_ms - a.t_ms) * t,
                angle_rad: b.angle_rad,
                simulation_tick: b.simulation_tick,
                weight: 1.0,
            });
            distance += spacing;
        }
        remaining = distance - length;
    }
    stamps
}

/// Bruit de grain identique bit à bit à `grainNoise` (`Math.imul` / `>>> 0` en JS).
#[inline]
pub fn grain_noise(x: u32, y: u32, seed: u32) -> f64 {
    let mut n = (x ^ seed).wrapping_mul(374_761_393) ^ y.wrapping_mul(668_265_263);
    n = (n ^ (n >> 13)).wrapping_mul(1_274_126_177);
    f64::from(n ^ (n >> 16)) / 4_294_967_295.0
}
