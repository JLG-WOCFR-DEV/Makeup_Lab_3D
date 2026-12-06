//! Parseur / sérialiseur binaire Cem Yuksel `.hair` (SAFE-Hair & USC-HairSalon),
//! recalage géométrique sur la tête MetaHuman et générateur procédural de mèches 3D
//! bouclées/ondulées (`StrandGroom`, Lot 42a).
//!
//! Format binaire standard `.hair` (`#![forbid(unsafe_code)]`, zéro `unwrap()` sur entrée) :
//! - En-tête fixe de 128 octets (`b"HAIR"`, compteurs, masque `flags`, valeurs par défaut, info) ;
//! - Tableaux optionnels dans l'ordre : `segments` (`u16`), `points` (`[f32; 3]`),
//!   `thickness` (`f32`), `transparency` (`f32`), `color` (`[f32; 3]`).

#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;

/// Signature magique des fichiers binaires Cem Yuksel `.hair`.
pub const HAIR_MAGIC: [u8; 4] = *b"HAIR";
/// Taille fixe en octets de l'en-tête `.hair`.
pub const HAIR_HEADER_SIZE: usize = 128;

/// Bit 0 : présence du tableau `segments` (`u16` par mèche).
pub const HAIR_FLAG_SEGMENTS: u32 = 1 << 0;
/// Bit 1 : présence du tableau `points` (`[f32; 3]` par nœud).
pub const HAIR_FLAG_POINTS: u32 = 1 << 1;
/// Bit 2 : présence du tableau `thickness` (`f32` par nœud).
pub const HAIR_FLAG_THICKNESS: u32 = 1 << 2;
/// Bit 3 : présence du tableau `transparency` (`f32` par nœud).
pub const HAIR_FLAG_TRANSPARENCY: u32 = 1 << 3;
/// Bit 4 : présence du tableau `color` (`[f32; 3]` par nœud).
pub const HAIR_FLAG_COLOR: u32 = 1 << 4;

/// Masque de tous les bits de drapeaux reconnus par la spécification `.hair`.
const KNOWN_FLAGS_MASK: u32 = HAIR_FLAG_SEGMENTS
    | HAIR_FLAG_POINTS
    | HAIR_FLAG_THICKNESS
    | HAIR_FLAG_TRANSPARENCY
    | HAIR_FLAG_COLOR;

/// En-tête de 128 octets du format binaire Cem Yuksel `.hair`.
#[derive(Clone, Debug, PartialEq)]
pub struct HairHeader {
    pub num_strands: u32,
    pub num_points: u32,
    pub flags: u32,
    pub default_segments: u32,
    pub default_thickness: f32,
    pub default_transparency: f32,
    pub default_color: [f32; 3],
    pub info: [u8; 88],
}

impl HairHeader {
    /// Retourne la chaîne informative ASCII tronquée au premier octet nul.
    #[must_use]
    pub fn info_str(&self) -> String {
        let end = self
            .info
            .iter()
            .position(|&b| b == 0)
            .unwrap_or(self.info.len());
        String::from_utf8_lossy(&self.info[..end]).into_owned()
    }

    /// Construit le champ `info` de 88 octets à partir d'une chaîne texte (complétée par des zéros).
    #[must_use]
    pub fn encode_info(text: &str) -> [u8; 88] {
        let mut out = [0u8; 88];
        let src = text.as_bytes();
        let len = src.len().min(out.len());
        out[..len].copy_from_slice(&src[..len]);
        out
    }
}

/// Vue empruntée d'une mèche individuelle au sein d'un [`StrandGroom`].
#[derive(Clone, Copy, Debug)]
pub struct StrandSlice<'a> {
    pub strand_index: usize,
    pub points: &'a [[f32; 3]],
    pub thickness: Option<&'a [f32]>,
    pub transparency: Option<&'a [f32]>,
    pub color: Option<&'a [[f32; 3]]>,
}

/// Groom 3D de mèches capillaires issu d'un fichier `.hair` SAFE-Hair / USC-HairSalon
/// ou généré procéduralement.
#[derive(Clone, Debug, PartialEq)]
pub struct StrandGroom {
    pub num_strands: u32,
    pub default_segments: u32,
    pub default_thickness: f32,
    pub default_transparency: f32,
    pub default_color: [f32; 3],
    pub info: [u8; 88],
    /// Tableau optionnel du nombre de segments par mèche (`points = segments + 1`).
    pub segments: Option<Vec<u16>>,
    /// Coordonnées 3D de tous les nœuds concaténés mèche par mèche.
    pub points: Vec<[f32; 3]>,
    /// Épaisseurs optionnelles par nœud.
    pub thickness: Option<Vec<f32>>,
    /// Transparences optionnelles par nœud (`0.0` = opaque, `1.0` = transparent selon spec Yuksel).
    pub transparency: Option<Vec<f32>>,
    /// Couleurs RGB optionnelles par nœud (`[0, 1]`).
    pub color: Option<Vec<[f32; 3]>>,
}

