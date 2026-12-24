//! Finis optiques `makeup-fx-v1` (Lot 30), `makeup-sparkle-v1` et cosmétiques sourcils/duvet (`brow-cosmetics-v1`).
use crate::domain::Product;
use std::f64::consts::PI;

pub const MAKEUP_FX_POWER_SCALE: f64 = 8.0;
pub const MAKEUP_FX_SIZE_SCALE: f64 = 2.55;
const DUOCHROME_CHROMA: f64 = 1.15;
const GLITTER_FACE_MM: f64 = 210.0;
const GLITTER_TILT: f64 = 0.7;
const GLITTER_ALPHA: f64 = 0.025;
const GLITTER_RADIUS: f64 = 0.42;
const GLITTER_GAIN: f64 = 0.03;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SparkleProfile {
    pub glitter: f64,
    pub pearl: f64,
}

pub fn sparkle_profile(product: &Product) -> SparkleProfile {
    match product.source_product_id() {
        "fard-cuivre" => SparkleProfile {
            glitter: 0.9,
            pearl: 0.35,
        },
        "fard-or-rose" => SparkleProfile {
            glitter: 0.25,
            pearl: 0.7,
        },
        "fard-bronze" => SparkleProfile {
            glitter: 0.1,
            pearl: 0.5,
        },
        "fard-ivoire" => SparkleProfile {
            glitter: 0.0,
            pearl: 0.55,
        },
        "highlighter-champagne" => SparkleProfile {
            glitter: 0.05,
            pearl: 0.85,
        },
        "highlighter-dore" => SparkleProfile {
            glitter: 0.12,
            pearl: 0.85,
        },
        _ => SparkleProfile::default(),
    }
}

#[inline]
pub fn is_fuzz_coating(product: &Product) -> bool {
    product.surface() == "fuzz"
}

#[inline]
pub fn is_brow_gel(product: &Product) -> bool {
    product.brow_model() == "brow-cosmetics-v1" && product.brow() == "gel"
}

#[inline]
pub fn is_brow_gel_layer(product: &Product, region: &str) -> bool {
    is_brow_gel(product)
        && (product.application().is_null() || region == "rightEyebrow" || region == "leftEyebrow")
}

