//! Champ de distance signée et contours de régions anatomiques (`zone-outlines-v1`).
//!
//! Parité exacte avec `signedZoneField` et `zoneFields` dans `apps/web-studio/src/zone-outlines.ts`.

/// Portée par défaut du champ de distance en texels (`ZONE_OUTLINES.reach`).
pub const DEFAULT_REACH: f32 = 8.0;

/// Mode d’affichage des contours de zones.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ZoneOutlineMode {
    All,
    Product,
}

/// Champs de distance signée produits par [`zone_fields`].
#[derive(Clone, Debug)]
pub struct ZoneFields {
    pub limit: Vec<f32>,
    pub usual: Option<Vec<f32>>,
}

/// Convertit un masque de codes de régions (0 hors zone, >0 code région) en classes « toutes les zones ».
pub fn zone_classes_all(mask: &[u8]) -> Vec<i8> {
    mask.iter()
        .map(|&code| if code == 0 { -1 } else { code as i8 })
        .collect()
}

/// Convertit un masque de codes de régions en classes « produit » (`-1` hors zone, `0` interdit,
/// `1` autorisé, `2` zone d’usage principale), avec filtrage optionnel par sous-zones.
pub fn zone_classes_product(
    mask: &[u8],
    allowed: &[u8; 256],
    subzone_cells: Option<&[u8]>,
    target_bits: u8,
) -> Result<Vec<i8>, &'static str> {
    if let Some(cells) = subzone_cells
        && cells.len() != mask.len()
    {
        return Err("Taille des cellules de sous-zones incohérente avec le masque.");
    }
    let mut classes = vec![0i8; mask.len()];
    for (i, &code) in mask.iter().enumerate() {
        if code == 0 {
            classes[i] = -1;
        } else {
            let allow = allowed[code as usize];
            let sub_ok = match subzone_cells {
                Some(cells) if target_bits != 0 => (cells[i] & target_bits) != 0,
                _ => true,
            };
            classes[i] = if allow != 0 && sub_ok { allow as i8 } else { 0 };
        }
    }
    Ok(classes)
}

/// Calcule les champs `limit` et (en mode produit) `usual`, à l’identique de `zoneFields`.
pub fn zone_fields(
    classes: &[i8],
    size: usize,
    mode: ZoneOutlineMode,
    reach: f32,
) -> Result<ZoneFields, &'static str> {
    match mode {
        ZoneOutlineMode::All => Ok(ZoneFields {
            limit: signed_zone_field(classes, size, reach)?,
            usual: None,
        }),
        ZoneOutlineMode::Product => {
            let n = classes.len();
            let mut limit = vec![0i8; n];
            let mut usual = vec![0i8; n];
            let mut has_usual = false;
            for (i, &c) in classes.iter().enumerate() {
                if c < 0 {
                    limit[i] = -1;
                    usual[i] = -1;
                } else if c == 2 {
                    limit[i] = 1;
                    usual[i] = 1;
                    has_usual = true;
                } else {
                    limit[i] = if c > 0 { 1 } else { 0 };
                    usual[i] = 0;
                }
            }
            let limit_field = signed_zone_field(&limit, size, reach)?;
            let usual_field = if has_usual {
                Some(signed_zone_field(&usual, size, reach)?)
            } else {
                None
            };
            Ok(ZoneFields {
                limit: limit_field,
                usual: usual_field,
            })
        }
    }
}

#[inline]
fn read_u32_classes(classes: &[i8], idx: usize) -> u32 {
    u32::from_le_bytes([
        classes[idx] as u8,
        classes[idx + 1] as u8,
        classes[idx + 2] as u8,
        classes[idx + 3] as u8,
    ])
}

#[allow(clippy::too_many_arguments)]
fn splat_boundary(
    classes: &[i8],
    size: usize,
    r_f64: f64,
    mx: f64,
    my: f64,
    a: i8,
    b: i8,
    best: &mut [f32],
    touched: &mut Vec<usize>,
) {
    let x0_f = (mx - r_f64).ceil().max(0.0);
    let x1_f = (mx + r_f64).floor().min((size - 1) as f64);
    let y0_f = (my - r_f64).ceil().max(0.0);
    let y1_f = (my + r_f64).floor().min((size - 1) as f64);
    if x0_f > x1_f || y0_f > y1_f {
        return;
    }
    let x0 = x0_f as usize;
    let x1 = x1_f as usize;
    let y0 = y0_f as usize;
    let y1 = y1_f as usize;
    for y in y0..=y1 {
        let y_off = y * size;
        let dy = y as f64 - my;
        let dy2 = dy * dy;
        for x in x0..=x1 {
            let i = y_off + x;
            let c = classes[i];
            if c != a && c != b {
                continue;
            }
            let dx = x as f64 - mx;
            let d = dx * dx + dy2;
            let old = best[i] as f64;
            if old == 0.0 {
                touched.push(i);
            }
            if old == 0.0 || d < old.abs() {
                let other = if c == a { b } else { a };
                best[i] = if c > other { d as f32 } else { -(d as f32) };
            }
        }
    }
}