impl StrandGroom {
    /// Construit l'en-tête `.hair` cohérent avec les tableaux présents.
    #[must_use]
    pub fn header(&self) -> HairHeader {
        let mut flags = 0u32;
        if self.segments.is_some() {
            flags |= HAIR_FLAG_SEGMENTS;
        }
        if !self.points.is_empty() {
            flags |= HAIR_FLAG_POINTS;
        }
        if self.thickness.is_some() {
            flags |= HAIR_FLAG_THICKNESS;
        }
        if self.transparency.is_some() {
            flags |= HAIR_FLAG_TRANSPARENCY;
        }
        if self.color.is_some() {
            flags |= HAIR_FLAG_COLOR;
        }
        HairHeader {
            num_strands: self.num_strands,
            num_points: self.points.len() as u32,
            flags,
            default_segments: self.default_segments,
            default_thickness: self.default_thickness,
            default_transparency: self.default_transparency,
            default_color: self.default_color,
            info: self.info,
        }
    }

    #[must_use]
    pub fn strand_count(&self) -> usize {
        self.num_strands as usize
    }

    #[must_use]
    pub fn point_count(&self) -> usize {
        self.points.len()
    }

    /// Lit et valide un flux binaire Cem Yuksel `.hair` sans aucun `unwrap()`.
    pub fn from_hair_bytes(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() < HAIR_HEADER_SIZE {
            return Err(format!(
                "Fichier .hair tronqué : {} octets (< {HAIR_HEADER_SIZE} octets d'en-tête)",
                bytes.len()
            ));
        }
        if bytes[0..4] != HAIR_MAGIC {
            return Err("Signature magique .hair invalide (attendu b\"HAIR\")".into());
        }

        let num_strands = read_u32_le(bytes, 4)?;
        let num_points = read_u32_le(bytes, 8)?;
        let flags = read_u32_le(bytes, 12)?;
        let default_segments = read_u32_le(bytes, 16)?;
        let default_thickness = read_f32_le(bytes, 20)?;
        let default_transparency = read_f32_le(bytes, 24)?;
        let default_color = [
            read_f32_le(bytes, 28)?,
            read_f32_le(bytes, 32)?,
            read_f32_le(bytes, 36)?,
        ];
        let mut info = [0u8; 88];
        info.copy_from_slice(&bytes[40..128]);

        if !default_thickness.is_finite() || default_thickness < 0.0 {
            return Err("Épaisseur par défaut .hair invalide".into());
        }
        if !default_transparency.is_finite() {
            return Err("Transparence par défaut .hair invalide".into());
        }
        if default_color.iter().any(|c| !c.is_finite()) {
            return Err("Couleur par défaut .hair invalide".into());
        }
        if (flags & !KNOWN_FLAGS_MASK) != 0 {
            return Err(format!(
                "Drapeaux .hair inconnus : 0x{flags:08x} (masque valide 0x{KNOWN_FLAGS_MASK:08x})"
            ));
        }

        let has_segments = (flags & HAIR_FLAG_SEGMENTS) != 0;
        let has_points = (flags & HAIR_FLAG_POINTS) != 0;
        let has_thickness = (flags & HAIR_FLAG_THICKNESS) != 0;
        let has_transparency = (flags & HAIR_FLAG_TRANSPARENCY) != 0;
        let has_color = (flags & HAIR_FLAG_COLOR) != 0;

        if num_points > 0 && !has_points {
            return Err(
                "Fichier .hair incohérent : num_points > 0 sans bit FLAG_POINTS dans flags".into(),
            );
        }

        let strands_usize = usize::try_from(num_strands)
            .map_err(|_| "Nombre de mèches .hair hors limites plateforme")?;
        let points_usize = usize::try_from(num_points)
            .map_err(|_| "Nombre de points .hair hors limites plateforme")?;

        // Vérification complète de la taille totale AVANT toute allocation.
        let seg_bytes = if has_segments {
            strands_usize
                .checked_mul(2)
                .ok_or("Débordement taille tableau segments .hair")?
        } else {
            0
        };
        let pts_bytes = if has_points {
            points_usize
                .checked_mul(12)
                .ok_or("Débordement taille tableau points .hair")?
        } else {
            0
        };
        let thick_bytes = if has_thickness {
            points_usize
                .checked_mul(4)
                .ok_or("Débordement taille tableau thickness .hair")?
        } else {
            0
        };
        let transp_bytes = if has_transparency {
            points_usize
                .checked_mul(4)
                .ok_or("Débordement taille tableau transparency .hair")?
        } else {
            0
        };
        let color_bytes = if has_color {
            points_usize
                .checked_mul(12)
                .ok_or("Débordement taille tableau color .hair")?
        } else {
            0
        };

        let expected_len = HAIR_HEADER_SIZE
            .checked_add(seg_bytes)
            .and_then(|v| v.checked_add(pts_bytes))
            .and_then(|v| v.checked_add(thick_bytes))
            .and_then(|v| v.checked_add(transp_bytes))
            .and_then(|v| v.checked_add(color_bytes))
            .ok_or("Débordement taille totale fichier .hair")?;

        if bytes.len() < expected_len {
            return Err(format!(
                "Fichier .hair tronqué : {} octets présents, {} octets requis",
                bytes.len(),
                expected_len
            ));
        }

        let mut cursor = HAIR_HEADER_SIZE;

        let segments = if has_segments {
            let mut segs = Vec::with_capacity(strands_usize);
            let mut sum_points: u64 = 0;
            for _ in 0..strands_usize {
                let s = read_u16_le(bytes, cursor)?;
                cursor += 2;
                sum_points = sum_points
                    .checked_add(u64::from(s) + 1)
                    .ok_or("Débordement somme des segments .hair")?;
                segs.push(s);
            }
            if sum_points != u64::from(num_points) {
                return Err(format!(
                    "Incohérence .hair : somme(segments + 1) = {sum_points} != num_points ({num_points})"
                ));
            }
            Some(segs)
        } else {
            let expected_points = u64::from(num_strands)
                .checked_mul(u64::from(default_segments) + 1)
                .ok_or("Débordement calcul points par défaut .hair")?;
            if expected_points != u64::from(num_points) {
                return Err(format!(
                    "Incohérence .hair : num_strands * (default_segments + 1) = {expected_points} != num_points ({num_points})"
                ));
            }
            None
        };

        let points = if has_points {
            let mut pts = Vec::with_capacity(points_usize);
            for _ in 0..points_usize {
                let x = read_f32_le(bytes, cursor)?;
                let y = read_f32_le(bytes, cursor + 4)?;
                let z = read_f32_le(bytes, cursor + 8)?;
                cursor += 12;
                if !x.is_finite() || !y.is_finite() || !z.is_finite() {
                    return Err("Coordonnée de point .hair non finie (NaN/Inf)".into());
                }
                pts.push([x, y, z]);
            }
            pts
        } else {
            Vec::new()
        };

        let thickness = if has_thickness {
            let mut vals = Vec::with_capacity(points_usize);
            for _ in 0..points_usize {
                let t = read_f32_le(bytes, cursor)?;
                cursor += 4;
                if !t.is_finite() || t < 0.0 {
                    return Err("Valeur thickness .hair invalide".into());
                }
                vals.push(t);
            }
            Some(vals)
        } else {
            None
        };

        let transparency = if has_transparency {
            let mut vals = Vec::with_capacity(points_usize);
            for _ in 0..points_usize {
                let a = read_f32_le(bytes, cursor)?;
                cursor += 4;
                if !a.is_finite() {
                    return Err("Valeur transparency .hair non finie".into());
                }
                vals.push(a);
            }
            Some(vals)
        } else {
            None
        };

        let color = if has_color {
            let mut cols = Vec::with_capacity(points_usize);
            for _ in 0..points_usize {
                let r = read_f32_le(bytes, cursor)?;
                let g = read_f32_le(bytes, cursor + 4)?;
                let b = read_f32_le(bytes, cursor + 8)?;
                cursor += 12;
                if !r.is_finite() || !g.is_finite() || !b.is_finite() {
                    return Err("Valeur color .hair non finie".into());
                }
                cols.push([r, g, b]);
            }
            Some(cols)
        } else {
            None
        };

        Ok(Self {
            num_strands,
            default_segments,
            default_thickness,
            default_transparency,
            default_color,
            info,
            segments,
            points,
            thickness,
            transparency,
            color,
        })
    }

