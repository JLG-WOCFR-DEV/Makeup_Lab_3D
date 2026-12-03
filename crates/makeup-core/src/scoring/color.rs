//! CIELAB D65 et CIEDE2000, paramètres kL = kC = kH = 1.
pub fn lab([r, g, b]: [f64; 3]) -> [f64; 3] {
    let f = |v: f64| {
        if v > 216. / 24389. {
            v.cbrt()
        } else {
            ((24389. / 27.) * v + 16.) / 116.
        }
    };
    let x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    let y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    let z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    [116. * y - 16., 500. * (x - y), 200. * (y - z)]
}
pub fn delta_e([l1, a1, b1]: [f64; 3], [l2, a2, b2]: [f64; 3]) -> f64 {
    let c7 = ((a1.hypot(b1) + a2.hypot(b2)) / 2.).powi(7);
    let g = 0.5 * (1. - (c7 / (c7 + 25f64.powi(7))).sqrt());
    let (ap1, ap2) = ((1. + g) * a1, (1. + g) * a2);
    let (cp1, cp2) = (ap1.hypot(b1), ap2.hypot(b2));
    let hue = |b: f64, a: f64| {
        if a == 0. && b == 0. {
            return 0.;
        }
        let h = b.atan2(a).to_degrees();
        if h < 0. { h + 360. } else { h }
    };
    let (h1, h2) = (hue(b1, ap1), hue(b2, ap2));
    let mut dh = h2 - h1;
    let mut hm = h1 + h2;
    if cp1 * cp2 == 0. {
        dh = 0.
    } else {
        hm = if dh.abs() <= 180. {
            hm / 2.
        } else if hm < 360. {
            (hm + 360.) / 2.
        } else {
            (hm - 360.) / 2.
        };
        if dh > 180. {
            dh -= 360.
        } else if dh < -180. {
            dh += 360.
        }
    }
    let cm = (cp1 + cp2) / 2.;
    let lm = (l1 + l2) / 2.;
    let cos = |d: f64| d.to_radians().cos();
    let t = 1. - 0.17 * cos(hm - 30.) + 0.24 * cos(2. * hm) + 0.32 * cos(3. * hm + 6.)
        - 0.2 * cos(4. * hm - 63.);
    let theta = 30. * (-((hm - 275.) / 25.).powi(2)).exp();
    let cp7 = cm.powi(7);
    let rt = -(2. * theta).to_radians().sin() * 2. * (cp7 / (cp7 + 25f64.powi(7))).sqrt();
    let l = (l2 - l1) / (1. + 0.015 * (lm - 50.).powi(2) / (20. + (lm - 50.).powi(2)).sqrt());
    let c = (cp2 - cp1) / (1. + 0.045 * cm);
    let h = 2. * (cp1 * cp2).sqrt() * (dh.to_radians() / 2.).sin() / (1. + 0.015 * cm * t);
    (l * l + c * c + h * h + rt * c * h).sqrt()
}
