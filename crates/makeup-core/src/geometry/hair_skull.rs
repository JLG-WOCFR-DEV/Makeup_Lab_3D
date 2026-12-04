//! Noyau d’exclusion crâne/oreilles/pommettes et plaquage de fibres (`hair-skull-fit-v2`).
//!
//! Parité exacte avec `resolveSkullExclusion` et `fitFibreBuffers` de
//! `apps/web-studio/src/hair-skull-kernel.ts` (incluant l’intersection exacte rayon-ellipsoïde,
//! la gestion du centre `d2 < 1e-12` et le plafond global `maximumPush` du commit `b7a45c7`).

use core::f64::consts::PI;

/// Enveloppe crânienne et ellipsoïdes d’exclusion en espace racine.
#[derive(Clone, Copy, Debug)]
pub struct FibreSkullGuard<'a> {
    pub centre: [f64; 3],
    pub columns: usize,
    pub rows: usize,
    pub max_polar: f64,
    pub envelope: &'a [f64],
    pub offsets: &'a [f64],
    pub exclusions: &'a [f64],
    pub exclusion_count: usize,
    pub to_root: [f64; 16],
    pub from_root_linear: [f64; 9],
    pub clearance: f64,
    pub maximum_push: f64,
}

impl<'a> FibreSkullGuard<'a> {
    pub fn validate(&self) -> Result<(), &'static str> {
        if self.columns == 0
            || self.rows == 0
            || !self.max_polar.is_finite()
            || self.max_polar <= 0.0
        {
            return Err("Dimensions de cage crânienne invalides.");
        }
        let Some(nodes) = self
            .rows
            .checked_add(1)
            .and_then(|r| r.checked_mul(self.columns))
        else {
            return Err("Débordement de taille de cage crânienne.");
        };
        if self.envelope.len() < nodes {
            return Err("Tampon envelope insuffisant pour la cage crânienne.");
        }
        if self.offsets.len() < nodes.saturating_mul(3) {
            return Err("Tampon offsets insuffisant pour la cage crânienne.");
        }
        if self.exclusions.len() < self.exclusion_count.saturating_mul(7) {
            return Err("Tampon exclusions insuffisant.");
        }
        Ok(())
    }
}

/// Liaison barycentrique d’une fibre aux triangles de carte (3 indices et 3 poids par section).
#[derive(Clone, Copy, Debug)]
pub struct HairCardBinding<'a> {
    pub indices: &'a [u32],
    pub weights: &'a [f32],
}

/// Format du tampon de tangentes de sortie (flottant ou entier signé normalisé `Int16`).
pub enum OutTangents<'a> {
    F32(&'a mut [f32]),
    I16(&'a mut [i16]),
}

#[inline]
fn smoothstep(x: f64, e0: f64, e1: f64) -> f64 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let ax = a.abs();
    let ay = b.abs();
    let az = c.abs();
    let m = ax.max(ay).max(az);
    if m == 0.0 {
        return 0.0;
    }
    if !m.is_finite() {
        return f64::INFINITY;
    }
    let sx = ax / m;
    let sy = ay / m;
    let sz = az / m;
    m * (sx * sx + sy * sy + sz * sz).sqrt()
}

fn rotate_quat(qx: f64, qy: f64, qz: f64, qw: f64, x: f64, y: f64, z: f64) -> [f64; 3] {
    let tx = 2.0 * (qy * z - qz * y);
    let ty = 2.0 * (qz * x - qx * z);
    let tz = 2.0 * (qx * y - qy * x);
    [
        x + qw * tx + qy * tz - qz * ty,
        y + qw * ty + qz * tx - qx * tz,
        z + qw * tz + qx * ty - qy * tx,
    ]
}

#[inline]
fn js_round_i16(v: f64) -> i16 {
    (v + 0.5).floor() as i32 as i16
}