    /// Charge et valide un fichier `.hair` depuis le disque (natif).
    #[cfg(not(target_arch = "wasm32"))]
    pub fn from_hair_file(path: &Path) -> Result<Self, String> {
        let bytes = std::fs::read(path).map_err(|e| {
            format!(
                "Lecture du fichier .hair {} impossible : {e}",
                path.display()
            )
        })?;
        Self::from_hair_bytes(&bytes)
    }

    /// Sérialise le groom au format binaire standard Cem Yuksel `.hair`.
    pub fn to_hair_bytes(&self) -> Result<Vec<u8>, String> {
        let num_points = u32::try_from(self.points.len())
            .map_err(|_| "Trop de points pour l'en-tête .hair (u32)")?;
        let strands_usize = self.num_strands as usize;

        if let Some(segs) = &self.segments {
            if segs.len() != strands_usize {
                return Err(format!(
                    "Longueur segments ({}) != num_strands ({strands_usize})",
                    segs.len()
                ));
            }
            let sum: u64 = segs.iter().map(|&s| u64::from(s) + 1).sum();
            if sum != u64::from(num_points) {
                return Err(format!(
                    "Somme des segments ({sum}) != nombre de points ({num_points})"
                ));
            }
        } else {
            let expected = u64::from(self.num_strands) * (u64::from(self.default_segments) + 1);
            if expected != u64::from(num_points) {
                return Err(format!(
                    "num_strands * (default_segments + 1) = {expected} != nombre de points ({num_points})"
                ));
            }
        }

        if let Some(t) = &self.thickness
            && t.len() != self.points.len()
        {
            return Err("Longueur thickness != nombre de points".into());
        }
        if let Some(a) = &self.transparency
            && a.len() != self.points.len()
        {
            return Err("Longueur transparency != nombre de points".into());
        }
        if let Some(c) = &self.color
            && c.len() != self.points.len()
        {
            return Err("Longueur color != nombre de points".into());
        }

        let header = self.header();
        let total_size = HAIR_HEADER_SIZE
            + self.segments.as_ref().map_or(0, |s| s.len() * 2)
            + self.points.len() * 12
            + self.thickness.as_ref().map_or(0, |v| v.len() * 4)
            + self.transparency.as_ref().map_or(0, |v| v.len() * 4)
            + self.color.as_ref().map_or(0, |v| v.len() * 12);
        let mut out = Vec::with_capacity(total_size);

        out.extend_from_slice(&HAIR_MAGIC);
        out.extend_from_slice(&header.num_strands.to_le_bytes());
        out.extend_from_slice(&header.num_points.to_le_bytes());
        out.extend_from_slice(&header.flags.to_le_bytes());
        out.extend_from_slice(&header.default_segments.to_le_bytes());
        out.extend_from_slice(&header.default_thickness.to_le_bytes());
        out.extend_from_slice(&header.default_transparency.to_le_bytes());
        for c in header.default_color {
            out.extend_from_slice(&c.to_le_bytes());
        }
        out.extend_from_slice(&header.info);
        debug_assert_eq!(out.len(), HAIR_HEADER_SIZE);

        if let Some(segs) = &self.segments {
            for &s in segs {
                out.extend_from_slice(&s.to_le_bytes());
            }
        }
        for &p in &self.points {
            out.extend_from_slice(&p[0].to_le_bytes());
            out.extend_from_slice(&p[1].to_le_bytes());
            out.extend_from_slice(&p[2].to_le_bytes());
        }
        if let Some(thick) = &self.thickness {
            for &t in thick {
                out.extend_from_slice(&t.to_le_bytes());
            }
        }
        if let Some(transp) = &self.transparency {
            for &a in transp {
                out.extend_from_slice(&a.to_le_bytes());
            }
        }
        if let Some(cols) = &self.color {
            for &c in cols {
                out.extend_from_slice(&c[0].to_le_bytes());
                out.extend_from_slice(&c[1].to_le_bytes());
                out.extend_from_slice(&c[2].to_le_bytes());
            }
        }

        Ok(out)
    }

