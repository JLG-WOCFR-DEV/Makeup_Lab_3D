//! Empreintes de pinceau (`brush-contact-v1` à `v4`), pochoirs (`brush-stencil-v1`) et sous-zones faciales (`face-subzones-v1`).
use crate::domain::{Footprint, Stroke};
use crate::paint_engine::{LayerGrid, Stamp, region_code, stamps::footprint_inverse};
use serde_json::Value;
use std::f64::consts::SQRT_2;

include!(concat!(env!("OUT_DIR"), "/subzones.rs"));

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ContactBrush {
    Powder,
    Kabuki,
    Angled,
    Fan,
    Concealer,
    Shader,
    Blending,
    Liner,
    Lip,
    Sponge,
    BrowPencil,
    Spoolie,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ContactProfile {
    pub shape: u8,
    pub aspect: f64,
    pub hardness: f64,
    pub spacing: f64,
}

impl ContactBrush {
    pub fn parse(name: &str) -> Option<Self> {
        Some(match name {
            "powder" => Self::Powder,
            "kabuki" => Self::Kabuki,
            "angled" => Self::Angled,
            "fan" => Self::Fan,
            "concealer" => Self::Concealer,
            "shader" => Self::Shader,
            "blending" => Self::Blending,
            "liner" => Self::Liner,
            "lip" => Self::Lip,
            "sponge" => Self::Sponge,
            "brow-pencil" => Self::BrowPencil,
            "spoolie" => Self::Spoolie,
            _ => return None,
        })
    }

    pub const fn base_profile(self) -> ContactProfile {
        match self {
            Self::Powder => ContactProfile {
                shape: 0,
                aspect: 0.29 / 0.32,
                hardness: 2.8,
                spacing: 0.16,
            },
            Self::Kabuki => ContactProfile {
                shape: 0,
                aspect: 0.29 / 0.3,
                hardness: 0.6,
                spacing: 0.16,
            },
            Self::Angled => ContactProfile {
                shape: 1,
                aspect: 0.17 / 0.28,
                hardness: 1.0,
                spacing: 0.12,
            },
            Self::Fan => ContactProfile {
                shape: 2,
                aspect: 0.045 / (0.18 * 3.25),
                hardness: 1.5,
                spacing: 0.035,
            },
            Self::Concealer => ContactProfile {
                shape: 0,
                aspect: 0.055 / 0.14,
                hardness: 0.9,
                spacing: 0.08,
            },
            Self::Shader => ContactProfile {
                shape: 0,
                aspect: 0.055 / 0.15,
                hardness: 0.6,
                spacing: 0.07,
            },
            Self::Blending => ContactProfile {
                shape: 0,
                aspect: 0.12 / 0.125,
                hardness: 3.6,
                spacing: 0.12,
            },
            Self::Liner => ContactProfile {
                shape: 3,
                aspect: 0.26,
                hardness: 0.5,
                spacing: 0.045,
            },
            Self::Lip => ContactProfile {
                shape: 3,
                aspect: 0.5,
                hardness: 0.65,
                spacing: 0.07,
            },
            Self::Sponge => ContactProfile {
                shape: 4,
                aspect: 0.64,
                hardness: 0.7,
                spacing: 1.2,
            },
            Self::BrowPencil => ContactProfile {
                shape: 3,
                aspect: 0.4,
                hardness: 0.65,
                spacing: 0.04,
            },
            Self::Spoolie => ContactProfile {
                shape: 0,
                aspect: 0.35,
                hardness: 1.4,
                spacing: 0.08,
            },
        }
    }

    pub const fn spacing(self) -> f64 {
        self.base_profile().spacing
    }

    pub const fn is_precision(self) -> bool {
        matches!(
            self,
            Self::Liner | Self::Lip | Self::BrowPencil | Self::Spoolie
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BrushContactModel {
    V1,
    V2,
    V3,
    V4,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StencilShape {
    Star,
    Heart,
    Crescent,
    Constellation,
    Wing,
    Drop,
}

impl StencilShape {
    pub fn parse(name: &str) -> Option<Self> {
        Some(match name {
            "star" => Self::Star,
            "heart" => Self::Heart,
            "crescent" => Self::Crescent,
            "constellation" => Self::Constellation,
            "wing" => Self::Wing,
            "drop" => Self::Drop,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BrushStencilSpec {
    pub shape: StencilShape,
    pub flip: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BrushContactSpec {
    pub model: BrushContactModel,
    pub brush: ContactBrush,
    pub target: String,
    pub stencil: Option<BrushStencilSpec>,
}

impl BrushContactSpec {
    pub fn from_stroke(stroke: &Stroke) -> Option<Self> {
        let value = stroke.attributes.get("contact")?;
        Self::from_value(value)
    }

    pub fn from_value(value: &Value) -> Option<Self> {
        if value.is_null() {
            return None;
        }
        let model = match value["model"].as_str()? {
            "brush-contact-v1" => BrushContactModel::V1,
            "brush-contact-v2" => BrushContactModel::V2,
            "brush-contact-v3" => BrushContactModel::V3,
            "brush-contact-v4" => BrushContactModel::V4,
            _ => return None,
        };
        let brush = ContactBrush::parse(value["brush"].as_str()?)?;
        let target = value["target"].as_str().unwrap_or("all").to_owned();
        let stencil = value.get("stencil").and_then(|s| {
            if s.is_null() {
                return None;
            }
            Some(BrushStencilSpec {
                shape: StencilShape::parse(s["shape"].as_str()?)?,
                flip: s["flip"].as_bool()?,
            })
        });
        Some(Self {
            model,
            brush,
            target,
            stencil,
        })
    }

    #[inline]
    pub fn active_stencil(&self) -> Option<BrushStencilSpec> {
        if matches!(self.model, BrushContactModel::V3 | BrushContactModel::V4) {
            self.stencil
        } else {
            None
        }
    }
}

#[inline]
pub fn contact_profile(brush: ContactBrush, model: BrushContactModel) -> ContactProfile {
    let mut p = brush.base_profile();
    if model != BrushContactModel::V1 && !brush.is_precision() {
        p.hardness = p.hardness.max(2.2);
    }
    p
}

#[inline]
pub fn profile_weight(p: ContactProfile, dx: f64, dy: f64, c: f64, s: f64) -> f64 {
    if dx * dx + dy * dy >= 1.0 {
        return 0.0;
    }
    let x = c * dx + s * dy;
    let y = -s * dx + c * dy;
    let q = match p.shape {
        1 => {
            let a = x / 0.9;
            let b = y / p.aspect - 0.35 * x;
            a * a + b * b
        }
        2 => {
            let a = x / 0.95;
            let b = (y - 0.18 * (1.0 - x * x)) / p.aspect;
            a * a + b * b
        }
        3 => {
            let v = x.abs() + (y / p.aspect).abs();
            v * v
        }
        4 => {
            let a = y / 0.95;
            let b = x / (p.aspect * (1.0 - 0.42 * y));
            a * a + b * b
        }
        _ => {
            let b = y / p.aspect;
            x * x + b * b
        }
    };
    (1.0 - q).max(0.0).powf(p.hardness)
}

#[inline]
pub fn contact_weight(
    brush: ContactBrush,
    dx: f64,
    dy: f64,
    angle: f64,
    model: BrushContactModel,
) -> f64 {
    if dx * dx + dy * dy >= 1.0 {
        return 0.0;
    }
    profile_weight(
        contact_profile(brush, model),
        dx,
        dy,
        angle.cos(),
        angle.sin(),
    )
}

// --- brush-stencil-v1 (distances signées exactes, Inigo Quilez) ---
const STENCIL_SOFT: f64 = 0.06;
const STENCIL_BASE: f64 = 0.55;
const HEART_SCALE: f64 = 1.38;
const STAR_RADIUS: f64 = 0.92;
const STAR_INNER: f64 = 0.42;
const CRESCENT_OUTER: f64 = 0.85;
const CRESCENT_CUT: f64 = 0.72;
const CRESCENT_OX: f64 = 0.38;
const CRESCENT_OY: f64 = 0.22;
const DROP_R1: f64 = 0.5;
const DROP_R2: f64 = 0.05;
const DROP_H: f64 = 1.3;
const DROP_Y: f64 = 0.42;

const CONSTELLATION_DOTS: [[f64; 3]; 8] = [
    [-0.55, 0.35, 0.13],
    [-0.12, 0.62, 0.09],
    [0.3, 0.42, 0.12],
    [0.62, 0.05, 0.1],
    [0.18, -0.12, 0.08],
    [-0.32, -0.3, 0.11],
    [0.32, -0.58, 0.09],
    [-0.7, -0.18, 0.07],
];

const WING_TRIANGLE: [[f64; 2]; 3] = [[-0.9, -0.25], [0.05, -0.4], [0.84, 0.42]];

#[inline]
fn sign_js(v: f64) -> f64 {
    if v > 0.0 {
        1.0
    } else if v < 0.0 {
        -1.0
    } else {
        0.0
    }
}

pub fn star_distance(x: f64, y: f64) -> f64 {
    let k1x = 0.809_016_994_375;
    let k1y = -0.587_785_252_292;
    let k2x = -k1x;
    let k2y = k1y;
    let mut px = x.abs();
    let mut py = y;
    let d1 = 2.0 * (k1x * px + k1y * py).max(0.0);
    px -= d1 * k1x;
    py -= d1 * k1y;
    let d2 = 2.0 * (k2x * px + k2y * py).max(0.0);
    px -= d2 * k2x;
    py -= d2 * k2y;
    px = px.abs();
    py -= STAR_RADIUS;
    let bax = STAR_INNER * -k1y;
    let bay = STAR_INNER * k1x - 1.0;
    let h = ((px * bax + py * bay) / (bax * bax + bay * bay)).clamp(0.0, STAR_RADIUS);
    (px - bax * h).hypot(py - bay * h) * sign_js(py * bax - px * bay)
}

pub fn heart_distance(x: f64, y: f64) -> f64 {
    let px = x.abs() / HEART_SCALE;
    let py = y / HEART_SCALE + 0.552;
    if py + px > 1.0 {
        return ((px - 0.25).hypot(py - 0.75) - SQRT_2 / 4.0) * HEART_SCALE;
    }
    let m = 0.5 * (px + py).max(0.0);
    let d1 = px * px + (py - 1.0) * (py - 1.0);
    let d2 = (px - m) * (px - m) + (py - m) * (py - m);
    d1.min(d2).sqrt() * sign_js(px - py) * HEART_SCALE
}

pub fn crescent_distance(x: f64, y: f64) -> f64 {
    (x.hypot(y) - CRESCENT_OUTER).max(CRESCENT_CUT - (x - CRESCENT_OX).hypot(y - CRESCENT_OY))
}

pub fn constellation_distance(x: f64, y: f64) -> f64 {
    let mut d = f64::INFINITY;
    for &[cx, cy, r] in &CONSTELLATION_DOTS {
        d = d.min((x - cx).hypot(y - cy) - r);
    }
    d
}

pub fn wing_distance(x: f64, y: f64) -> f64 {
    let [ax, ay] = WING_TRIANGLE[0];
    let [bx, by] = WING_TRIANGLE[1];
    let [cx, cy] = WING_TRIANGLE[2];
    let edges = [
        [ax, ay, bx - ax, by - ay],
        [bx, by, cx - bx, cy - by],
        [cx, cy, ax - cx, ay - cy],
    ];
    let s = sign_js((bx - ax) * (ay - cy) - (by - ay) * (ax - cx));
    let mut distance = f64::INFINITY;
    let mut side = f64::INFINITY;
    for [ox, oy, ex, ey] in edges {
        let vx = x - ox;
        let vy = y - oy;
        let t = ((vx * ex + vy * ey) / (ex * ex + ey * ey)).clamp(0.0, 1.0);
        let qx = vx - ex * t;
        let qy = vy - ey * t;
        distance = distance.min(qx * qx + qy * qy);
        side = side.min(s * (vx * ey - vy * ex));
    }
    -distance.sqrt() * sign_js(side)
}

pub fn drop_distance(x: f64, y: f64) -> f64 {
    let px = x.abs();
    let py = y + DROP_Y;
    let b = (DROP_R1 - DROP_R2) / DROP_H;
    let a = (1.0 - b * b).sqrt();
    let k = -b * px + a * py;
    if k < 0.0 {
        return px.hypot(py) - DROP_R1;
    }
    if k > a * DROP_H {
        return px.hypot(py - DROP_H) - DROP_R2;
    }
    a * px + b * py - DROP_R1
}

#[inline]
pub fn stencil_distance(shape: StencilShape, x: f64, y: f64) -> f64 {
    match shape {
        StencilShape::Star => star_distance(x, y),
        StencilShape::Heart => heart_distance(x, y),
        StencilShape::Crescent => crescent_distance(x, y),
        StencilShape::Constellation => constellation_distance(x, y),
        StencilShape::Wing => wing_distance(x, y),
        StencilShape::Drop => drop_distance(x, y),
    }
}

#[inline]
pub fn stencil_mask(stencil: BrushStencilSpec, dx: f64, dy: f64) -> f64 {
    let d = stencil_distance(stencil.shape, if stencil.flip { -dx } else { dx }, dy);
    (0.5 - d / STENCIL_SOFT).clamp(0.0, 1.0)
}

#[inline]
pub fn stencil_weight(stencil: BrushStencilSpec, dx: f64, dy: f64, profile: f64) -> f64 {
    let mask = stencil_mask(stencil, dx, dy);
    if mask != 0.0 {
        mask * (STENCIL_BASE + (1.0 - STENCIL_BASE) * profile)
    } else {
        0.0
    }
}

// --- face-subzones-v1 + îlots v0.10 ---
const SURFACE_ISLANDS: [(&str, [[f64; 2]; 4]); 3] = [
    (
        "neck",
        [[0.02, 0.02], [0.16, 0.02], [0.16, 0.14], [0.02, 0.14]],
    ),
    (
        "rightEyelashes",
        [[0.8, 0.01], [0.98, 0.01], [0.98, 0.06], [0.8, 0.06]],
    ),
    (
        "leftEyelashes",
        [[0.8, 0.08], [0.98, 0.08], [0.98, 0.13], [0.8, 0.13]],
    ),
];

fn subzone_region_mask(id: &str) -> u16 {
    let mut bits = 0u16;
    let mut add = |region: &str| {
        let code = region_code(region);
        if code > 0 {
            bits |= 1u16 << code;
        }
    };
    match id {
        "rightLid" | "rightCrease" => add("rightEyelid"),
        "leftLid" | "leftCrease" => add("leftEyelid"),
        "rightCheekbone" | "rightHollow" => {
            add("rightCheek");
            add("faceSkin");
        }
        "leftCheekbone" | "leftHollow" => {
            add("leftCheek");
            add("faceSkin");
        }
        "rightInnerEye" => {
            add("rightEyelid");
            add("faceSkin");
        }
        "leftInnerEye" => {
            add("leftEyelid");
            add("faceSkin");
        }
        "neck" => add("neck"),
        "rightEyelashes" => add("rightEyelashes"),
        "leftEyelashes" => add("leftEyelashes"),
        _ => add("faceSkin"),
    }
    bits
}

fn subzone_bit_by_id(id: &str) -> u32 {
    if let Some(index) = FACE_SUBZONES.iter().position(|(name, _)| *name == id) {
        return 1u32 << index;
    }
    if let Some(index) = SURFACE_ISLANDS.iter().position(|(name, _)| *name == id) {
        return 1u32 << (23 + index);
    }
    0
}

pub fn face_target_bits(target: &str) -> u32 {
    match target {
        "all" => 0,
        "tZone" => [
            "forehead",
            "noseBridge",
            "noseTip",
            "rightNoseWing",
            "leftNoseWing",
            "chin",
        ]
        .into_iter()
        .fold(0u32, |mask, id| mask | subzone_bit_by_id(id)),
        "highlights" => [
            "rightCheekbone",
            "leftCheekbone",
            "noseBridge",
            "noseTip",
            "cupid",
        ]
        .into_iter()
        .fold(0u32, |mask, id| mask | subzone_bit_by_id(id)),
        other => subzone_bit_by_id(other),
    }
}

fn rasterize_polygon(
    poly: &[[f64; 2]],
    bit: u32,
    region_bits: u16,
    g: &LayerGrid,
    result: &mut [u32],
    crossings: &mut Vec<f64>,
) {
    let res = g.resolution as f64;
    let n = poly.len();
    for y in g.y0..(g.y0 + g.height) {
        let v = 1.0 - (y as f64 + 0.5) / res;
        crossings.clear();
        let mut j = n - 1;
        for i in 0..n {
            let [u, b] = poly[i];
            let [a, d] = poly[j];
            if (b > v) != (d > v) {
                crossings.push(((a - u) * (v - b)) / (d - b) + u);
            }
            j = i;
        }
        crossings.sort_by(f64::total_cmp);
        let row_offset = (y - g.y0) * g.width;
        let mut k = 0;
        while k + 1 < crossings.len() {
            let left = (crossings[k] * res - 0.5).ceil().max(g.x0 as f64) as usize;
            let right = (crossings[k + 1] * res - 0.5)
                .ceil()
                .max(0.0)
                .min((g.x0 + g.width) as f64) as usize;
            for x in left..right {
                let index = row_offset + (x - g.x0);
                let code = g.mask[index];
                if code > 0 && (region_bits & (1u16 << code)) != 0 {
                    result[index] |= bit;
                }
            }
            k += 2;
        }
    }
}

/// Rasterisation scanline des sous-zones faciales sur une grille de calque, identique à `subzoneCells`.
pub fn subzone_cells(g: &LayerGrid) -> Vec<u32> {
    let mut result = vec![0u32; g.width * g.height];
    let mut crossings = Vec::with_capacity(32);
    for (index, &(id, poly)) in FACE_SUBZONES.iter().enumerate() {
        rasterize_polygon(
            poly,
            1u32 << index,
            subzone_region_mask(id),
            g,
            &mut result,
            &mut crossings,
        );
    }
    for (index, &(id, ref poly)) in SURFACE_ISLANDS.iter().enumerate() {
        rasterize_polygon(
            poly,
            1u32 << (23 + index),
            subzone_region_mask(id),
            g,
            &mut result,
            &mut crossings,
        );
    }
    result
}

/// Noyau d'empreinte résolu une fois par empreinte (zéro allocation).
#[derive(Clone, Copy)]
pub(crate) struct ResolvedContact<'a> {
    target_bits: u32,
    cells: Option<&'a [u32]>,
    x0: usize,
    y0: usize,
    width: usize,
    cx: f64,
    cy: f64,
    radius: f64,
    profile: ContactProfile,
    stencil: Option<BrushStencilSpec>,
    cos_a: f64,
    sin_a: f64,
    skin: Option<Footprint>,
}

impl<'a> ResolvedContact<'a> {
    #[inline]
    pub(crate) fn new(
        spec: &BrushContactSpec,
        stamp: &Stamp,
        radius_uv: f64,
        g: &LayerGrid,
        cells: Option<&'a [u32]>,
    ) -> Self {
        let res = g.resolution as f64;
        Self {
            target_bits: face_target_bits(&spec.target),
            cells,
            x0: g.x0,
            y0: g.y0,
            width: g.width,
            cx: stamp.uv.u * res,
            cy: (1.0 - stamp.uv.v) * res,
            radius: radius_uv * res,
            profile: contact_profile(spec.brush, spec.model),
            stencil: spec.active_stencil(),
            cos_a: stamp.angle_rad.cos(),
            sin_a: stamp.angle_rad.sin(),
            skin: stamp.footprint.map(footprint_inverse),
        }
    }

    #[inline]
    pub(crate) fn eval(&self, x: usize, y: usize) -> f64 {
        if self.target_bits != 0
            && let Some(cells) = self.cells
            && (cells[(y - self.y0) * self.width + (x - self.x0)] & self.target_bits) == 0
        {
            return 0.0;
        }
        let mut dx = (x as f64 + 0.5 - self.cx) / self.radius;
        let mut dy = -(y as f64 + 0.5 - self.cy) / self.radius;
        if let Some(m) = self.skin {
            (dx, dy) = (m[0] * dx + m[1] * dy, m[1] * dx + m[2] * dy);
            if dx * dx + dy * dy >= 1.0 {
                return 0.0;
            }
        }
        let weight = profile_weight(self.profile, dx, dy, self.cos_a, self.sin_a);
        match self.stencil {
            Some(st) => stencil_weight(st, dx, dy, weight),
            None => weight,
        }
    }
}

/// Aire complète d'une empreinte dans le plan UV fixe 1024² (identique à `contactArea`).
pub fn contact_area(
    stamp: &Stamp,
    radius_uv: f64,
    contact: Option<&BrushContactSpec>,
    powder: bool,
) -> f64 {
    let resolution = 1024.0;
    let radius = radius_uv * resolution;
    let cx = stamp.uv.u * resolution;
    let cy = (1.0 - stamp.uv.v) * resolution;
    let profile = contact.map(|c| contact_profile(c.brush, c.model));
    let stencil = contact.and_then(BrushContactSpec::active_stencil);
    let c = stamp.angle_rad.cos();
    let s = stamp.angle_rad.sin();
    let y0 = (cy - radius).floor() as isize;
    let y1 = (cy + radius).ceil() as isize;
    let x0 = (cx - radius).floor() as isize;
    let x1 = (cx + radius).ceil() as isize;
    let mut sum = 0.0;
    for y in y0..=y1 {
        let dy = -(y as f64 + 0.5 - cy) / radius;
        for x in x0..=x1 {
            let dx = (x as f64 + 0.5 - cx) / radius;
            let d2 = dx * dx + dy * dy;
            if d2 >= 1.0 {
                continue;
            }
            let weight = match profile {
                Some(p) => profile_weight(p, dx, dy, c, s),
                None => (1.0 - d2).powf(if powder { 2.8 } else { 0.7 }),
            };
            sum += match stencil {
                Some(st) => stencil_weight(st, dx, dy, weight),
                None => weight,
            };
        }
    }
    sum / (resolution * resolution)
}
