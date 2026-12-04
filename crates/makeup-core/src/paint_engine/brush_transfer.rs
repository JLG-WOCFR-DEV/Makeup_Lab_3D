//! Réserve finie de pinceau (`finite-brush-v1`, `finite-brush-v2`) et profil de mascara (`mascara-profile-v1`).
use crate::domain::{Product, Stroke, require};
use crate::paint_engine::{
    LayerGrid, Stamp,
    contact::{BrushContactSpec, ResolvedContact},
    grain_noise,
};
use serde_json::Value;

/// Budget normalisé en aire UV par famille de produit (non calibré en grammes).
#[inline]
pub fn brush_capacity(product: &Product) -> f64 {
    match product.family.as_str() {
        "powder" => 0.004,
        "cream" => 0.0025,
        _ => 0.003,
    }
}

/// Profil racine -> pointe du mascara (`mascara-profile-v1`).
#[inline]
pub fn mascara_profile_weight(distance_uv: f64) -> f64 {
    const HOLD: f64 = 0.001;
    const REACH: f64 = 0.006;
    const TIP: f64 = 0.35;
    let t = ((distance_uv - HOLD) / (REACH - HOLD)).clamp(0.0, 1.0);
    1.0 - (1.0 - TIP) * t * t * (3.0 - 2.0 * t)
}

#[derive(Clone, Debug, PartialEq)]
pub struct BrushTransferReport {
    pub stroke_id: String,
    pub initial_reserve: f64,
    pub remaining: f64,
    pub capacity: f64,
    pub transferred: f64,
    pub stamps: usize,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PlannedStamp {
    pub stamp: Stamp,
    pub scale: f64,
}

pub struct SurfaceGridRef<'a> {
    pub region: u8,
    pub grid: &'a LayerGrid,
    pub subzones: Option<&'a [u32]>,
}

/// Planifie le budget scalaire d'un pinceau uniquement depuis le masque immuable, sans lire les champs peints.
pub struct FiniteBrushPlan {
    stroke_id: String,
    initial_reserve: f64,
    radius_uv: f64,
    seed: u32,
    transfer_is_v1: bool,
    transfer_is_v2: bool,
    transfer_flow: f64,
    has_mascara_profile: bool,
    continuation: bool,
    contact: Option<BrushContactSpec>,
    powder: bool,
    gloss: bool,
    grain: f64,
    adhesion: f64,
    remaining_mass: f64,
    next_stamp: usize,
    transferred: f64,
    pub capacity: f64,
}

impl FiniteBrushPlan {
    pub fn new(stroke: &Stroke, product: &Product) -> Result<Self, String> {
        let transfer = stroke
            .attributes
            .get("transfer")
            .filter(|v| !v.is_null())
            .ok_or("Transfert fini de dépôt attendu")?;
        require(stroke.mode == "deposit", "Transfert fini de dépôt attendu")?;
        let model = transfer["model"].as_str().unwrap_or("finite-brush-v1");
        let flow = transfer["flow"].as_f64().unwrap_or(1.0);
        let has_mascara_profile = !transfer["profile"].is_null();
        let continuation = stroke
            .attributes
            .get("surface")
            .and_then(|s| s.get("continuation"))
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let capacity = brush_capacity(product);
        Ok(Self {
            stroke_id: stroke.id.clone(),
            initial_reserve: stroke.load,
            radius_uv: stroke.radius_uv,
            seed: stroke.seed,
            transfer_is_v1: model == "finite-brush-v1",
            transfer_is_v2: model == "finite-brush-v2",
            transfer_flow: flow,
            has_mascara_profile,
            continuation,
            contact: BrushContactSpec::from_stroke(stroke),
            powder: product.family == "powder",
            gloss: product.family == "gloss",
            grain: product.parameters.grain,
            adhesion: product.parameters.adhesion,
            remaining_mass: stroke.load * capacity,
            next_stamp: 0,
            transferred: 0.0,
            capacity,
        })
    }

