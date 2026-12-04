//! Noyau pur de déformation morphologique (`face-shape`) et recalcul de normales lisses sur `f32`.
//!
//! - [`deform_face_buffers`] : portage exact de `apps/web-studio/src/face-shape-kernel.ts`
//!   (accumulation ordonnée de champs `[dx, dy, dz, J₀..J₈]`, Jacobienne inverse transposée pour les
//!   normales, transformation directe + orthogonalisation Gram–Schmidt pour les tangentes).
//! - [`apply_morph_displacements`] : combinaison pondérée de champs de déplacement `3 × V` sur `f32`.
//! - [`recompute_smooth_normals`] : recalcul de normales de sommets lisses pondérées par l’aire des
//!   triangles (équivalent de `THREE.BufferGeometry.computeVertexNormals`).

/// Déforme positions, normales et tangentes optionnelles à partir des champs précalculés
/// (12 floats par sommet et par contrôle actif : 3 déplacements + 9 coefficients de Jacobienne).
#[allow(clippy::too_many_arguments)]
pub fn deform_face_buffers(
    out_positions: &mut [f32],
    out_normals: &mut [f32],
    mut out_tangents: Option<&mut [f32]>,
    base_positions: &[f32],
    base_normals: &[f32],
    base_tangents: Option<&[f32]>,
    fields: &[&[f32]],
    weights: &[f64],
    to_local: &[f64; 16],
    normal_to_local: &[f64; 9],
) -> Result<(), &'static str> {
    if fields.len() != weights.len() {
        return Err("Le nombre de champs actifs diffère du nombre de poids.");
    }
    if !out_positions.len().is_multiple_of(3)
        || out_normals.len() != out_positions.len()
        || base_positions.len() != out_positions.len()
        || base_normals.len() != out_positions.len()
    {
        return Err("Tailles incohérentes des tampons positions/normales.");
    }
    let vertex_count = out_positions.len() / 3;
    for field in fields {
        if field.len() < vertex_count * 12 {
            return Err("Champ morphologique trop court pour le nombre de sommets.");
        }
    }
    if let (Some(bt), Some(ot)) = (base_tangents, out_tangents.as_ref())
        && (bt.len() < vertex_count * 4 || ot.len() < vertex_count * 4)
    {
        return Err("Tampons tangentes trop courts pour le nombre de sommets.");
    }

    let m = to_local;
    let nm = normal_to_local;

    for i in 0..vertex_count {
        let p = i * 3;
        let f = i * 12;
        let mut x = base_positions[p] as f64;
        let mut y = base_positions[p + 1] as f64;
        let mut z = base_positions[p + 2] as f64;
        let mut a = 1.0f64;
        let mut b = 0.0f64;
        let mut c = 0.0f64;
        let mut d = 0.0f64;
        let mut e = 1.0f64;
        let mut g = 0.0f64;
        let mut h = 0.0f64;
        let mut j = 0.0f64;
        let mut k = 1.0f64;
        for (field, &w) in fields.iter().zip(weights.iter()) {
            x += field[f] as f64 * w;
            y += field[f + 1] as f64 * w;
            z += field[f + 2] as f64 * w;
            a += field[f + 3] as f64 * w;
            b += field[f + 4] as f64 * w;
            c += field[f + 5] as f64 * w;
            d += field[f + 6] as f64 * w;
            e += field[f + 7] as f64 * w;
            g += field[f + 8] as f64 * w;
            h += field[f + 9] as f64 * w;
            j += field[f + 10] as f64 * w;
            k += field[f + 11] as f64 * w;
        }
        let w = 1.0 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
        out_positions[p] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) * w) as f32;
        out_positions[p + 1] = ((m[1] * x + m[5] * y + m[9] * z + m[13]) * w) as f32;
        out_positions[p + 2] = ((m[2] * x + m[6] * y + m[10] * z + m[14]) * w) as f32;

        let t11 = k * e - g * j;
        let t12 = g * h - k * d;
        let t13 = j * d - e * h;
        let det = a * t11 + b * t12 + c * t13;
        let inv = if det == 0.0 { 0.0 } else { 1.0 / det };

        let bx = base_normals[p] as f64;
        let by = base_normals[p + 1] as f64;
        let bz = base_normals[p + 2] as f64;
        let nx = t11 * inv * bx + (c * j - k * b) * inv * by + (g * b - c * e) * inv * bz;
        let ny = t12 * inv * bx + (k * a - c * h) * inv * by + (c * d - g * a) * inv * bz;
        let nz = t13 * inv * bx + (b * h - j * a) * inv * by + (e * a - b * d) * inv * bz;

        let mut lx = nm[0] * nx + nm[3] * ny + nm[6] * nz;
        let mut ly = nm[1] * nx + nm[4] * ny + nm[7] * nz;
        let mut lz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
        let norm = (lx * lx + ly * ly + lz * lz).sqrt();
        let inv_len = if norm == 0.0 { 1.0 } else { 1.0 / norm };
        lx *= inv_len;
        ly *= inv_len;
        lz *= inv_len;
        out_normals[p] = lx as f32;
        out_normals[p + 1] = ly as f32;
        out_normals[p + 2] = lz as f32;

        if let (Some(bt), Some(ot)) = (base_tangents, out_tangents.as_mut()) {
            let q = i * 4;
            let tx = bt[q] as f64;
            let ty = bt[q + 1] as f64;
            let tz = bt[q + 2] as f64;
            let fx = a * tx + d * ty + h * tz;
            let fy = b * tx + e * ty + j * tz;
            let fz = c * tx + g * ty + k * tz;
            let mut u = m[0] * fx + m[4] * fy + m[8] * fz;
            let mut v = m[1] * fx + m[5] * fy + m[9] * fz;
            let mut r = m[2] * fx + m[6] * fy + m[10] * fz;
            let s1 = (u * u + v * v + r * r).sqrt();
            let scale1 = if s1 == 0.0 { 1.0 } else { 1.0 / s1 };
            u *= scale1;
            v *= scale1;
            r *= scale1;
            let dot = -(u * lx + v * ly + r * lz);
            u += lx * dot;
            v += ly * dot;
            r += lz * dot;
            let s2 = (u * u + v * v + r * r).sqrt();
            let scale2 = if s2 == 0.0 { 1.0 } else { 1.0 / s2 };
            ot[q] = (u * scale2) as f32;
            ot[q + 1] = (v * scale2) as f32;
            ot[q + 2] = (r * scale2) as f32;
            ot[q + 3] = bt[q + 3];
        }
    }

    Ok(())
}

