//! Rééchantillonnage à pas UV constant (`strokeStamps`) et bruit de grain déterministe (`grainNoise`).
use crate::domain::{Footprint, Sample, Uv};
use crate::paint_engine::{LayerGrid, contact::BrushContactSpec};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stamp {
    pub uv: Uv,
    pub pressure: f64,
    pub t_ms: f64,
    pub angle_rad: f64,
    pub simulation_tick: Option<u32>,
    pub footprint: Option<Footprint>,
    pub weight: f64,
}

/// Aire de l'ovale brush-contact-v4, en part du rond annoncé.
pub fn footprint_area(footprint: Option<Footprint>) -> f64 {
    footprint.map_or(1.0, |m| m[0] * m[2] - m[1] * m[1])
}
/// Ramène un écart de l'atlas au repère de la peau.
pub fn footprint_inverse(m: Footprint) -> Footprint {
    let area = m[0] * m[2] - m[1] * m[1];
    [m[2] / area, -m[1] / area, m[0] / area]
}
/// Cellules `[x0, x1, y0, y1]` de la grille que touche l'empreinte, bornes comprises.
#[inline(never)]
pub(crate) fn stamp_bounds(stamp: &Stamp, radius: f64, g: &LayerGrid) -> Option<[usize; 4]> {
    let resolution = g.resolution as f64;
    let (reach_x, reach_y) = stamp.footprint.map_or((radius, radius), |m| {
        (radius * m[0].hypot(m[1]), radius * m[1].hypot(m[2]))
    });
    let span = |centre: f64, reach: f64, from: usize, length: usize| {
        let first = (centre - reach).floor().max(from as f64);
        let last = (centre + reach).ceil().min((from + length - 1) as f64);
        (last >= first).then_some((first as usize, last as usize))
    };
    let (x0, x1) = span(stamp.uv.u * resolution, reach_x, g.x0, g.width)?;
    let (y0, y1) = span((1.0 - stamp.uv.v) * resolution, reach_y, g.y0, g.height)?;
    Some([x0, x1, y0, y1])
}
fn between(a: Footprint, b: Footprint, t: f64) -> Footprint {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t)
}

impl From<&Sample> for Stamp {
    fn from(s: &Sample) -> Self {
        Self {
            uv: s.uv,
            pressure: s.pressure,
            t_ms: s.t_ms,
            angle_rad: s.angle_rad,
            simulation_tick: s.simulation_tick,
            footprint: s.footprint,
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
        const ROUND: Footprint = [1.0, 0.0, 1.0];
        let shaped = (a.footprint.is_some() || b.footprint.is_some())
            .then(|| (a.footprint.unwrap_or(ROUND), b.footprint.unwrap_or(ROUND)));
        let (du, dv) = (b.uv.u - a.uv.u, b.uv.v - a.uv.v);
        // brush-contact-v4 : espacement constant sur la peau, donc autant de matière au millimètre.
        let length = match shaped {
            Some((from, to)) => {
                let skin = footprint_inverse(between(from, to, 0.5));
                (skin[0] * du + skin[1] * dv).hypot(skin[1] * du + skin[2] * dv)
            }
            None => du.hypot(dv),
        };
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
                footprint: shaped.map(|(from, to)| between(from, to, t)),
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