    /// Parcourt chaque mèche avec ses tranches de points, épaisseurs, transparences et couleurs.
    pub fn iter_strands(&self) -> impl Iterator<Item = StrandSlice<'_>> {
        let mut offset = 0usize;
        (0..self.num_strands as usize).filter_map(move |strand_index| {
            let segs = match &self.segments {
                Some(s) => usize::from(*s.get(strand_index)?),
                None => self.default_segments as usize,
            };
            let count = segs.checked_add(1)?;
            let end = offset.checked_add(count)?;
            if end > self.points.len() {
                return None;
            }
            let start = offset;
            offset = end;
            Some(StrandSlice {
                strand_index,
                points: &self.points[start..end],
                thickness: self.thickness.as_deref().map(|v| &v[start..end]),
                transparency: self.transparency.as_deref().map(|v| &v[start..end]),
                color: self.color.as_deref().map(|v| &v[start..end]),
            })
        })
    }

    /// Calcule la boîte englobante globale `(min, max)` de tous les points du groom.
    #[must_use]
    pub fn bounds(&self) -> Option<([f32; 3], [f32; 3])> {
        if self.points.is_empty() {
            return None;
        }
        let mut min_p = [f32::INFINITY; 3];
        let mut max_p = [f32::NEG_INFINITY; 3];
        for p in &self.points {
            for axis in 0..3 {
                min_p[axis] = min_p[axis].min(p[axis]);
                max_p[axis] = max_p[axis].max(p[axis]);
            }
        }
        Some((min_p, max_p))
    }

    /// Recale et aligne uniformément un groom `.hair` (en mm USC-HairSalon, cm ou mètres)
    /// sur la boîte englobante de la tête MetaHuman (`[head_min, head_max]`).
    ///
    /// Utilise le nuage de racines (scalp) pour déterminer l'échelle crânienne et le centrage
    /// afin que la longueur des mèches (carré court ou cheveux longs) reste fidèlement proportionnée.
    pub fn fit_to_head_bounds(&mut self, head_min: [f32; 3], head_max: [f32; 3]) {
        if self.points.is_empty() {
            return;
        }
        let head_w = (head_max[0] - head_min[0]).abs().max(1e-4);
        let head_h = (head_max[1] - head_min[1]).abs().max(1e-4);
        let head_d = (head_max[2] - head_min[2]).abs().max(1e-4);

        // 1. Collecte de la boîte englobante des racines (implantées sur le cuir chevelu).
        let mut root_min = [f32::INFINITY; 3];
        let mut root_max = [f32::NEG_INFINITY; 3];
        let mut root_count = 0usize;
        for strand in self.iter_strands() {
            if let Some(&root) = strand.points.first() {
                for a in 0..3 {
                    root_min[a] = root_min[a].min(root[a]);
                    root_max[a] = root_max[a].max(root[a]);
                }
                root_count += 1;
            }
        }
        let Some((all_min, all_max)) = self.bounds() else {
            return;
        };

        let root_dx = if root_count > 1 {
            (root_max[0] - root_min[0]).max(0.0)
        } else {
            0.0
        };
        let root_dz = if root_count > 1 {
            (root_max[2] - root_min[2]).max(0.0)
        } else {
            0.0
        };
        let all_dx = (all_max[0] - all_min[0]).max(0.0);
        let all_dy = (all_max[1] - all_min[1]).max(0.0);
        let all_dz = (all_max[2] - all_min[2]).max(0.0);

        // Référence horizontale du scalp (repli sur la boîte globale si groom dégénéré / mono-mèche).
        let src_span = if root_dx.max(root_dz) > 1e-4 {
            0.5 * (root_dx + root_dz).max(root_dx.max(root_dz) * 0.85)
        } else {
            all_dx.max(all_dz).max(all_dy).max(1e-4)
        };
        let target_skull_span = head_w.min(head_d * 1.12) * 1.02;
        let scale = (target_skull_span / src_span).clamp(1e-5, 1e5);

        let src_cx = if root_dx > 1e-4 {
            0.5 * (root_min[0] + root_max[0])
        } else {
            0.5 * (all_min[0] + all_max[0])
        };
        let src_cz = if root_dz > 1e-4 {
            0.5 * (root_min[2] + root_max[2])
        } else {
            0.5 * (all_min[2] + all_max[2])
        };
        let src_top_y = if root_count > 0 {
            root_max[1]
        } else {
            all_max[1]
        };

        let dst_cx = 0.5 * (head_min[0] + head_max[0]);
        let dst_cz = 0.5 * (head_min[2] + head_max[2]) - head_d * 0.04;
        let dst_top_y = head_max[1] + head_h * 0.015;

        for p in &mut self.points {
            p[0] = (p[0] - src_cx) * scale + dst_cx;
            p[1] = (p[1] - src_top_y) * scale + dst_top_y;
            p[2] = (p[2] - src_cz) * scale + dst_cz;
        }

        // Adapte les épaisseurs proportionnellement à l'échelle du scalp, bornées au réalisme optique.
        let min_thick = head_w * 0.0018;
        let max_thick = head_w * 0.018;
        self.default_thickness = (self.default_thickness * scale).clamp(min_thick, max_thick);
        if let Some(thick) = &mut self.thickness {
            for t in thick.iter_mut() {
                *t = (*t * scale).clamp(min_thick, max_thick);
            }
        }
    }

    /// Génère un groom procédural haute qualité de mèches 3D bouclées/ondulées ancrées sur le scalp
    /// (boucles hélicoïdales en mèches cohérentes + mèches folles frontales + variation par fibre),
    /// directement sérialisable en `.hair` et rendu par `StrandHairPipeline`.
    ///
    /// Chaque mèche comporte **12 nœuds** (11 segments), soit `120 000` sommets de fibres pour
    /// `10 000` mèches.
    #[must_use]
    pub fn demo_curly_waves(head_bounds: ([f32; 3], [f32; 3]), strand_count: usize) -> Self {
        const POINTS_PER_STRAND: usize = 12;
        const SEGMENTS_PER_STRAND: u32 = (POINTS_PER_STRAND - 1) as u32;
        const NUM_CLUMPS: usize = 72;

        let strands = strand_count.clamp(16, 100_000);
        let (head_min, head_max) = head_bounds;

        let cx = 0.5 * (head_min[0] + head_max[0]);
        let cz = 0.5 * (head_min[2] + head_max[2]);
        let rx = (0.5 * (head_max[0] - head_min[0])).abs().max(0.15);
        let ry = (0.5 * (head_max[1] - head_min[1])).abs().max(0.18);
        let rz = (0.5 * (head_max[2] - head_min[2])).abs().max(0.15);

        // Ellipsoïde crânien calé sur le haut de la tête (laisse le visage dégagé de face).
        let skull_center = [cx, head_max[1] - ry * 0.62, cz - rz * 0.09];
        let skull_r = [rx * 0.94, ry * 0.64, rz * 0.94];
        let part_x = cx + rx * 0.14;

        // Pré-génération des paramètres de mèches-guides (clumps) pour des boucles cohérentes.
        let mut clump_dirs = Vec::with_capacity(NUM_CLUMPS);
        let mut clump_freq = Vec::with_capacity(NUM_CLUMPS);
        let mut clump_phase = Vec::with_capacity(NUM_CLUMPS);
        let mut clump_amp = Vec::with_capacity(NUM_CLUMPS);
        let mut clump_len_mul = Vec::with_capacity(NUM_CLUMPS);
        for c in 0..NUM_CLUMPS {
            let u0 = hash_01(c as u32, 11);
            let u1 = hash_01(c as u32, 29);
            let u2 = hash_01(c as u32, 47);
            let u3 = hash_01(c as u32, 71);
            let u4 = hash_01(c as u32, 97);
            let phi = (u0 * 2.0 - 1.0) * core::f32::consts::PI;
            let elev_min = hairline_min_elevation(phi);
            let theta = elev_min + (core::f32::consts::FRAC_PI_2 - elev_min) * u1.powf(0.62);
            clump_dirs.push(spherical_dir(phi, theta));
            clump_freq.push(2.1 + u2 * 1.6);
            clump_phase.push(u3 * core::f32::consts::TAU);
            clump_amp.push(rx * (0.042 + u4 * 0.036));
            clump_len_mul.push(0.86 + hash_01(c as u32, 131) * 0.30);
        }

        let total_points = strands * POINTS_PER_STRAND;
        let mut points = Vec::with_capacity(total_points);
        let mut thickness = Vec::with_capacity(total_points);
        let mut transparency = Vec::with_capacity(total_points);
        let mut color = Vec::with_capacity(total_points);

        let base_thickness = rx * 0.0115;

        for s in 0..strands {
            let sid = s as u32;
            let r0 = hash_01(sid, 1);
            let r1 = hash_01(sid, 2);
            let r2 = hash_01(sid, 3);
            let r3 = hash_01(sid, 4);
            let r4 = hash_01(sid, 5);
            let r5 = hash_01(sid, 6);

            // 6 % de mèches folles frontales / tempes plus fines pour un contour organique.
            let is_frontal_wisp = r5 < 0.06;

            let (phi, theta) = if is_frontal_wisp {
                let sign = if r0 < 0.5 { -1.0 } else { 1.0 };
                let phi_w = sign * (0.38 + r1 * 0.92);
                let elev_min = hairline_min_elevation(phi_w);
                let theta_w = elev_min + r2 * 0.24;
                (phi_w, theta_w)
            } else {
                // Distribution quasi-uniforme sur la calotte (légèrement plus dense aux tempes et couronne).
                let phi_s = (r0 * 2.0 - 1.0) * core::f32::consts::PI;
                let elev_min = hairline_min_elevation(phi_s);
                let sin_min = elev_min.sin();
                let sin_t = sin_min + (1.0 - sin_min) * (0.18 + 0.82 * r1);
                let theta_s = sin_t.clamp(-0.98, 0.999).asin();
                (phi_s, theta_s)
            };

            let dir = spherical_dir(phi, theta);
            let root = [
                skull_center[0] + dir[0] * skull_r[0],
                skull_center[1] + dir[1] * skull_r[1],
                skull_center[2] + dir[2] * skull_r[2],
            ];

            // Associe la fibre au clump le plus proche sur la sphère pour former de vraies boucles 3D.
            let mut best_clump = 0usize;
            let mut best_dot = -2.0_f32;
            for (ci, cdir) in clump_dirs.iter().enumerate() {
                let d = dir[0] * cdir[0] + dir[1] * cdir[1] + dir[2] * cdir[2];
                if d > best_dot {
                    best_dot = d;
                    best_clump = ci;
                }
            }

            let freq = clump_freq[best_clump] * (0.90 + r2 * 0.22);
            let phase = clump_phase[best_clump] + (r3 - 0.5) * 0.85;
            let curl_amp = clump_amp[best_clump]
                * if is_frontal_wisp {
                    0.75
                } else {
                    0.70 + r4 * 0.65
                };

            // Longueur adaptée par région : encadrement souple devant, volume cascade côtés et nuque.
            let front_factor = phi.cos().max(0.0); // 1 devant (+Z), 0 sur les côtés/arrière
            let region_len = if is_frontal_wisp {
                ry * (0.48 + r3 * 0.42)
            } else {
                let base_len = ry * (1.72 - 0.52 * front_factor);
                base_len * clump_len_mul[best_clump] * (0.88 + r4 * 0.24)
            };

            // Direction de raie : les cheveux au-dessus de la raie tombent vers le côté correspondant.
            let side_sign = if root[0] >= part_x { 1.0_f32 } else { -1.0_f32 };
            let out_lift = rx * (0.14 + 0.12 * theta.sin().max(0.0));

            // Variation chromatique subtile par fibre (chaleur / luminosité mélanique).
            let tone_shift = (r2 - 0.5) * 0.16;
            let warmth = (r3 - 0.5) * 0.10;
            let fiber_color = [
                (0.34 + tone_shift + warmth).clamp(0.08, 0.92),
                (0.22 + tone_shift * 0.85).clamp(0.05, 0.86),
                (0.14 + tone_shift * 0.70 - warmth * 0.5).clamp(0.03, 0.80),
            ];
            let fiber_thick = base_thickness
                * if is_frontal_wisp {
                    0.68
                } else {
                    0.78 + r4 * 0.48
                };

            // Normale locale de la calotte à la racine.
            let root_normal = normalize3([
                dir[0] / skull_r[0],
                dir[1] / skull_r[1],
                dir[2] / skull_r[2],
            ]);
            // Repère tangentiel orthogonal pour l'hélice de boucle.
            let radial_xz = normalize3([dir[0] + side_sign * 0.35, 0.0, dir[2] - 0.15]);
            let tangent_xz = [-radial_xz[2], 0.0, radial_xz[0]];

            let mut prev = root;
            for k in 0..POINTS_PER_STRAND {
                let t = k as f32 / SEGMENTS_PER_STRAND as f32;
                let mut p = if k == 0 {
                    root
                } else {
                    // Soulèvement initial à la racine (volume coiffé), puis chute fluide gravitaire.
                    let lift = (1.0 - (-t * 5.0).exp()) * out_lift * (1.0 - 0.35 * t);
                    let side_drape =
                        side_sign * rx * 0.36 * t.powf(0.85) * (0.4 + 0.6 * front_factor);
                    let back_drape = -rz * 0.24 * t * (0.35 + 0.65 * front_factor);
                    let drop_y = region_len * t.powf(1.08);

                    // Boucle hélicoïdale 3D progressive de la racine vers la pointe.
                    let curl_env = smoothstep(0.10, 0.80, t);
                    let angle = phase + t * freq * core::f32::consts::TAU;
                    let helix_r = curl_amp * curl_env;
                    let hx = radial_xz[0] * angle.cos() + tangent_xz[0] * angle.sin();
                    let hz = radial_xz[2] * angle.cos() + tangent_xz[2] * angle.sin();
                    let hy = (angle * 0.5).sin() * helix_r * 0.35;

                    let mut cand = [
                        root[0] + root_normal[0] * lift + side_drape + hx * helix_r,
                        root[1] + root_normal[1] * lift * 0.55 - drop_y + hy,
                        root[2] + root_normal[2] * lift + back_drape + hz * helix_r,
                    ];

                    // Évitement de la boîte crânienne + visage : repousse doucement hors de l'ellipsoïde.
                    cand = push_outside_head(cand, skull_center, skull_r, rx, ry, rz, side_sign);
                    // Lissage léger de continuité pour éviter tout pli brusque après collision.
                    let blended = [
                        prev[0] + (cand[0] - prev[0]).clamp(-rx * 0.55, rx * 0.55),
                        cand[1],
                        prev[2] + (cand[2] - prev[2]).clamp(-rz * 0.55, rz * 0.55),
                    ];
                    prev = blended;
                    blended
                };

                // Léger recul des racines très basses devant pour ne pas traverser le front.
                if k == 0 {
                    p[0] += root_normal[0] * (rx * 0.012);
                    p[1] += root_normal[1] * (ry * 0.012);
                    p[2] += root_normal[2] * (rz * 0.012);
                    prev = p;
                }

                let tip_taper = 1.0 - 0.68 * smoothstep(0.50, 1.0, t);
                let tip_transp = if is_frontal_wisp {
                    0.18 + 0.35 * t
                } else {
                    0.04 + 0.16 * smoothstep(0.75, 1.0, t)
                };

                points.push(p);
                thickness.push(fiber_thick * tip_taper);
                transparency.push(tip_transp);
                color.push(fiber_color);
            }
        }

        Self {
            num_strands: strands as u32,
            default_segments: SEGMENTS_PER_STRAND,
            default_thickness: base_thickness,
            default_transparency: 0.08,
            default_color: [0.34, 0.22, 0.14],
            info: HairHeader::encode_info("Makeup Lab 3D SAFE-Hair Demo Curly Waves"),
            segments: None,
            points,
            thickness: Some(thickness),
            transparency: Some(transparency),
            color: Some(color),
        }
    }
}