    pub fn append(
        &mut self,
        surfaces: &[SurfaceGridRef<'_>],
        stamps: &[Stamp],
        from: usize,
        end: usize,
    ) -> Result<Vec<PlannedStamp>, String> {
        require(
            from == self.next_stamp,
            "Le budget du pinceau doit suivre les empreintes dans l’ordre",
        )?;
        let mut planned = Vec::with_capacity(end.saturating_sub(from));
        let progressive = if self.transfer_is_v2
            && !self.gloss
            && !self
                .contact
                .as_ref()
                .is_some_and(|c| c.brush.is_precision())
        {
            0.35
        } else {
            1.0
        };
        let first_uv = stamps.first().map(|s| s.uv);
        for (i, &stamp) in stamps.iter().enumerate().take(end).skip(from) {
            if self.remaining_mass == 0.0 || (i == 0 && self.continuation) {
                planned.push(PlannedStamp { stamp, scale: 0.0 });
                continue;
            }
            let dt = if i == 0 {
                1.0 / 60.0
            } else {
                ((stamp.t_ms - stamps[i - 1].t_ms) / 1000.0).clamp(1.0 / 240.0, 0.05)
            };
            let mut kernel_mass = 0.0;
            for surf in surfaces {
                let g = surf.grid;
                let resolution = g.resolution as f64;
                let radius = self.radius_uv * resolution;
                let cx = stamp.uv.u * resolution;
                let cy = (1.0 - stamp.uv.v) * resolution;
                let contact = self.contact.as_ref().map(|spec| {
                    ResolvedContact::new(spec, &stamp, self.radius_uv, g, surf.subzones)
                });
                let y0 = (cy - radius).floor().max(g.y0 as f64) as usize;
                let y1 = (cy + radius).ceil().min((g.y0 + g.height - 1) as f64);
                let x0 = (cx - radius).floor().max(g.x0 as f64) as usize;
                let x1 = (cx + radius).ceil().min((g.x0 + g.width - 1) as f64);
                if y1 < y0 as f64 || x1 < x0 as f64 {
                    continue;
                }
                let y1 = y1 as usize;
                let x1 = x1 as usize;
                let mut grid_mass = 0.0;
                for y in y0..=y1 {
                    let row = (y - g.y0) * g.width;
                    let dy_px = y as f64 + 0.5 - cy;
                    for x in x0..=x1 {
                        if g.mask[row + (x - g.x0)] != surf.region {
                            continue;
                        }
                        let dx_px = x as f64 + 0.5 - cx;
                        let d = dx_px.hypot(dy_px) / radius;
                        if d >= 1.0 {
                            continue;
                        }
                        let grain_factor = if self.powder {
                            1.0 - self.grain
                                + 2.0 * self.grain * grain_noise(x as u32, y as u32, self.seed)
                        } else {
                            1.0
                        };
                        let w = match &contact {
                            Some(k) => k.eval(x, y),
                            None => (1.0 - d * d).powf(if self.powder { 2.8 } else { 0.7 }),
                        };
                        grid_mass += w * grain_factor;
                    }
                }
                kernel_mass += grid_mass / (resolution * resolution);
            }
            let profile = if self.has_mascara_profile {
                let start = first_uv.unwrap_or(stamp.uv);
                mascara_profile_weight((stamp.uv.u - start.u).hypot(stamp.uv.v - start.v))
            } else {
                1.0
            };
            let mut scale = profile
                * progressive
                * self.transfer_flow
                * dt
                * 60.0
                * self.adhesion
                * (self.remaining_mass / self.capacity);
            let unit_mass = kernel_mass * 0.18 * stamp.pressure;
            let requested = unit_mass * scale;
            if unit_mass > 0.0 && self.remaining_mass > 0.0 {
                let used = if self.transfer_is_v1 && self.remaining_mass <= self.capacity * 0.01 {
                    self.remaining_mass
                } else {
                    self.remaining_mass.min(requested)
                };
                scale = used / unit_mass;
                self.remaining_mass -= used;
                self.transferred += used;
            } else {
                scale = 0.0;
            }
            planned.push(PlannedStamp { stamp, scale });
        }
        self.next_stamp = end;
        Ok(planned)
    }

    pub fn report(&self) -> BrushTransferReport {
        BrushTransferReport {
            stroke_id: self.stroke_id.clone(),
            initial_reserve: self.initial_reserve,
            remaining: self.remaining_mass / self.capacity,
            capacity: self.capacity,
            transferred: self.transferred,
            stamps: self.next_stamp,
        }
    }
}
