//! Composition optique `alpha` et `pigment-km-v1` (Kubelka-Munk deux flux en RGB linéaire).
use crate::domain::Product;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PigmentModel {
    Alpha,
    PigmentKmV1,
}

const KM_FIT_DEPTHS: [f64; 10] = [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0];
const KM_FIT_BACKGROUNDS: [f64; 5] = [0.15, 0.25, 0.35, 0.45, 0.55];
const KM_FIT_ITERATIONS: usize = 80;
/// Au-delà le film est opaque en Float32 ; borne `sinh`/`cosh`.
pub const KM_MAX_DEPTH: f64 = 40.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct KmLayer {
    pub reflectance: f64,
    pub transmittance: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct KmCoefficients {
    pub absorption: [f64; 3],
    pub scattering: [f64; 3],
}

/// Réflectance et transmittance d'une couche de Kubelka-Munk d'absorption `k` et diffusion `s`.
#[inline]
pub fn km_layer(k: f64, s: f64) -> KmLayer {
    let q = (k * k + 2.0 * k * s).sqrt().min(KM_MAX_DEPTH);
    let shq = if q < 1e-2 {
        let q2 = q * q;
        1.0 + q2 / 6.0 + (q2 * q2) / 120.0
    } else {
        q.sinh() / q
    };
    let d = (s + k) * shq + q.cosh();
    KmLayer {
        reflectance: (s * shq) / d,
        transmittance: 1.0 / d,
    }
}

/// Film sur un fond de réflectance `rg`, interréflexions comprises.
#[inline]
pub fn km_over(k: f64, s: f64, rg: f64) -> f64 {
    let layer = km_layer(k, s);
    layer.reflectance
        + (layer.transmittance * layer.transmittance * rg) / (1.0 - layer.reflectance * rg)
}

fn fit_scattering(masstone: f64) -> (f64, f64) {
    let ratio = (1.0 - masstone) * (1.0 - masstone) / (2.0 * masstone);
    let error = |log_scale: f64| -> f64 {
        let scale = log_scale.exp();
        let mut sum = 0.0;
        for &rg in &KM_FIT_BACKGROUNDS {
            for &depth in &KM_FIT_DEPTHS {
                let alpha = 1.0 - (-depth).exp();
                let target = rg * (1.0 - alpha) + masstone * alpha;
                let diff = km_over(depth * scale * ratio, depth * scale, rg) - target;
                sum += diff * diff;
            }
        }
        sum
    };
    let golden = (5.0_f64.sqrt() - 1.0) / 2.0;
    let mut a = -7.0_f64;
    let mut b = 3.0_f64;
    let mut c = b - golden * (b - a);
    let mut d = a + golden * (b - a);
    let mut fc = error(c);
    let mut fd = error(d);
    for _ in 0..KM_FIT_ITERATIONS {
        if fc < fd {
            b = d;
            d = c;
            fd = fc;
            c = b - golden * (b - a);
            fc = error(c);
        } else {
            a = c;
            c = d;
            fc = fd;
            d = a + golden * (b - a);
            fd = error(d);
        }
    }
    let scale = ((a + b) / 2.0).exp();
    (scale * ratio, scale)
}

/// Coefficients d'absorption et de diffusion par unité de profondeur optique.
/// Le gloss est incolore et ne contribue pas au film pigmentaire.
pub fn km_coefficients(product: &Product) -> KmCoefficients {
    if product.family == "gloss" {
        return KmCoefficients {
            absorption: [0.0; 3],
            scattering: [0.0; 3],
        };
    }
    let mut absorption = [0.0; 3];
    let mut scattering = [0.0; 3];
    for c in 0..3 {
        let masstone = product.parameters.optical_tint_linear[c].clamp(1e-3, 1.0);
        let (k, s) = fit_scattering(masstone);
        absorption[c] = k;
        scattering[c] = s;
    }
    KmCoefficients {
        absorption,
        scattering,
    }
}