/// Élévation minimale de la ligne d'implantation capillaire selon l'azimut `phi` (`0` = front `+Z`).
fn hairline_min_elevation(phi: f32) -> f32 {
    let a = phi.abs();
    if a < 0.72 {
        // Front dégagé au-dessus des sourcils
        0.48 - 0.18 * (a / 0.72)
    } else if a < 1.65 {
        // Tempes descendant progressivement devant les oreilles
        let u = (a - 0.72) / (1.65 - 0.72);
        0.30 - 0.34 * u
    } else {
        // Arrière du crâne jusqu'à la nuque
        let u = ((a - 1.65) / (core::f32::consts::PI - 1.65)).clamp(0.0, 1.0);
        -0.04 - 0.28 * u
    }
}

fn spherical_dir(phi: f32, theta: f32) -> [f32; 3] {
    let cos_t = theta.cos();
    [cos_t * phi.sin(), theta.sin(), cos_t * phi.cos()]
}

/// Repousse un nœud de mèche en dehors de l'ellipsoïde crânien et de la colonne faciale frontale.
fn push_outside_head(
    mut p: [f32; 3],
    skull_center: [f32; 3],
    skull_r: [f32; 3],
    rx: f32,
    ry: f32,
    rz: f32,
    side_sign: f32,
) -> [f32; 3] {
    // 1. Ellipsoïde crânien (marge 4 % pour ne pas pénétrer le scalp).
    let margin = 1.04;
    let dx = (p[0] - skull_center[0]) / (skull_r[0] * margin);
    let dy = (p[1] - skull_center[1]) / (skull_r[1] * margin);
    let dz = (p[2] - skull_center[2]) / (skull_r[2] * margin);
    let d2 = dx * dx + dy * dy + dz * dz;
    if d2 < 1.0 && d2 > 1e-6 {
        let inv = 1.0 / d2.sqrt();
        p[0] = skull_center[0] + dx * inv * skull_r[0] * margin;
        p[1] = skull_center[1] + dy * inv * skull_r[1] * margin;
        p[2] = skull_center[2] + dz * inv * skull_r[2] * margin;
    }

    // 2. Dégagement de la zone faciale (yeux, nez, joues, bouche) : si la mèche descend devant,
    //    l'écarter latéralement pour encadrer le visage.
    let face_y_min = skull_center[1] - ry * 1.15;
    let face_y_max = skull_center[1] + ry * 0.22;
    if p[1] >= face_y_min && p[1] <= face_y_max && p[2] > skull_center[2] + rz * 0.12 {
        let half_face_w = rx * 0.86;
        let rel_x = p[0] - skull_center[0];
        if rel_x.abs() < half_face_w {
            let dir = if rel_x.abs() > 1e-3 {
                rel_x.signum()
            } else {
                side_sign
            };
            p[0] = skull_center[0] + dir * half_face_w;
        }
    }
    p
}

fn hash_01(index: u32, salt: u32) -> f32 {
    let mut x = index.wrapping_mul(0x9e37_79b9) ^ salt.wrapping_mul(0x85eb_ca6b);
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    (x as f32) / (u32::MAX as f32)
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if len <= 1e-8 {
        [0.0, 1.0, 0.0]
    } else {
        [v[0] / len, v[1] / len, v[2] / len]
    }
}

fn read_u16_le(bytes: &[u8], offset: usize) -> Result<u16, String> {
    let slice = bytes
        .get(offset..offset + 2)
        .ok_or("Lecture u16 hors limites dans .hair")?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Result<u32, String> {
    let slice = bytes
        .get(offset..offset + 4)
        .ok_or("Lecture u32 hors limites dans .hair")?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_f32_le(bytes: &[u8], offset: usize) -> Result<f32, String> {
    let slice = bytes
        .get(offset..offset + 4)
        .ok_or("Lecture f32 hors limites dans .hair")?;
    Ok(f32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}