/// Applique une combinaison pondérée de champs de déplacement de sommets (`3 × V` par cible).
pub fn apply_morph_displacements(
    base_positions: &[f32],
    displacements: &[&[f32]],
    weights: &[f32],
    out_positions: &mut [f32],
) -> Result<(), &'static str> {
    if displacements.len() != weights.len() {
        return Err("Le nombre de champs de déplacement diffère du nombre de poids.");
    }
    if !base_positions.len().is_multiple_of(3) || out_positions.len() != base_positions.len() {
        return Err("Tailles incohérentes des tampons positions.");
    }
    for d in displacements {
        if d.len() != base_positions.len() {
            return Err("Taille d’un champ de déplacement incompatible avec base_positions.");
        }
    }
    if displacements.is_empty() {
        out_positions.copy_from_slice(base_positions);
        return Ok(());
    }
    for (i, dst) in out_positions.iter_mut().enumerate() {
        let mut acc = base_positions[i] as f64;
        for (field, &w) in displacements.iter().zip(weights.iter()) {
            if w != 0.0 {
                acc += field[i] as f64 * w as f64;
            }
        }
        *dst = acc as f32;
    }
    Ok(())
}

/// Recalcule les normales lisses par sommet (somme des normales de triangles pondérées par leur aire,
/// puis normalisation unitaire) sur tampons `f32`.
pub fn recompute_smooth_normals(
    positions: &[f32],
    indices: Option<&[u32]>,
    out_normals: &mut [f32],
) -> Result<(), &'static str> {
    if !positions.len().is_multiple_of(3) || out_normals.len() != positions.len() {
        return Err("Tailles incohérentes des tampons positions/normales.");
    }
    let vertex_count = positions.len() / 3;
    let mut acc = vec![0.0f64; positions.len()];

    let tri_count = match indices {
        Some(idx) => {
            if !idx.len().is_multiple_of(3) {
                return Err("Tampon indices non multiple de 3.");
            }
            idx.len() / 3
        }
        None => vertex_count / 3,
    };

    for t in 0..tri_count {
        let (i0, i1, i2) = match indices {
            Some(idx) => (
                idx[t * 3] as usize,
                idx[t * 3 + 1] as usize,
                idx[t * 3 + 2] as usize,
            ),
            None => (t * 3, t * 3 + 1, t * 3 + 2),
        };
        if i0 >= vertex_count || i1 >= vertex_count || i2 >= vertex_count {
            return Err("Indice de triangle hors limites.");
        }
        let p0 = i0 * 3;
        let p1 = i1 * 3;
        let p2 = i2 * 3;
        let e1x = positions[p1] as f64 - positions[p0] as f64;
        let e1y = positions[p1 + 1] as f64 - positions[p0 + 1] as f64;
        let e1z = positions[p1 + 2] as f64 - positions[p0 + 2] as f64;
        let e2x = positions[p2] as f64 - positions[p0] as f64;
        let e2y = positions[p2 + 1] as f64 - positions[p0 + 1] as f64;
        let e2z = positions[p2 + 2] as f64 - positions[p0 + 2] as f64;
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        for p in [p0, p1, p2] {
            acc[p] += nx;
            acc[p + 1] += ny;
            acc[p + 2] += nz;
        }
    }

    for i in 0..vertex_count {
        let p = i * 3;
        let nx = acc[p];
        let ny = acc[p + 1];
        let nz = acc[p + 2];
        let len = (nx * nx + ny * ny + nz * nz).sqrt();
        if len > 0.0 {
            let inv = 1.0 / len;
            out_normals[p] = (nx * inv) as f32;
            out_normals[p + 1] = (ny * inv) as f32;
            out_normals[p + 2] = (nz * inv) as f32;
        } else {
            out_normals[p] = 0.0;
            out_normals[p + 1] = 0.0;
            out_normals[p + 2] = 0.0;
        }
    }

    Ok(())
}
