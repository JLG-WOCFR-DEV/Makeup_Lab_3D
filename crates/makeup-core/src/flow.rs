//! surface-flow-v1. Même ordre de lecture, quatre voisins, un arrondi Float32 par pas.
use crate::domain::{Product, require};
use serde::{Deserialize, Serialize};
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coefficients {
    pub k: f64,
    pub decay: f64,
    pub initial_vehicle: f64,
}

pub fn coefficients(product: &Product, resolution: usize) -> Coefficients {
    let p = &product.parameters;
    let powder = product.family == "powder";
    let gloss = product.family == "gloss";
    let pigment = if gloss {
        0.
    } else {
        p.pigment_strength * if powder { 1. } else { 0.45 }
    };
    let initial_vehicle = if powder {
        0.
    } else {
        (1. - pigment).min(p.wetness * 0.65)
    };
    let diffusivity = if powder {
        0.
    } else {
        (if gloss { 8e-6 } else { 2e-6 }) * p.spread * (1. - 0.8 * p.viscosity)
    };
    let rate: f64 = if powder {
        0.
    } else if gloss {
        0.012
    } else {
        0.035
    };
    Coefficients {
        k: diffusivity * resolution as f64 * resolution as f64 / 30.,
        decay: (-rate / 30.).exp(),
        initial_vehicle,
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct Patch {
    pub width: usize,
    pub height: usize,
    pub left: usize,
    pub top: usize,
    pub right: usize,
    pub bottom: usize,
    pub region: u8,
}
fn height(film: &[f32], at: usize) -> f64 {
    film[at] as f64 + film[at + 1] as f64 + film[at + 2] as f64
}

pub fn advance(
    data: &mut [f32],
    scratch: &mut [f32],
    mask: &[u8],
    patch: Patch,
    coeff: Coefficients,
    steps: usize,
) -> Result<(), String> {
    let Patch {
        width,
        height: height_with_halo,
        left,
        top,
        right,
        bottom,
        region,
    } = patch;
    let Coefficients {
        k: diffusivity,
        decay,
        initial_vehicle,
    } = coeff;
    require(
        width > 0
            && height_with_halo > 0
            && width.checked_mul(height_with_halo) == Some(mask.len())
            && mask.len().checked_mul(4) == Some(data.len())
            && data.len() == scratch.len()
            && left <= right
            && right <= width
            && top <= bottom
            && bottom <= height_with_halo,
        "Dimensions de flux incompatibles",
    )?;
    require(
        diffusivity.is_finite()
            && diffusivity >= 0.
            && (0.0..=1.0).contains(&decay)
            && (0.0..=1.0).contains(&initial_vehicle),
        "Coefficients de flux invalides",
    )?;
    if (diffusivity == 0. && decay == 1.) || left == right || top == bottom {
        return Ok(());
    }
    for _ in 0..steps {
        for y in top..bottom {
            for x in left..right {
                let cell = y * width + x;
                let at = cell * 4;
                let mut pigment = data[at] as f64;
                let mut binder = data[at + 1] as f64;
                let mut vehicle = data[at + 2] as f64;
                let mut ledger = data[at + 3] as f64;
                if diffusivity > 0.0 && mask[cell] == region {
                    let own_height = pigment + binder + vehicle;
                    // Identique à FLOW_NEIGHBORS. L'ordre des additions fait partie du résultat Float32.
                    let neighbors = [
                        cell.checked_sub(1).filter(|_| x > 0),
                        (x + 1 < width).then_some(cell + 1),
                        cell.checked_sub(width),
                        (y + 1 < height_with_halo).then_some(cell + width),
                    ];
                    for neighbor in neighbors.into_iter().flatten() {
                        if mask[neighbor] != region {
                            continue;
                        }
                        let neighbor = neighbor * 4;
                        let neighbor_height = height(data, neighbor);
                        let outgoing = own_height >= neighbor_height;
                        let (donor, donor_height, sign) = if outgoing {
                            (at, own_height, -1.0)
                        } else {
                            (neighbor, neighbor_height, 1.0)
                        };
                        let wet = if initial_vehicle > 0.0 && donor_height > 0.0 {
                            (data[donor + 2] as f64 / (donor_height * initial_vehicle))
                                .clamp(0.0, 1.0)
                        } else {
                            0.0
                        };
                        let fraction = ((diffusivity * wet * wet).min(0.24)
                            * (own_height - neighbor_height).abs()
                            / donor_height.max(1e-20))
                            * sign;
                        pigment += data[donor] as f64 * fraction;
                        binder += data[donor + 1] as f64 * fraction;
                        let moved_vehicle = data[donor + 2] as f64 * fraction;
                        vehicle += moved_vehicle;
                        ledger += moved_vehicle;
                    }
                }
                scratch[at] = pigment as f32;
                scratch[at + 1] = binder as f32;
                scratch[at + 2] = (vehicle * decay) as f32;
                scratch[at + 3] = ledger as f32;
            }
        }
        for y in top..bottom {
            let from = (y * width + left) * 4;
            let to = (y * width + right) * 4;
            data[from..to].copy_from_slice(&scratch[from..to]);
        }
    }
    Ok(())
}
