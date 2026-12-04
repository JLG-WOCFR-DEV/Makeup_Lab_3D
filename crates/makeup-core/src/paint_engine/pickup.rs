//! Prélèvement et estompage conservatifs (`brush-pickup-v1`, `brush-pickup-v2`) et nettoyage (`cleanTool`).
use crate::domain::{Product, require};
use crate::paint_engine::{
    LayerGrid, Stamp, brush_capacity,
    contact::{BrushContactSpec, ResolvedContact},
    contact_area, film_profile, wet_fraction,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PickupModel {
    V1,
    V2,
}

impl PickupModel {
    pub fn parse(name: &str) -> Self {
        if name == "brush-pickup-v2" {
            Self::V2
        } else {
            Self::V1
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PickupProfile {
    pub pickup_rate: f64,
    pub release_rate: f64,
    pub dry_mobility: f64,
}

#[inline]
pub fn pickup_profile(product: &Product, model: PickupModel) -> PickupProfile {
    let powder = product.family == "powder";
    let gloss = product.family == "gloss";
    let p = &product.parameters;
    match model {
        PickupModel::V2 => PickupProfile {
            pickup_rate: (if powder { 12.0 } else { 10.0 }) * (1.0 - 0.35 * p.adhesion),
            release_rate: 9.0 * (0.5 + 0.5 * p.spread) * (1.0 - 0.35 * p.viscosity),
            dry_mobility: 0.65,
        },
        PickupModel::V1 => PickupProfile {
            dry_mobility: 0.1,
            pickup_rate: (if powder {
                6.0
            } else if gloss {
                5.0
            } else {
                3.0
            }) * (1.0 - 0.65 * p.adhesion),
            release_rate: (if powder || gloss { 8.0 } else { 5.0 })
                * (0.5 + 0.5 * p.spread)
                * (1.0 - 0.6 * p.viscosity),
        },
    }
}

#[inline]
pub fn pickup_duration(stamps: &[Stamp], index: usize) -> f64 {
    if index == 0 {
        1.0 / 60.0
    } else {
        ((stamps[index].t_ms - stamps[index - 1].t_ms) / 1000.0).clamp(1.0 / 240.0, 0.05)
    }
}

#[inline]
pub fn tool_amount(values: &[f64; 4]) -> f64 {
    values[0] + values[1] + values[2] + values[3]
}

/// Transfère les 4 canaux portés L/P/B/V vers les 4 canaux retirés (bilan conservatif).
pub fn clean_tool(values: &mut [f32; 8]) {
    for c in 0..4 {
        values[c + 4] = (f64::from(values[c + 4]) + f64::from(values[c])) as f32;
        values[c] = 0.0;
    }
}

#[allow(clippy::too_many_arguments)]
fn collect_cells(
    g: &LayerGrid,
    region: u8,
    stamp: &Stamp,
    radius_uv: f64,
    powder: bool,
    contact: Option<&BrushContactSpec>,
    subzones: Option<&[u32]>,
    out: &mut Vec<(usize, f64)>,
) {
    let resolution = g.resolution as f64;
    let radius = radius_uv * resolution;
    let cx = stamp.uv.u * resolution;
    let cy = (1.0 - stamp.uv.v) * resolution;
    let kernel = contact.map(|spec| ResolvedContact::new(spec, stamp, radius_uv, g, subzones));
    let y0 = (cy - radius).floor().max(g.y0 as f64) as usize;
    let y1 = (cy + radius).ceil().min((g.y0 + g.height - 1) as f64);
    let x0 = (cx - radius).floor().max(g.x0 as f64) as usize;
    let x1 = (cx + radius).ceil().min((g.x0 + g.width - 1) as f64);
    if y1 < y0 as f64 || x1 < x0 as f64 {
        return;
    }
    let y1 = y1 as usize;
    let x1 = x1 as usize;
    for y in y0..=y1 {
        let row = (y - g.y0) * g.width;
        let dy_px = y as f64 + 0.5 - cy;
        for x in x0..=x1 {
            let i = row + (x - g.x0);
            if g.mask[i] != region {
                continue;
            }
            let d = (x as f64 + 0.5 - cx).hypot(dy_px) / radius;
            if d < 1.0 {
                let weight = match &kernel {
                    Some(k) => k.eval(x, y),
                    None => (1.0 - d * d).powf(if powder { 2.8 } else { 0.7 }),
                };
                out.push((i, weight));
            }
        }
    }
}

/// Trois passes locales de `brush-pickup-v1` sur un calque unique.
#[allow(clippy::too_many_arguments)]
pub fn pickup_stamp(
    mut legacy: Option<&mut [f32]>,
    mut material: Option<&mut [f32]>,
    tool: &mut [f32; 8],
    grid: &LayerGrid,
    region: u8,
    stamp: &Stamp,
    radius_uv: f64,
    product: &Product,
    dt: f64,
    contact: Option<&BrushContactSpec>,
    subzones: Option<&[u32]>,
) -> Result<(), String> {
    require(
        !(tool[0] > 0.0 && legacy.is_none())
            && !((f64::from(tool[1]) + f64::from(tool[2]) + f64::from(tool[3])) > 0.0
                && material.is_none()),
        "Champ de destination absent pour la matière de l’estompeur",
    )?;
    let resolution = grid.resolution as f64;
    let area = resolution * resolution;
    let powder = product.family == "powder";
    let profile = pickup_profile(product, PickupModel::V1);
    let film = film_profile(product);
    let release_fraction = (1.0 - (-profile.release_rate * stamp.pressure * dt).exp()).min(0.5);
    let pickup_fraction = 1.0 - (-profile.pickup_rate * stamp.pressure * dt).exp();

    let mut cells = Vec::new();
    collect_cells(
        grid, region, stamp, radius_uv, powder, contact, subzones, &mut cells,
    );
    let mut weight_sum = 0.0;
    for &(_, w) in &cells {
        weight_sum += w;
    }
    if weight_sum == 0.0 {
        return Ok(());
    }
    let released = [
        f64::from(tool[0]) * release_fraction,
        f64::from(tool[1]) * release_fraction,
        f64::from(tool[2]) * release_fraction,
        f64::from(tool[3]) * release_fraction,
    ];
    let carried = [
        f64::from(tool[0]) - released[0],
        f64::from(tool[1]) - released[1],
        f64::from(tool[2]) - released[2],
        f64::from(tool[3]) - released[3],
    ];
    let mut requested = [0.0_f64; 4];

    for &(i, weight) in &cells {
        let at = i * 4;
        let scale = (weight * area) / weight_sum;
        if let Some(leg) = legacy.as_deref_mut() {
            leg[i] = (f64::from(leg[i]) + released[0] * scale) as f32;
        }
        if let Some(mat) = material.as_deref_mut() {
            for c in 0..3 {
                mat[at + c] = (f64::from(mat[at + c]) + released[c + 1] * scale) as f32;
            }
            mat[at + 3] = (f64::from(mat[at + 3]) + released[3] * scale) as f32;
        }
        let (p, b, v) = match material.as_deref() {
            Some(mat) => (
                f64::from(mat[at]),
                f64::from(mat[at + 1]),
                f64::from(mat[at + 2]),
            ),
            None => (0.0, 0.0, 0.0),
        };
        let wet = wet_fraction(v, p + b + v, film.vehicle);
        let frac_legacy = pickup_fraction * weight;
        let frac_film = pickup_fraction
            * weight
            * film.smudge_mobility
            * if powder { 1.0 } else { 0.1 + 0.9 * wet };
        if let Some(leg) = legacy.as_deref() {
            requested[0] += (f64::from(leg[i]) * frac_legacy) / area;
        }
        if let Some(mat) = material.as_deref() {
            for c in 0..3 {
                requested[c + 1] += (f64::from(mat[at + c]) * frac_film) / area;
            }
        }
    }

    let capacity = (brush_capacity(product) - tool_amount(&carried)).max(0.0);
    let ratio = (capacity / tool_amount(&requested).max(1e-20)).min(1.0);

    for &(i, weight) in &cells {
        let at = i * 4;
        let (p, b, v) = match material.as_deref() {
            Some(mat) => (
                f64::from(mat[at]),
                f64::from(mat[at + 1]),
                f64::from(mat[at + 2]),
            ),
            None => (0.0, 0.0, 0.0),
        };
        let wet = wet_fraction(v, p + b + v, film.vehicle);
        let frac_legacy = pickup_fraction * weight;
        let frac_film = pickup_fraction
            * weight
            * film.smudge_mobility
            * if powder { 1.0 } else { 0.1 + 0.9 * wet };
        if let Some(leg) = legacy.as_deref_mut() {
            let cur = f64::from(leg[i]);
            leg[i] = (cur - cur * frac_legacy * ratio) as f32;
        }
        if let Some(mat) = material.as_deref_mut() {
            let moved_vehicle = f64::from(mat[at + 2]) * frac_film * ratio;
            for c in 0..3 {
                let cur = f64::from(mat[at + c]);
                mat[at + c] = (cur - cur * frac_film * ratio) as f32;
            }
            mat[at + 3] = (f64::from(mat[at + 3]) - moved_vehicle) as f32;
        }
    }
    for c in 0..4 {
        tool[c] = (carried[c] + requested[c] * ratio) as f32;
    }
    Ok(())
}

pub struct PickupSurface<'a> {
    pub legacy: &'a mut [f32],
    pub material: &'a mut [f32],
    pub region: u8,
    pub grid: &'a LayerGrid,
    pub subzones: Option<&'a [u32]>,
}

/// `continuous-skin-v1` : un poids normalisé UV et un seul budget fini sur toutes les grilles de la surface.
#[allow(clippy::too_many_arguments)]
pub fn pickup_surface_stamp(
    surfaces: &mut [PickupSurface<'_>],
    tool: &mut [f32; 8],
    stamp: &Stamp,
    radius_uv: f64,
    product: &Product,
    dt: f64,
    contact: Option<&BrushContactSpec>,
    model: PickupModel,
) {
    let profile = pickup_profile(product, model);
    let film = film_profile(product);
    let powder = product.family == "powder";
    let release_fraction = (1.0 - (-profile.release_rate * stamp.pressure * dt).exp()).min(0.5);
    let pickup_fraction = 1.0 - (-profile.pickup_rate * stamp.pressure * dt).exp();

    let mut surface_cells: Vec<Vec<(usize, f64)>> = Vec::with_capacity(surfaces.len());
    let mut weight_area = 0.0;
    for surf in surfaces.iter() {
        let mut cells = Vec::new();
        collect_cells(
            surf.grid,
            surf.region,
            stamp,
            radius_uv,
            powder,
            contact,
            surf.subzones,
            &mut cells,
        );
        let area = (surf.grid.resolution as f64) * (surf.grid.resolution as f64);
        for &(_, w) in &cells {
            weight_area += w / area;
        }
        surface_cells.push(cells);
    }
    if weight_area == 0.0 {
        return;
    }
    let footprint = match model {
        PickupModel::V2 => weight_area.max(contact_area(stamp, radius_uv, contact, powder)),
        PickupModel::V1 => weight_area,
    };
    let contact_fraction = weight_area / footprint;
    let released = [
        f64::from(tool[0]) * release_fraction * contact_fraction,
        f64::from(tool[1]) * release_fraction * contact_fraction,
        f64::from(tool[2]) * release_fraction * contact_fraction,
        f64::from(tool[3]) * release_fraction * contact_fraction,
    ];
    let remaining = [
        f64::from(tool[0]) - released[0],
        f64::from(tool[1]) - released[1],
        f64::from(tool[2]) - released[2],
        f64::from(tool[3]) - released[3],
    ];
    let mut requested = [0.0_f64; 4];
    let mobility_base = match model {
        PickupModel::V2 => film.smudge_mobility.max(0.6),
        PickupModel::V1 => film.smudge_mobility,
    };

    for (surf, cells) in surfaces.iter_mut().zip(&surface_cells) {
        let area = (surf.grid.resolution as f64) * (surf.grid.resolution as f64);
        for &(i, weight) in cells {
            let a = i * 4;
            let scale = weight / weight_area;
            surf.legacy[i] = (f64::from(surf.legacy[i]) + released[0] * scale) as f32;
            for c in 0..3 {
                surf.material[a + c] =
                    (f64::from(surf.material[a + c]) + released[c + 1] * scale) as f32;
            }
            surf.material[a + 3] = (f64::from(surf.material[a + 3]) + released[3] * scale) as f32;

            let p = f64::from(surf.material[a]);
            let b = f64::from(surf.material[a + 1]);
            let v = f64::from(surf.material[a + 2]);
            let wet = wet_fraction(v, p + b + v, film.vehicle);
            let frac_legacy = pickup_fraction * weight;
            let frac_film = pickup_fraction
                * weight
                * mobility_base
                * if powder {
                    1.0
                } else {
                    profile.dry_mobility + (1.0 - profile.dry_mobility) * wet
                };
            requested[0] += (f64::from(surf.legacy[i]) * frac_legacy) / area;
            for c in 0..3 {
                requested[c + 1] += (f64::from(surf.material[a + c]) * frac_film) / area;
            }
        }
    }

    let ratio = ((brush_capacity(product) - tool_amount(&remaining)).max(0.0)
        / tool_amount(&requested).max(1e-20))
    .min(1.0);

    for (surf, cells) in surfaces.iter_mut().zip(&surface_cells) {
        for &(i, weight) in cells {
            let a = i * 4;
            let p = f64::from(surf.material[a]);
            let b = f64::from(surf.material[a + 1]);
            let v = f64::from(surf.material[a + 2]);
            let wet = wet_fraction(v, p + b + v, film.vehicle);
            let frac_legacy = pickup_fraction * weight;
            let frac_film = pickup_fraction
                * weight
                * mobility_base
                * if powder {
                    1.0
                } else {
                    profile.dry_mobility + (1.0 - profile.dry_mobility) * wet
                };
            let moved_vehicle = v * frac_film * ratio;
            surf.legacy[i] = (f64::from(surf.legacy[i]) * (1.0 - frac_legacy * ratio)) as f32;
            for c in 0..3 {
                surf.material[a + c] =
                    (f64::from(surf.material[a + c]) * (1.0 - frac_film * ratio)) as f32;
            }
            surf.material[a + 3] = (f64::from(surf.material[a + 3]) - moved_vehicle) as f32;
        }
    }

    for c in 0..4 {
        tool[c] = (remaining[c] + requested[c] * ratio) as f32;
    }
}
