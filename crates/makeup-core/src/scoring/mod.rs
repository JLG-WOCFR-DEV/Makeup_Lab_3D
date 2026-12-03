//! challenge-score-v1, en espace UV canonique. Les agrégats sont en double précision.
//! La réduction des texels, les gradients et la carte thermique gardent leurs arrondis Float32.
mod color;
use crate::domain::require;
pub use color::{delta_e, lab};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const MODEL: &str = "challenge-score-v1";
const GROUPS: [&str; 5] = ["teint", "joues", "paupieres", "levres", "sourcils"];
#[derive(Clone, Serialize, Deserialize)]
pub struct Grid {
    pub model: String,
    pub size: usize,
    pub group: Vec<i8>,
    pub coverage: Vec<f32>,
    pub linear: Vec<f32>,
    pub weighted: Vec<f32>,
    pub weight: Vec<f32>,
}
impl Grid {
    fn validate(&self) -> Result<(), String> {
        let cells = self.group.len();
        require(
            self.model == MODEL
                && self.size > 0
                && self.size.checked_mul(self.size) == Some(cells)
                && self.coverage.len() == cells
                && self.weight.len() == cells
                && cells.checked_mul(3) == Some(self.linear.len())
                && self.weighted.len() == self.linear.len(),
            "Grille incompatible",
        )?;
        require(
            self.group.iter().all(|g| (-1..5).contains(g))
                && self
                    .coverage
                    .iter()
                    .chain(&self.weight)
                    .all(|v| (0.0..=1.0).contains(v))
                && self
                    .linear
                    .iter()
                    .chain(&self.weighted)
                    .all(|v| v.is_finite() && *v >= 0.),
            "Valeur de grille invalide",
        )
    }
    fn coverage_at(&self, i: usize) -> f64 {
        f64::from(self.coverage[i])
    }
    fn rgb(&self, i: usize) -> [f64; 3] {
        std::array::from_fn(|c| f64::from(self.linear[i * 3 + c]))
    }
}

pub struct Composite<'a> {
    pub size: usize,
    pub mask: &'a [u8],
    pub color: &'a [u8],
    pub transmit: &'a [u8],
    pub surface: &'a [u8],
}
#[derive(Clone, Copy, Default)]
struct Texels {
    count: u32,
    cover: f64,
    colour: [f64; 3],
    tinted: [f64; 3],
}
pub fn challenge_grid(c: Composite<'_>, size: usize) -> Result<Grid, String> {
    require(
        c.size > 0
            && c.size.checked_mul(c.size) == Some(c.mask.len())
            && c.mask.len().checked_mul(4) == Some(c.color.len())
            && c.color.len() == c.transmit.len()
            && c.color.len() == c.surface.len()
            && (1..=1024).contains(&size),
        "Dimensions de composition invalides",
    )?;
    let cells = size * size;
    let mut grid = Grid {
        model: MODEL.into(),
        size,
        group: vec![-1; cells],
        coverage: vec![0.; cells],
        linear: vec![0.; 3 * cells],
        weighted: vec![0.; 3 * cells],
        weight: vec![0.; cells],
    };
    // Une ligne à la fois pour borner le coût du comptage des cinq groupes.
    for cy in 0..size {
        let mut row = vec![[Texels::default(); 5]; size];
        for y in (cy * c.size).div_ceil(size)..((cy + 1) * c.size).div_ceil(size) {
            for x in 0..c.size {
                let i = y * c.size + x;
                let code = c.mask[i];
                let g = match code {
                    1 | 2 => 1,
                    3 | 4 => 3,
                    5 | 6 => 2,
                    7 | 10 | 13 => 0,
                    8 | 9 => 4,
                    _ => continue,
                };
                let slot = &mut row[x * size / c.size][g];
                let skin = if g == 3 {
                    [0.43, 0.25, 0.23]
                } else {
                    [0.52, 0.4, 0.32]
                };
                let cov = f64::from(c.color[4 * i + 3].max(c.surface[4 * i])) / 255.;
                slot.count += 1;
                slot.cover += cov;
                for (ch, b) in skin.into_iter().enumerate() {
                    let r = f64::from(c.color[4 * i + ch]) / 255.;
                    let t = f64::from(c.transmit[4 * i + ch]) / 255.;
                    let seen = r + t * b / (1. - r * b).max(1e-6);
                    slot.colour[ch] += seen;
                    slot.tinted[ch] += seen * cov;
                }
            }
        }
        for (x, slots) in row.iter().enumerate() {
            let (g, s) = slots
                .iter()
                .enumerate()
                .rev()
                .max_by_key(|(_, s)| s.count)
                .unwrap();
            if s.count == 0 {
                continue;
            }
            let i = cy * size + x;
            let count = f64::from(s.count);
            grid.group[i] = g as i8;
            grid.coverage[i] = (s.cover / count) as f32;
            grid.weight[i] = grid.coverage[i];
            for ch in 0..3 {
                grid.linear[i * 3 + ch] = (s.colour[ch] / count) as f32;
                grid.weighted[i * 3 + ch] = (s.tinted[ch] / count) as f32
            }
        }
    }
    Ok(grid)
}
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupScore {
    pub group: &'static str,
    pub ratio: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub absent: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delta_e: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lightness: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warmth: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub missing: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weaker_side: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hardness: Option<f64>,
}
#[derive(Serialize)]
pub struct Axis {
    pub axis: &'static str,
    pub ratio: f64,
    pub points: f64,
    pub max: f64,
    pub groups: Vec<GroupScore>,
}
#[derive(Serialize)]
pub struct Heatmap {
    pub size: usize,
    pub values: Vec<f32>,
    pub active: Vec<u8>,
}
#[derive(Serialize)]
pub struct Score {
    pub model: &'static str,
    pub total: f64,
    pub axes: BTreeMap<&'static str, Axis>,
    pub heatmap: Heatmap,
}