#[inline]
pub fn brow_gel_coverage(legacy: f64, binder: f64, opacity: f64) -> f64 {
    (1.0 - (-(legacy + binder) * 6.0).exp()) * opacity
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FxProfile {
    pub shift: [f64; 3],
    pub strength: f64,
    pub power: f64,
    pub glitter: f64,
    pub size_mm: f64,
    pub fluorescence: [f64; 3],
    pub tint: [f64; 3],
}

impl Default for FxProfile {
    fn default() -> Self {
        Self {
            shift: [0.0; 3],
            strength: 0.0,
            power: 1.0,
            glitter: 0.0,
            size_mm: 0.5,
            fluorescence: [0.0; 3],
            tint: [1.0; 3],
        }
    }
}

#[inline]
pub fn has_fx(profile: &FxProfile) -> bool {
    profile.strength > 0.0 || profile.glitter > 0.0 || profile.fluorescence.iter().any(|&v| v > 0.0)
}

#[inline]
fn srgb_to_linear(v: f64) -> f64 {
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn chroma(tint: [f64; 3]) -> [f64; 3] {
    let peak = tint[0].max(tint[1]).max(tint[2]).max(1e-3);
    [tint[0] / peak, tint[1] / peak, tint[2] / peak]
}

/// Rotation de teinte dans OKLab (Björn Ottosson), identique à `duochromeShiftColor`.
pub fn duochrome_shift_color(tint: [f64; 3], hue_degrees: f64) -> [f64; 3] {
    let [r, g, b] = [tint[0].max(0.0), tint[1].max(0.0), tint[2].max(0.0)];
    let l = (0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b).cbrt();
    let m = (0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b).cbrt();
    let s = (0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b).cbrt();
    let ok_l = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
    let ok_a = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
    let ok_b = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
    let angle = (hue_degrees * PI) / 180.0;
    let c = angle.cos() * DUOCHROME_CHROMA;
    let sn = angle.sin() * DUOCHROME_CHROMA;
    let a2 = ok_a * c - ok_b * sn;
    let b2 = ok_a * sn + ok_b * c;
    let l_lin = ok_l + 0.396_337_777_4 * a2 + 0.215_803_757_3 * b2;
    let m_lin = ok_l - 0.105_561_345_8 * a2 - 0.063_854_172_8 * b2;
    let s_lin = ok_l - 0.089_484_177_5 * a2 - 1.291_485_548 * b2;
    let l2 = l_lin * l_lin * l_lin;
    let m2 = m_lin * m_lin * m_lin;
    let s2 = s_lin * s_lin * s_lin;
    [
        (4.076_741_662_1 * l2 - 3.307_711_591_3 * m2 + 0.230_969_929_2 * s2).clamp(0.0, 1.0),
        (-1.268_438_004_6 * l2 + 2.609_757_401_1 * m2 - 0.341_319_396_5 * s2).clamp(0.0, 1.0),
        (-0.004_196_086_3 * l2 - 0.703_418_614_7 * m2 + 1.707_614_701 * s2).clamp(0.0, 1.0),
    ]
}

pub fn fx_profile(product: &Product) -> FxProfile {
    let Some(fx) = product.attributes.get("fx").filter(|v| !v.is_null()) else {
        return FxProfile::default();
    };
    let duo = fx.get("duochrome").filter(|v| !v.is_null());
    let glit = fx.get("glitter").filter(|v| !v.is_null());
    let fluo = fx.get("fluorescence").filter(|v| !v.is_null());
    let shift = match duo {
        Some(d) => duochrome_shift_color(
            product.parameters.optical_tint_linear,
            d["shiftHue"].as_f64().unwrap_or(0.0),
        ),
        None => [0.0; 3],
    };
    let fluorescence = match fluo {
        Some(f) => {
            let s = f["strength"].as_f64().unwrap_or(0.0);
            let e = f["emission"].as_array();
            let mut out = [0.0; 3];
            if let Some(arr) = e {
                for (c, dst) in out.iter_mut().enumerate() {
                    *dst = srgb_to_linear(arr.get(c).and_then(|v| v.as_f64()).unwrap_or(0.0)) * s;
                }
            }
            out
        }
        None => [0.0; 3],
    };
    FxProfile {
        shift,
        strength: duo.and_then(|d| d["shiftStrength"].as_f64()).unwrap_or(0.0),
        power: duo.and_then(|d| d["fresnelPower"].as_f64()).unwrap_or(1.0),
        glitter: glit.and_then(|g| g["density"].as_f64()).unwrap_or(0.0),
        size_mm: glit.and_then(|g| g["sizeMm"].as_f64()).unwrap_or(0.5),
        fluorescence,
        tint: chroma(product.parameters.optical_tint_linear),
    }
}

#[inline]
pub fn fresnel_weight(n_dot_v: f64, power: f64) -> f64 {
    (1.0 - n_dot_v.max(0.0)).powf(power)
}

#[inline]
pub fn cell_hash(x: f64, y: f64, seed: f64) -> f64 {
    let value = (x * (127.1 + seed * 7.13) + y * (311.7 - seed * 3.71)).sin() * 43_758.545_3;
    value - value.floor()
}

pub fn glitter_response(
    u: f64,
    v: f64,
    density: f64,
    size_mm: f64,
    light: [f64; 3],
    view: [f64; 3],
) -> f64 {
    let cells = GLITTER_FACE_MM / size_mm;
    let px = u * cells;
    let py = v * cells;
    let ix = px.floor();
    let iy = py.floor();
    let mut best = f64::INFINITY;
    let mut bx = ix;
    let mut by = iy;
    for dy in -1..=1 {
        for dx in -1..=1 {
            let x = ix + f64::from(dx);
            let y = iy + f64::from(dy);
            let gx = x + cell_hash(x, y, 22.0);
            let gy = y + cell_hash(x, y, 23.0);
            let d = (px - gx) * (px - gx) + (py - gy) * (py - gy);
            if d < best {
                best = d;
                bx = x;
                by = y;
            }
        }
    }
    if cell_hash(bx, by, 21.0) >= density || best.sqrt() > GLITTER_RADIUS {
        return 0.0;
    }
    let azimuth = cell_hash(bx, by, 24.0) * PI * 2.0;
    let tilt = cell_hash(bx, by, 25.0).sqrt() * GLITTER_TILT;
    let normal = [
        tilt.sin() * azimuth.cos(),
        tilt.sin() * azimuth.sin(),
        tilt.cos(),
    ];
    let h = [light[0] + view[0], light[1] + view[1], light[2] + view[2]];
    let len = (h[0] * h[0] + h[1] * h[1] + h[2] * h[2]).sqrt();
    let len = if len == 0.0 { 1.0 } else { len };
    let nh = (normal[0] * h[0] + normal[1] * h[1] + normal[2] * h[2]) / len;
    let c = nh.max(0.0);
    let a2 = GLITTER_ALPHA * GLITTER_ALPHA;
    let denom = c * c * (a2 - 1.0) + 1.0;
    let ggx = a2 / (PI * denom * denom);
    ggx * GLITTER_GAIN * light[2].max(0.0)
}