/// Pousse un point en espace racine hors du crâne vivant et des enveloppes oreilles/pommettes.
/// Renvoie `true` si une poussée non nulle a été appliquée dans `out`.
pub fn resolve_skull_exclusion(
    rx: f64,
    ry: f64,
    rz: f64,
    guard: &FibreSkullGuard<'_>,
    out: &mut [f64; 3],
) -> Result<bool, &'static str> {
    guard.validate()?;
    Ok(resolve_skull_exclusion_unchecked(rx, ry, rz, guard, out))
}

fn resolve_skull_exclusion_unchecked(
    rx: f64,
    ry: f64,
    rz: f64,
    guard: &FibreSkullGuard<'_>,
    out: &mut [f64; 3],
) -> bool {
    let mut px = 0.0;
    let mut py = 0.0;
    let mut pz = 0.0;
    let dx = rx - guard.centre[0];
    let dy = ry - guard.centre[1];
    let dz = rz - guard.centre[2];
    let radius = hypot3(dx, dy, dz);
    if radius > 1e-6 {
        let polar = (dy / radius).clamp(-1.0, 1.0).acos();
        if polar < 2.05 {
            let fade = 1.0 - smoothstep(polar, 1.72, 2.05);
            if fade > 1e-4 {
                let nx = dx / radius;
                let ny = dy / radius;
                let nz = dz / radius;
                let columns = guard.columns;
                let rows = guard.rows;
                let max_polar = guard.max_polar;
                let envelope = guard.envelope;
                let offsets = guard.offsets;

                let u = (((dx.atan2(dz) + PI) / (2.0 * PI)) % 1.0) * (columns as f64);
                let v =
                    ((polar.min(max_polar) / max_polar) * (rows as f64)).min(rows as f64 - 1e-8);
                let x0_f = u.floor();
                let y0_f = v.floor();
                let x0 = (x0_f as usize) % columns;
                let y0 = (y0_f as usize).min(rows - 1);
                let fx = u - x0_f;
                let fy = v - y0_f;
                let x1 = (x0 + 1) % columns;

                let i0 = y0 * columns + x0;
                let i1 = y0 * columns + x1;
                let i2 = (y0 + 1) * columns + x0;
                let i3 = (y0 + 1) * columns + x1;
                let w0 = (1.0 - fx) * (1.0 - fy);
                let w1 = fx * (1.0 - fy);
                let w2 = (1.0 - fx) * fy;
                let w3 = fx * fy;

                let ox = offsets[i0 * 3] * w0
                    + offsets[i1 * 3] * w1
                    + offsets[i2 * 3] * w2
                    + offsets[i3 * 3] * w3;
                let oy = offsets[i0 * 3 + 1] * w0
                    + offsets[i1 * 3 + 1] * w1
                    + offsets[i2 * 3 + 1] * w2
                    + offsets[i3 * 3 + 1] * w3;
                let oz = offsets[i0 * 3 + 2] * w0
                    + offsets[i1 * 3 + 2] * w1
                    + offsets[i2 * 3 + 2] * w2
                    + offsets[i3 * 3 + 2] * w3;

                let scalp = envelope[i0] * w0
                    + envelope[i1] * w1
                    + envelope[i2] * w2
                    + envelope[i3] * w3
                    + ox * nx
                    + oy * ny
                    + oz * nz;
                let gap = radius - scalp;
                if gap < guard.clearance {
                    let push = guard.maximum_push.min(guard.clearance - gap) * fade;
                    px += nx * push;
                    py += ny * push;
                    pz += nz * push;
                }
            }
        }
    }

    let ex = guard.exclusions;
    for k in 0..guard.exclusion_count {
        let o = k * 7;
        let cx = ex[o];
        let cy = ex[o + 1];
        let cz = ex[o + 2];
        let erx = ex[o + 3];
        let ery = ex[o + 4];
        let erz = ex[o + 5];
        let side = ex[o + 6];
        let lx = rx + px - cx;
        let ly = ry + py - cy;
        let lz = rz + pz - cz;
        let ux = lx / erx;
        let uy = ly / ery;
        let uz = lz / erz;
        let d2 = ux * ux + uy * uy + uz * uz;
        if !d2.is_finite() || d2 >= 1.0 {
            continue;
        }
        // Direction vers l'extérieur de l'ellipsoïde, orientée hors de la tête.
        let (gx, gy, gz) = if d2 < 1e-12 {
            (if side != 0.0 { side } else { 1.0 }, 0.0, 0.0)
        } else {
            let mut gx = ux / erx;
            let gy = uy / ery;
            let gz = uz / erz;
            if side != 0.0 && gx * side < 0.35 * hypot3(gx, gy, gz) {
                gx = side * gx.abs().max(0.5 * hypot3(gy, gz, 1e-4));
            }
            let gl = hypot3(gx, gy, gz);
            let gl = if gl == 0.0 { 1.0 } else { gl };
            (gx / gl, gy / gl, gz / gl)
        };
        // Intersection exacte du rayon l + t·g avec l'ellipsoïde (a·t² + 2b·t + d² − 1 = 0).
        let vx = gx / erx;
        let vy = gy / ery;
        let vz = gz / erz;
        let a = vx * vx + vy * vy + vz * vz;
        if a <= 1e-12 {
            continue;
        }
        let b = ux * vx + uy * vy + uz * vz;
        let t = (-b + (b * b - a * (d2 - 1.0)).max(0.0).sqrt()) / a;
        let push = guard.maximum_push.min(t);
        px += gx * push;
        py += gy * push;
        pz += gz * push;
    }

    let total_push = hypot3(px, py, pz);
    if total_push > guard.maximum_push {
        let cap = guard.maximum_push / total_push;
        px *= cap;
        py *= cap;
        pz *= cap;
    }
    *out = [px, py, pz];
    px != 0.0 || py != 0.0 || pz != 0.0
}