/// Distance signée (en texels) de chaque centre de texel à la limite la plus proche entre deux classes
/// non neutres, saturée à `±reach`, puis dilatée sur les texels neutres par BFS à 4 voisins.
///
/// L’ordre de balayage, le saut par blocs de 4 texels, le signe et la dilatation reproduisent
/// bit à bit `signedZoneField` de `apps/web-studio/src/zone-outlines.ts`.
pub fn signed_zone_field(
    classes: &[i8],
    size: usize,
    reach: f32,
) -> Result<Vec<f32>, &'static str> {
    let Some(expected) = size.checked_mul(size) else {
        return Err("Débordement de taille de grille UV.");
    };
    if classes.len() != expected {
        return Err("La taille du tableau de classes ne correspond pas à size × size.");
    }
    if !reach.is_finite() || reach < 0.0 {
        return Err("Portée de champ invalide.");
    }
    if size == 0 {
        return Ok(Vec::new());
    }

    let n = classes.len();
    let mut best = vec![0.0f32; n];
    let mut touched: Vec<usize> = Vec::new();
    let reach_f64 = reach as f64;
    let r_f64 = reach_f64.ceil();
    let r = r_f64 as usize;

    // 0 = neutre, 1 = en attente, 2 = valeur disponible pour la vague suivante.
    let mut state = vec![0u8; n];
    let mut wave: Vec<usize> = Vec::new();
    const CLASS_SIGN_BITS: u32 = 0x8080_8080;

    for y in 0..size {
        let y_off = y * size;
        let has_next_row = y + 1 < size;
        let mut x = 0usize;
        while x < size {
            let i = y_off + x;
            let c = classes[i];
            if x > 0 && x + 4 < size && y > 0 && has_next_row {
                let block = read_u32_classes(classes, i);
                if block == read_u32_classes(classes, i + 1)
                    && block == read_u32_classes(classes, i + size)
                    && (c >= 0
                        || (classes[i - 1] < 0
                            && ((block ^ read_u32_classes(classes, i - size)) & CLASS_SIGN_BITS)
                                == 0))
                {
                    if c >= 0 {
                        state[i..i + 4].fill(2);
                    }
                    x += 4;
                    continue;
                }
            }
            if c < 0 {
                if r > 0
                    && ((x > 0 && classes[i - 1] >= 0)
                        || (x + 1 < size && classes[i + 1] >= 0)
                        || (y > 0 && classes[i - size] >= 0)
                        || (has_next_row && classes[i + size] >= 0))
                {
                    wave.push(i);
                    state[i] = 1;
                }
                x += 1;
                continue;
            }
            state[i] = 2;
            if x + 1 < size {
                let nb = classes[i + 1];
                if nb >= 0 && nb != c {
                    splat_boundary(
                        classes,
                        size,
                        r_f64,
                        x as f64 + 0.5,
                        y as f64,
                        c,
                        nb,
                        &mut best,
                        &mut touched,
                    );
                }
            }
            if has_next_row {
                let nb = classes[i + size];
                if nb >= 0 && nb != c {
                    splat_boundary(
                        classes,
                        size,
                        r_f64,
                        x as f64,
                        y as f64 + 0.5,
                        c,
                        nb,
                        &mut best,
                        &mut touched,
                    );
                }
            }
            x += 1;
        }
    }

    let mut field = vec![reach; n];
    for i in touched {
        let squared = best[i] as f64;
        let distance = reach_f64.min(squared.abs().sqrt());
        field[i] = (if squared < 0.0 { -distance } else { distance }) as f32;
    }

    if !wave.is_empty() && r > 0 {
        let mut values: Vec<f32> = Vec::new();
        let mut next: Vec<usize> = Vec::new();
        for pass in 0..r {
            if wave.is_empty() {
                break;
            }
            values.clear();
            values.reserve(wave.len());
            for &i in &wave {
                let x = i % size;
                let y = i / size;
                let value = if x > 0 && state[i - 1] == 2 {
                    field[i - 1]
                } else if x + 1 < size && state[i + 1] == 2 {
                    field[i + 1]
                } else if y > 0 && state[i - size] == 2 {
                    field[i - size]
                } else if y + 1 < size && state[i + size] == 2 {
                    field[i + size]
                } else {
                    f32::NAN
                };
                values.push(value);
            }
            for (&i, &v) in wave.iter().zip(values.iter()) {
                field[i] = v;
                state[i] = 2;
            }
            if pass + 1 >= r {
                break;
            }
            next.clear();
            for &i in &wave {
                let x = i % size;
                let y = i / size;
                if x > 0 {
                    let j = i - 1;
                    if state[j] == 0 {
                        state[j] = 1;
                        next.push(j);
                    }
                }
                if x + 1 < size {
                    let j = i + 1;
                    if state[j] == 0 {
                        state[j] = 1;
                        next.push(j);
                    }
                }
                if y > 0 {
                    let j = i - size;
                    if state[j] == 0 {
                        state[j] = 1;
                        next.push(j);
                    }
                }
                if y + 1 < size {
                    let j = i + size;
                    if state[j] == 0 {
                        state[j] = 1;
                        next.push(j);
                    }
                }
            }
            core::mem::swap(&mut wave, &mut next);
        }
    }

    Ok(field)
}