#[derive(Clone, Copy, Default)]
struct Stats {
    mass: f64,
    weight: f64,
    rgb: [f64; 3],
    peak: f64,
    squares: f64,
    sum: f64,
    right: f64,
    left: f64,
    diff: f64,
    paired: f64,
}
impl Stats {
    fn hardness(&self) -> f64 {
        if self.sum > 1e-9 && self.peak > 1e-6 {
            self.squares / self.sum / self.peak
        } else {
            0.
        }
    }
    fn asymmetry(&self) -> f64 {
        if self.paired > 1e-9 {
            self.diff / self.paired
        } else {
            0.
        }
    }
    fn lab(&self) -> [f64; 3] {
        lab(self.rgb.map(|c| c / self.weight))
    }
}
fn analyse(grid: &Grid) -> ([Stats; 5], Vec<f32>) {
    let n = grid.size;
    let mut stats = [Stats::default(); 5];
    let mut grad = Vec::with_capacity(n * n);
    for i in 0..n * n {
        let x = i % n;
        let y = i / n;
        let c = grid.coverage_at(i);
        let at = |valid: bool, j: usize| if valid { grid.coverage_at(j) } else { 0. };
        let dx = (at(x + 1 < n, i + 1) - c)
            .abs()
            .max((c - at(x > 0, i.saturating_sub(1))).abs());
        let dy = (at(y + 1 < n, i + n) - c)
            .abs()
            .max((c - at(y > 0, i.saturating_sub(n))).abs());
        let v = dx.hypot(dy) as f32;
        grad.push(v);
        let g = grid.group[i];
        if g >= 0 {
            let s = &mut stats[g as usize];
            s.mass += c;
            s.weight += f64::from(grid.weight[i]);
            s.peak = s.peak.max(c);
            for k in 0..3 {
                s.rgb[k] += f64::from(grid.weighted[3 * i + k])
            }
            s.sum += f64::from(v);
            s.squares += f64::from(v).powi(2);
        }
        if x < n.div_ceil(2) {
            let j = y * n + n - 1 - x;
            let other = grid.group[j];
            for (p, group) in [g, other].into_iter().enumerate() {
                if group < 0 || (p == 1 && group == g) {
                    continue;
                }
                let a = if g == group { c } else { 0. };
                let b = if other == group {
                    grid.coverage_at(j)
                } else {
                    0.
                };
                let s = &mut stats[group as usize];
                s.right += a;
                s.left += b;
                s.paired += a + b;
                s.diff += (a - b).abs();
            }
        }
    }
    (stats, grad)
}
fn threshold(s: &[Stats; 5]) -> f64 {
    if s.iter().any(|g| g.mass > 1e-6) && s.iter().all(|g| g.mass < 2.) {
        1e-6
    } else {
        2.
    }
}
fn axis(
    name: &'static str,
    max: f64,
    groups: Vec<GroupScore>,
    weights: Option<&[f64]>,
    empty: bool,
) -> Axis {
    let mut sum = 0.;
    let mut wsum = 0.;
    for (i, g) in groups.iter().enumerate() {
        let w = weights.map_or(1., |w| w[i]);
        sum += g.ratio * w;
        wsum += w
    }
    let ratio = if empty {
        0.
    } else if groups.is_empty() {
        1.
    } else {
        (sum / wsum.max(1e-12)).clamp(0., 1.)
    };
    Axis {
        axis: name,
        max,
        groups,
        ratio,
        points: (ratio * max * 10.).round() / 10.,
    }
}
pub fn score_challenge(current: &Grid, target: &Grid) -> Result<Score, String> {
    current.validate()?;
    target.validate()?;
    require(current.size == target.size, "Tailles de défi incompatibles")?;
    let (cs, cg) = analyse(current);
    let (ts, tg) = analyse(target);
    let cmin = threshold(&cs);
    let tmin = threshold(&ts);
    let mut heatmap = Heatmap {
        size: current.size,
        values: vec![0.; cg.len()],
        active: vec![0; cg.len()],
    };
    let mut placement_mass = [[0f64; 4]; 5];
    for i in 0..cg.len() {
        let a = current.group[i];
        let b = target.group[i];
        let c = if a >= 0 { current.coverage_at(i) } else { 0. };
        let t = if b >= 0 { target.coverage_at(i) } else { 0. };
        for (p, g) in [a, b].into_iter().enumerate() {
            if g < 0 || (p == 1 && g == a) {
                continue;
            }
            let x = if a == g { c } else { 0. };
            let y = if b == g { t } else { 0. };
            let m = &mut placement_mass[g as usize];
            m[0] += x.min(y);
            m[1] += x.max(y);
            m[2] += (y - x).max(0.);
            m[3] += (x - y).max(0.);
        }
        if c.max(t) < 0.04 {
            continue;
        }
        heatmap.active[i] = 1;
        let d = c - t;
        let edge = f64::from(cg[i]) - f64::from(tg[i]);
        let intensity = |v: f64| (v / 0.5).clamp(0.3, 1.);
        let verdict = if a >= 0 && b >= 0 && a != b {
            if c >= t { intensity(c) } else { -intensity(t) }
        } else if d > 0.12 || edge > 0.18 || t < 0.04 {
            intensity(d.max(edge))
        } else if d < -0.12 || c < 0.04 {
            -intensity(-d)
        } else {
            let de = delta_e(lab(current.rgb(i)), lab(target.rgb(i)));
            if de > 8. {
                -(0.3 + (de - 8.) / 20.).min(1.)
            } else {
                0.
            }
        };
        heatmap.values[i] = verdict as f32;
    }
    let (mut colors, mut placements, mut weights, mut symmetries, mut blends) =
        (vec![], vec![], vec![], vec![], vec![]);
    for (g, &group) in GROUPS.iter().enumerate() {
        let (c, t) = (&cs[g], &ts[g]);
        let cp = c.mass >= cmin;
        let tp = t.mass >= tmin;
        let base = || GroupScore {
            group,
            ..Default::default()
        };
        let absent = || GroupScore {
            absent: Some(true),
            ..base()
        };
        if tp {
            require(t.weight > 1e-9, "Masse cible sans couleur pondérée")?;
            colors.push(if cp && c.weight > 1e-9 {
                let lc = c.lab();
                let lt = t.lab();
                let de = delta_e(lc, lt);
                GroupScore {
                    ratio: (1. - de / 20.).clamp(0., 1.),
                    delta_e: Some(de),
                    lightness: Some(lc[0] - lt[0]),
                    warmth: Some(lc[2] - lt[2]),
                    ..base()
                }
            } else {
                absent()
            });
            blends.push(if cp {
                let hc = c.hardness();
                let ht = t.hardness();
                let (ratio, hardness) = if ht <= 1e-9 {
                    if hc <= 1e-9 { (1., 1.) } else { (0.5, 2.) }
                } else if hc <= 1e-9 {
                    (0., 0.)
                } else {
                    let h = hc / ht;
                    ((1. - h.log2().abs() / 2.).clamp(0., 1.), h)
                };
                GroupScore {
                    ratio,
                    hardness: Some(hardness),
                    ..base()
                }
            } else {
                absent()
            });
        }
        if cp || tp {
            let [intersection, union, missing, extra] = placement_mass[g];
            placements.push(GroupScore {
                ratio: if union > 1e-9 {
                    intersection / union
                } else {
                    1.
                },
                missing: Some(missing),
                extra: Some(extra),
                ..base()
            });
            weights.push(c.mass.max(t.mass).sqrt());
            if g > 0 {
                symmetries.push(if cp {
                    let reference = if tp { t.asymmetry() } else { 0. };
                    let weaker_side =
                        if c.paired > 1e-9 && (c.right - c.left).abs() / c.paired > 0.15 {
                            Some(if c.right < c.left { "droit" } else { "gauche" })
                        } else {
                            None
                        };
                    GroupScore {
                        ratio: (1.
                            - (c.asymmetry() - reference).max(0.) / (1. - reference).max(1e-6))
                        .clamp(0., 1.),
                        weaker_side,
                        ..base()
                    }
                } else {
                    absent()
                })
            }
        }
    }
    let empty = ts.iter().any(|s| s.mass > 1e-6)
        && (cs.iter().all(|s| s.mass <= 1e-6)
            || (ts.iter().any(|s| s.mass >= 2.) && cs.iter().all(|s| s.mass < 2.)));
    let axes = [
        axis("color", 30., colors, None, empty),
        axis("placement", 30., placements, Some(&weights), empty),
        axis("symmetry", 20., symmetries, None, empty),
        axis("blend", 20., blends, None, empty),
    ];
    let total = (axes.iter().map(|a| a.ratio * a.max).sum::<f64>() * 10.).round() / 10.;
    Ok(Score {
        model: MODEL,
        total,
        axes: axes.into_iter().map(|a| (a.axis, a)).collect(),
        heatmap,
    })
}