/// Déforme les tampons de fibres triangulaires (positions, normales, tangentes optionnelles)
/// depuis le déplacement et la rotation des cartes, avec garde crânienne optionnelle.
/// Renvoie le nombre de sections repoussées par la garde.
#[allow(clippy::too_many_arguments)]
pub fn fit_fibre_buffers(
    binding: HairCardBinding<'_>,
    source: &[f32],
    source_rest: &[f32],
    rotations: &[f32],
    rest: &[f32],
    normals: &[f32],
    tangents: Option<&[f32]>,
    output: &mut [f32],
    out_normals: &mut [f32],
    mut out_tangents: Option<OutTangents<'_>>,
    guard: Option<&FibreSkullGuard<'_>>,
) -> Result<usize, &'static str> {
    if !binding.indices.len().is_multiple_of(3) || binding.weights.len() != binding.indices.len() {
        return Err("Liaison de fibres invalide (multiple de 3 attendu).");
    }
    if source.len() != source_rest.len() || !source.len().is_multiple_of(3) {
        return Err("Tampons source/sourceRest incohérents.");
    }
    let source_verts = source.len() / 3;
    if rotations.len() < source_verts * 4 {
        return Err("Tampon rotations insuffisant.");
    }
    let sections = binding.indices.len() / 3;
    let vec3_len = sections * 9;
    let vec4_len = sections * 12;
    if rest.len() < vec3_len
        || normals.len() < vec3_len
        || output.len() < vec3_len
        || out_normals.len() < vec3_len
    {
        return Err("Tampons de sections de fibres insuffisants.");
    }
    if let (Some(t), Some(out_t)) = (tangents, out_tangents.as_ref()) {
        let out_len = match out_t {
            OutTangents::F32(s) => s.len(),
            OutTangents::I16(s) => s.len(),
        };
        if t.len() < vec4_len || out_len < vec4_len {
            return Err("Tampons de tangentes de fibres insuffisants.");
        }
    }
    if let Some(g) = guard {
        g.validate()?;
    }
    for &id in binding.indices {
        if (id as usize) >= source_verts {
            return Err("Indice de sommet source hors limites.");
        }
    }

    let mut push = [0.0f64; 3];
    let mut pushed_sections = 0usize;

    for section in 0..sections {
        let mut dx = 0.0f64;
        let mut dy = 0.0f64;
        let mut dz = 0.0f64;
        let mut qx = 0.0f64;
        let mut qy = 0.0f64;
        let mut qz = 0.0f64;
        let mut qw = 0.0f64;
        for k in 0..3 {
            let id = binding.indices[section * 3 + k] as usize;
            let w = binding.weights[section * 3 + k] as f64;
            let p = id * 3;
            let q = id * 4;
            dx += (source[p] as f64 - source_rest[p] as f64) * w;
            dy += (source[p + 1] as f64 - source_rest[p + 1] as f64) * w;
            dz += (source[p + 2] as f64 - source_rest[p + 2] as f64) * w;
            qx += rotations[q] as f64 * w;
            qy += rotations[q + 1] as f64 * w;
            qz += rotations[q + 2] as f64 * w;
            qw += rotations[q + 3] as f64 * w;
        }
        let length = (qx * qx + qy * qy + qz * qz + qw * qw).sqrt();
        if length == 0.0 {
            qx = 0.0;
            qy = 0.0;
            qz = 0.0;
            qw = 1.0;
        } else {
            let inverse = 1.0 / length;
            qx *= inverse;
            qy *= inverse;
            qz *= inverse;
            qw *= inverse;
        }

        if let Some(g) = guard {
            let m = &g.to_root;
            let inv = &g.from_root_linear;
            let p0 = section * 9;
            let mx = (rest[p0] as f64 + rest[p0 + 3] as f64 + rest[p0 + 6] as f64) / 3.0 + dx;
            let my = (rest[p0 + 1] as f64 + rest[p0 + 4] as f64 + rest[p0 + 7] as f64) / 3.0 + dy;
            let mz = (rest[p0 + 2] as f64 + rest[p0 + 5] as f64 + rest[p0 + 8] as f64) / 3.0 + dz;
            let rx = m[0] * mx + m[4] * my + m[8] * mz + m[12];
            let ry = m[1] * mx + m[5] * my + m[9] * mz + m[13];
            let rz = m[2] * mx + m[6] * my + m[10] * mz + m[14];
            if resolve_skull_exclusion_unchecked(rx, ry, rz, g, &mut push) {
                dx += inv[0] * push[0] + inv[3] * push[1] + inv[6] * push[2];
                dy += inv[1] * push[0] + inv[4] * push[1] + inv[7] * push[2];
                dz += inv[2] * push[0] + inv[5] * push[1] + inv[8] * push[2];
                pushed_sections += 1;
            }
        }

        for side in 0..3 {
            let i = section * 3 + side;
            let p = i * 3;
            let q = i * 4;
            output[p] = (rest[p] as f64 + dx) as f32;
            output[p + 1] = (rest[p + 1] as f64 + dy) as f32;
            output[p + 2] = (rest[p + 2] as f64 + dz) as f32;

            let rn = rotate_quat(
                qx,
                qy,
                qz,
                qw,
                normals[p] as f64,
                normals[p + 1] as f64,
                normals[p + 2] as f64,
            );
            out_normals[p] = rn[0] as f32;
            out_normals[p + 1] = rn[1] as f32;
            out_normals[p + 2] = rn[2] as f32;

            if let (Some(t), Some(out_t)) = (tangents, out_tangents.as_mut()) {
                let [u, v, r] = rotate_quat(
                    qx,
                    qy,
                    qz,
                    qw,
                    t[q] as f64,
                    t[q + 1] as f64,
                    t[q + 2] as f64,
                );
                match out_t {
                    OutTangents::F32(dst) => {
                        dst[q] = u as f32;
                        dst[q + 1] = v as f32;
                        dst[q + 2] = r as f32;
                    }
                    OutTangents::I16(dst) => {
                        dst[q] = js_round_i16(u * 32767.0);
                        dst[q + 1] = js_round_i16(v * 32767.0);
                        dst[q + 2] = js_round_i16(r * 32767.0);
                    }
                }
            }
        }
    }

    Ok(pushed_sections)
}
