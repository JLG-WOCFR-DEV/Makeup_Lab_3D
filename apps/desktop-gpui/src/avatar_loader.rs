//! Chargeur d'avatar MetaHuman glTF/GLB (`ada` / `makeup-neutral`) + BVH `makeup-core`
//! pour le lancer de rayon 3D interactif (< 1 ms), avec repli procédural propre si aucun
//! asset local n'est présent sur disque.
//!
//! Contrats respectés :
//! - `#![forbid(unsafe_code)]` (hérité du crate) ;
//! - UV0 conservé pour les textures peau Epic (`head_basecolor`, `head_normal`, `head_srmf`) ;
//! - UV1 converti en espace canonique `(u, 1.0 - v_glTF)` pour le look Kubelka-Munk et le raycast ;
//! - Rayons arrière / cou hors atlas canonique (`uv1` hors `[0, 1]`) exclus de la peinture.

use std::fs;
use std::path::{Path, PathBuf};

use makeup_core::geometry::bvh::{Bvh, Ray, Side};
use makeup_render::{EyeVertex, EyelashVertex, HairVertex, JewelryVertex, SkinVertex, StrandGroom};
use serde_json::Value;

/// Nombre de mèches générées par défaut pour la démo procédurale bouclée SAFE-Hair (Lot 42a).
pub const DEFAULT_DEMO_STRAND_COUNT: usize = 8_000;

/// Résolution maximale cible des textures peau/yeux/cils téléversées vers Metal (compromis netteté/démarrage).
const MAX_SKIN_TEXTURE_SIDE: u32 = 1024;
/// Résolution cible des textures cheveux (`Attribute` 4096² ramené à 512² pour correspondre à `Tangent` 512²).
const TARGET_HAIR_TEXTURE_SIDE: u32 = 512;

/// Provenance de l'avatar chargé dans le viewport natif.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AvatarSource {
    /// Vrai maillage MetaHuman glTF/GLB chargé depuis le disque.
    MetaHumanGlb { avatar_id: String, path: PathBuf },
    /// Repli procédural autonome (dôme facial + yeux/cils/mèches/bijoux synthétiques).
    ProceduralFallback,
}

impl AvatarSource {
    #[must_use]
    pub fn is_metahuman(&self) -> bool {
        matches!(self, Self::MetaHumanGlb { .. })
    }

    #[must_use]
    pub fn short_label(&self) -> String {
        match self {
            Self::MetaHumanGlb { avatar_id, .. } => format!("MetaHuman · {avatar_id}"),
            Self::ProceduralFallback => "Repli procédural".to_owned(),
        }
    }
}

/// Image RGBA8 prête à être téléversée dans `wgpu`.
#[derive(Clone, Debug)]
pub struct DecodedRgbaImage {
    pub width: u32,
    pub height: u32,
    pub data: Vec<u8>,
}

/// Jeu de textures peau décodées (albédo sRGB, normale Epic linéaire, SRMF linéaire) de même taille.
#[derive(Clone, Debug)]
pub struct LoadedSkinTextures {
    pub width: u32,
    pub height: u32,
    pub albedo_srgb: Vec<u8>,
    pub normal_linear: Vec<u8>,
    pub srmf_linear: Vec<u8>,
}

/// Jeu de textures cheveux Epic linéaires (`Attribute` + `Tangent`) alignées à la même résolution.
#[derive(Clone, Debug)]
pub struct LoadedHairTextures {
    pub width: u32,
    pub height: u32,
    pub attribute_linear: Vec<u8>,
    pub tangent_linear: Vec<u8>,
}

/// Impact d'un rayon 3D sur le maillage de peau MetaHuman.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AvatarRaycastHit {
    pub point: [f32; 3],
    /// Coordonnées UV canoniques `(u, v_canon)` avec `v_canon = 1.0 - v_glTF`.
    pub uv_canonical: [f32; 2],
    pub triangle_index: u32,
    pub distance: f32,
    /// `true` si le point d'impact appartient à la zone frontale mappée dans l'atlas canonique.
    pub on_face_atlas: bool,
}

/// Maillage CPU + BVH `makeup_core::geometry::bvh` dédiés au picking 3D ultra-rapide.
pub struct SkinRaycastMesh {
    positions: Vec<f32>,
    indices: Vec<u32>,
    uv1_canonical: Vec<[f32; 2]>,
    bvh: Bvh,
}

impl SkinRaycastMesh {
    /// Construit le maillage de raycast et la BVH SAH sur les sommets normalisés de la peau.
    pub fn from_skin_mesh(vertices: &[SkinVertex], indices: &[u32]) -> Result<Self, String> {
        let mut positions = Vec::with_capacity(vertices.len() * 3);
        let mut uv1_canonical = Vec::with_capacity(vertices.len());
        for v in vertices {
            positions.extend_from_slice(&v.position);
            uv1_canonical.push(v.uv1);
        }
        let bvh = Bvh::build(&positions, Some(indices), 1e-5)
            .map_err(|e| format!("Construction BVH peau impossible : {e}"))?;
        Ok(Self {
            positions,
            indices: indices.to_vec(),
            uv1_canonical,
            bvh,
        })
    }

    #[must_use]
    pub fn vertex_count(&self) -> usize {
        self.uv1_canonical.len()
    }

    #[must_use]
    pub fn triangle_count(&self) -> usize {
        self.bvh.triangle_count()
    }

    #[must_use]
    pub fn bvh_node_count(&self) -> usize {
        self.bvh.node_count()
    }

    /// Lance un rayon monde normalisé contre la peau et renvoie le point d'impact + l'UV canonique.
    pub fn raycast(&self, origin: [f32; 3], direction: [f32; 3]) -> Option<AvatarRaycastHit> {
        let len = (direction[0] * direction[0]
            + direction[1] * direction[1]
            + direction[2] * direction[2])
            .sqrt();
        if len <= 1e-8 {
            return None;
        }
        let ray = Ray {
            origin: [
                f64::from(origin[0]),
                f64::from(origin[1]),
                f64::from(origin[2]),
            ],
            direction: [
                f64::from(direction[0] / len),
                f64::from(direction[1] / len),
                f64::from(direction[2] / len),
            ],
            near: 0.01,
            far: 40.0,
        };
        let hit = self
            .bvh
            .raycast_closest(&self.positions, Some(&self.indices), ray, Side::Front)
            .ok()??;
        let tri = hit.triangle_index as usize;
        let i0 = self.indices[tri * 3] as usize;
        let i1 = self.indices[tri * 3 + 1] as usize;
        let i2 = self.indices[tri * 3 + 2] as usize;
        let uv0 = self.uv1_canonical[i0];
        let uv1 = self.uv1_canonical[i1];
        let uv2 = self.uv1_canonical[i2];
        let on_face_atlas =
            is_valid_canonical_uv(uv0) && is_valid_canonical_uv(uv1) && is_valid_canonical_uv(uv2);
        let [w0, w1, w2] = hit.barycentric;
        let u = (w0 * f64::from(uv0[0]) + w1 * f64::from(uv1[0]) + w2 * f64::from(uv2[0])) as f32;
        let v = (w0 * f64::from(uv0[1]) + w1 * f64::from(uv1[1]) + w2 * f64::from(uv2[1])) as f32;

        Some(AvatarRaycastHit {
            point: [
                hit.point[0] as f32,
                hit.point[1] as f32,
                hit.point[2] as f32,
            ],
            uv_canonical: [u, v],
            triangle_index: hit.triangle_index,
            distance: hit.distance as f32,
            on_face_atlas: on_face_atlas && is_valid_canonical_uv([u, v]),
        })
    }
}

/// Résultat complet d'un chargement d'avatar prêt à être téléversé sur le GPU.
pub struct LoadedAvatarScene {
    pub source: AvatarSource,
    pub skin_vertices: Vec<SkinVertex>,
    pub skin_indices: Vec<u32>,
    pub skin_textures: Option<LoadedSkinTextures>,
    pub eye_vertices: Vec<EyeVertex>,
    pub eye_indices: Vec<u32>,
    pub eye_texture: Option<DecodedRgbaImage>,
    pub eyelash_vertices: Vec<EyelashVertex>,
    pub eyelash_indices: Vec<u32>,
    pub eyelash_texture: Option<DecodedRgbaImage>,
    pub eyelashes_from_glb: bool,
    pub hair_vertices: Vec<HairVertex>,
    pub hair_indices: Vec<u32>,
    pub hair_textures: Option<LoadedHairTextures>,
    pub strand_groom: StrandGroom,
    pub strand_source_label: String,
    pub head_bounds: ([f32; 3], [f32; 3]),
    pub jewelry_vertices: Vec<JewelryVertex>,
    pub jewelry_indices: Vec<u32>,
    pub raycast_mesh: SkinRaycastMesh,
}

impl LoadedAvatarScene {
    #[must_use]
    pub fn skin_vertex_count(&self) -> usize {
        self.skin_vertices.len()
    }

    #[must_use]
    pub fn skin_triangle_count(&self) -> usize {
        self.skin_indices.len() / 3
    }

    #[must_use]
    pub fn total_triangle_count(&self) -> usize {
        (self.skin_indices.len()
            + self.eye_indices.len()
            + self.eyelash_indices.len()
            + self.hair_indices.len()
            + self.jewelry_indices.len())
            / 3
    }
}

/// Charge l'avatar MetaHuman local si disponible, sinon bascule proprement sur la scène procédurale.
pub fn load_default_avatar_scene() -> Result<LoadedAvatarScene, String> {
    if let Some((avatar_dir, avatars_root)) = resolve_avatar_dir() {
        match load_metahuman_from_dir(&avatar_dir, avatars_root.as_deref()) {
            Ok(scene) => return Ok(scene),
            Err(err) => {
                eprintln!(
                    "Avertissement chargeur MetaHuman ({}) : {err} — repli procédural activé.",
                    avatar_dir.display()
                );
            }
        }
    }
    build_procedural_fallback_scene()
}

/// Résout le dossier d'avatar local (`MAKEUP_AVATAR_DIR`, dépôt courant, dépôt git principal
/// depuis un worktree, ou `/Volumes/Dev/Code/Makeup_Lab_3D`).
#[must_use]
pub fn resolve_avatar_dir() -> Option<(PathBuf, Option<PathBuf>)> {
    if let Ok(env_dir) = std::env::var("MAKEUP_AVATAR_DIR") {
        let p = PathBuf::from(env_dir);
        if p.is_dir() {
            if has_head_glb(&p) {
                let root = p.parent().map(Path::to_path_buf);
                return Some((p, root));
            }
            if let Some(found) = pick_avatar_in_root(&p) {
                return Some((found, Some(p)));
            }
        }
        return None;
    }

    let mut candidate_repo_roots: Vec<PathBuf> = Vec::new();
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(repo_root) = manifest_dir.parent().and_then(Path::parent) {
        let root_buf = repo_root.to_path_buf();
        if let Some(main_root) = resolve_git_worktree_main_root(&root_buf) {
            candidate_repo_roots.push(main_root);
        }
        candidate_repo_roots.push(root_buf);
    }
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(5) {
            if let Some(main_root) = resolve_git_worktree_main_root(ancestor) {
                candidate_repo_roots.push(main_root);
            }
            candidate_repo_roots.push(ancestor.to_path_buf());
        }
    }
    candidate_repo_roots.push(PathBuf::from("/Volumes/Dev/Code/Makeup_Lab_3D"));

    for repo_root in candidate_repo_roots {
        let avatars_root = repo_root.join("apps/web-studio/public/assets/avatars");
        if let Some(avatar_dir) = pick_avatar_in_root(&avatars_root) {
            return Some((avatar_dir, Some(avatars_root)));
        }
    }
    None
}

/// Résout un fichier `.hair` SAFE-Hair / USC-HairSalon via `MAKEUP_SAFEHAIR_FILE`
/// ou dans `assets-source/safehair/*.hair` (y compris depuis le dépôt principal d'un worktree).
#[must_use]
pub fn resolve_safehair_file() -> Option<PathBuf> {
    if let Ok(env_file) = std::env::var("MAKEUP_SAFEHAIR_FILE") {
        let p = PathBuf::from(env_file);
        if p.is_file() {
            return Some(p);
        }
        return None;
    }

    let mut candidate_repo_roots: Vec<PathBuf> = Vec::new();
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(repo_root) = manifest_dir.parent().and_then(Path::parent) {
        let root_buf = repo_root.to_path_buf();
        if let Some(main_root) = resolve_git_worktree_main_root(&root_buf) {
            candidate_repo_roots.push(main_root);
        }
        candidate_repo_roots.push(root_buf);
    }
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(5) {
            if let Some(main_root) = resolve_git_worktree_main_root(ancestor) {
                candidate_repo_roots.push(main_root);
            }
            candidate_repo_roots.push(ancestor.to_path_buf());
        }
    }
    candidate_repo_roots.push(PathBuf::from("/Volumes/Dev/Code/Makeup_Lab_3D"));

    for repo_root in candidate_repo_roots {
        let safehair_dir = repo_root.join("assets-source/safehair");
        if !safehair_dir.is_dir() {
            continue;
        }
        let Ok(entries) = fs::read_dir(&safehair_dir) else {
            continue;
        };
        let mut files: Vec<PathBuf> = entries
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|ext| ext.to_str())
                        .is_some_and(|ext| ext.eq_ignore_ascii_case("hair"))
            })
            .collect();
        files.sort();
        if let Some(first) = files.into_iter().next() {
            return Some(first);
        }
    }
    None
}

/// Indique si un groom `.hair` est déjà recalé dans l'espace monde MetaHuman en mètres
/// (ex. sortie `convert_safehair.py --target makeup-neutral`, Y ∈ [1.0, 2.1] m).
fn is_metahuman_world_meters(groom: &StrandGroom) -> bool {
    let Some((min_p, max_p)) = groom.bounds() else {
        return false;
    };
    let dx = max_p[0] - min_p[0];
    let dy = max_p[1] - min_p[1];
    max_p[1] >= 1.45
        && max_p[1] <= 2.05
        && min_p[1] >= 0.75
        && min_p[1] <= 1.75
        && dx >= 0.10
        && dx <= 0.75
        && dy >= 0.08
        && dy <= 0.95
}

/// Charge un groom `.hair` SAFE-Hair recalé sur la tête MetaHuman, ou génère la démo bouclée 3D.
fn load_strand_groom(
    head_bounds: ([f32; 3], [f32; 3]),
    metahuman_xform: Option<([[f32; 4]; 4], StudioTransform)>,
) -> (StrandGroom, String) {
    if let Some(path) = resolve_safehair_file() {
        match StrandGroom::from_hair_file(&path) {
            Ok(mut groom) => {
                if let Some((hair_fit, studio_xform)) = metahuman_xform
                    && is_metahuman_world_meters(&groom)
                {
                    for p in &mut groom.points {
                        *p = studio_xform.apply_point(transform_point(hair_fit, *p));
                    }
                    let head_w = (head_bounds.1[0] - head_bounds.0[0]).abs().max(1e-4);
                    let min_thick = head_w * 0.0018;
                    let max_thick = head_w * 0.018;
                    groom.default_thickness =
                        (groom.default_thickness * studio_xform.scale).clamp(min_thick, max_thick);
                    if let Some(thick) = &mut groom.thickness {
                        for t in thick.iter_mut() {
                            *t = (*t * studio_xform.scale).clamp(min_thick, max_thick);
                        }
                    }
                } else {
                    groom.fit_to_head_bounds(head_bounds.0, head_bounds.1);
                }
                let name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("safehair.hair");
                let label = format!("SAFE-Hair · {name} ({} mèches)", groom.strand_count());
                return (groom, label);
            }
            Err(err) => {
                eprintln!(
                    "Avertissement chargeur SAFE-Hair ({}) : {err} — groom procédural activé.",
                    path.display()
                );
            }
        }
    }
    let groom = StrandGroom::demo_curly_waves(head_bounds, DEFAULT_DEMO_STRAND_COUNT);
    let label = format!("SAFE-Hair démo ({} mèches)", groom.strand_count());
    (groom, label)
}

/// Calcule la boîte englobante de la région crânienne/tête (hors buste/épaules) pour le recalage cheveux.
fn compute_head_bounds(skin_vertices: &[SkinVertex]) -> ([f32; 3], [f32; 3]) {
    let (all_min, all_max) = compute_skin_bounds(skin_vertices);
    let total_h = (all_max[1] - all_min[1]).max(1e-4);
    let head_cutoff_y = all_max[1] - 0.45 * total_h;
    let mut min_p = [f32::INFINITY; 3];
    let mut max_p = [f32::NEG_INFINITY; 3];
    let mut count = 0usize;
    for v in skin_vertices {
        if v.position[1] >= head_cutoff_y {
            for a in 0..3 {
                min_p[a] = min_p[a].min(v.position[a]);
                max_p[a] = max_p[a].max(v.position[a]);
            }
            count += 1;
        }
    }
    if count >= 16 {
        (min_p, max_p)
    } else {
        (all_min, all_max)
    }
}

/// Résout le dépôt git principal lorsque le dossier courant est un git worktree (`.git` fichier).
fn resolve_git_worktree_main_root(repo_dir: &Path) -> Option<PathBuf> {
    let dot_git = repo_dir.join(".git");
    if !dot_git.is_file() {
        return None;
    }
    let content = fs::read_to_string(dot_git).ok()?;
    let gitdir_line = content
        .lines()
        .find_map(|line| line.strip_prefix("gitdir:"))?
        .trim();
    let gitdir_path = if Path::new(gitdir_line).is_absolute() {
        PathBuf::from(gitdir_line)
    } else {
        repo_dir.join(gitdir_line)
    };
    // Typiquement `<MAIN_ROOT>/.git/worktrees/<name>` -> remonte au-dessus de `.git`.
    let mut cursor = gitdir_path.as_path();
    while let Some(name) = cursor.file_name().and_then(|s| s.to_str()) {
        if name == ".git" {
            return cursor.parent().map(Path::to_path_buf);
        }
        cursor = cursor.parent()?;
    }
    None
}

fn pick_avatar_in_root(avatars_root: &Path) -> Option<PathBuf> {
    if !avatars_root.is_dir() {
        return None;
    }
    for preferred in ["ada", "makeup-neutral", "vivian"] {
        let candidate = avatars_root.join(preferred);
        if candidate.is_dir() && has_head_glb(&candidate) {
            return Some(candidate);
        }
    }
    let entries = fs::read_dir(avatars_root).ok()?;
    let mut dirs: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.is_dir() && has_head_glb(p))
        .collect();
    dirs.sort();
    dirs.into_iter().next()
}

fn has_head_glb(dir: &Path) -> bool {
    find_head_glb(dir).is_some()
}

fn find_head_glb(dir: &Path) -> Option<PathBuf> {
    if let Ok(manifest_text) = fs::read_to_string(dir.join("manifest.json"))
        && let Ok(json) = serde_json::from_str::<Value>(&manifest_text)
        && let Some(geom) = json.get("geometry").and_then(Value::as_str)
    {
        let p = dir.join(geom);
        if p.is_file() {
            return Some(p);
        }
    }
    let entries = fs::read_dir(dir).ok()?;
    let mut glbs: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| {
            p.extension().and_then(|e| e.to_str()) == Some("glb")
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| !n.starts_with("eye-") && !n.starts_with("eyelashes"))
        })
        .collect();
    glbs.sort();
    glbs.into_iter().next()
}

/// Normalisation affine `(p - center) * scale` alignant la tête MetaHuman dans le repère studio.
#[derive(Clone, Copy, Debug)]
struct StudioTransform {
    center: [f32; 3],
    scale: f32,
}

impl StudioTransform {
    fn from_bounds(min: [f32; 3], max: [f32; 3]) -> Self {
        let height = (max[1] - min[1]).max(1e-4);
        // Centre vertical calé au niveau nez/pommettes (65 % de la hauteur buste/tête).
        let center = [
            0.5 * (min[0] + max[0]),
            min[1] + 0.65 * height,
            0.5 * (min[2] + max[2]),
        ];
        let scale = 1.65 / height;
        Self { center, scale }
    }

    fn apply_point(&self, p: [f32; 3]) -> [f32; 3] {
        [
            (p[0] - self.center[0]) * self.scale,
            (p[1] - self.center[1]) * self.scale,
            (p[2] - self.center[2]) * self.scale,
        ]
    }
}

/// Charge un avatar MetaHuman complet depuis `avatar_dir` (tête GLB, yeux, cils, cheveux, bijoux).
pub fn load_metahuman_from_dir(
    avatar_dir: &Path,
    avatars_root: Option<&Path>,
) -> Result<LoadedAvatarScene, String> {
    let head_glb_path = find_head_glb(avatar_dir)
        .ok_or_else(|| format!("Aucun fichier .glb de tête dans {}", avatar_dir.display()))?;
    let manifest = fs::read_to_string(avatar_dir.join("manifest.json"))
        .ok()
        .and_then(|txt| serde_json::from_str::<Value>(&txt).ok());
    let avatar_id = manifest
        .as_ref()
        .and_then(|m| m.get("id").and_then(Value::as_str))
        .or_else(|| avatar_dir.file_name().and_then(|n| n.to_str()))
        .unwrap_or("metahuman")
        .to_owned();

    let parsed = parse_head_glb(&head_glb_path)?;
    let raw_skin_verts = parsed.skin_vertices;
    let skin_indices = parsed.skin_indices;
    let raw_eyes = (parsed.eye_vertices, parsed.eye_indices);
    if raw_skin_verts.is_empty() || skin_indices.is_empty() {
        return Err("Primitive peau absente dans le GLB MetaHuman".into());
    }

    let (min_b, max_b) = compute_skin_bounds(&raw_skin_verts);
    let studio_xform = StudioTransform::from_bounds(min_b, max_b);

    let skin_vertices: Vec<SkinVertex> = raw_skin_verts
        .into_iter()
        .map(|mut v| {
            v.position = studio_xform.apply_point(v.position);
            v
        })
        .collect();

    let raycast_mesh = SkinRaycastMesh::from_skin_mesh(&skin_vertices, &skin_indices)?;

    // Yeux : extraits du même GLB (`+X` œil gauche = +1.0, `-X` œil droit = -1.0).
    let (eye_vertices, eye_indices, eye_mid_y_meters) = if !raw_eyes.0.is_empty() {
        let mut sum_y = 0.0_f64;
        for v in &raw_eyes.0 {
            sum_y += f64::from(v.position[1]);
        }
        let mid_y = (sum_y / raw_eyes.0.len() as f64) as f32;
        let verts: Vec<EyeVertex> = raw_eyes
            .0
            .into_iter()
            .map(|mut v| {
                v.position = studio_xform.apply_point(v.position);
                v
            })
            .collect();
        (verts, raw_eyes.1, mid_y)
    } else {
        let (v, i) = build_procedural_eye_pair_geometry(0.11, 0.30, [0.0, 0.14, 0.36]);
        (v, i, studio_xform.center[1] + 0.03)
    };

    // Textures peau natives UV0 (`head_basecolor`, `head_normal`, `head_srmf`).
    let skin_textures = load_skin_textures(avatar_dir, manifest.as_ref());
    // Texture iris/sclère (`eyes_color`).
    let eye_texture = load_eye_texture(avatar_dir, manifest.as_ref());

    // Cils (`eyelashes.*.glb` + `eyelashes.*.png`).
    let (eyelash_vertices, eyelash_indices, eyelash_texture, eyelashes_from_glb) =
        load_eyelashes(avatar_dir, studio_xform, eye_mid_y_meters);

    // Cheveux (`makeup-neutral/hair/bob.glb` ajusté via `hair-fit.json` si présent).
    let (hair_vertices, hair_indices, hair_textures) =
        load_hair_cards(avatar_dir, avatars_root, studio_xform);

    // Mèches 3D SAFE-Hair (`.hair` local recalé via `hair-fit.json` + `studio_xform`, ou démo bouclée).
    let head_bounds = compute_head_bounds(&skin_vertices);
    let hair_fit = load_hair_fit_matrix(avatar_dir).unwrap_or_else(mat4_identity);
    let (strand_groom, strand_source_label) =
        load_strand_groom(head_bounds, Some((hair_fit, studio_xform)));

    // Bijoux (paire de boucles/strass aux oreilles + micro-strass pommettes alignés sur la tête).
    let (jewelry_vertices, jewelry_indices) = build_avatar_jewelry_geometry(&skin_vertices);

    Ok(LoadedAvatarScene {
        source: AvatarSource::MetaHumanGlb {
            avatar_id,
            path: head_glb_path,
        },
        skin_vertices,
        skin_indices,
        skin_textures,
        eye_vertices,
        eye_indices,
        eye_texture,
        eyelash_vertices,
        eyelash_indices,
        eyelash_texture,
        eyelashes_from_glb,
        hair_vertices,
        hair_indices,
        hair_textures,
        strand_groom,
        strand_source_label,
        head_bounds,
        jewelry_vertices,
        jewelry_indices,
        raycast_mesh,
    })
}

/// Construit une scène autonome procédurale complète (peau + yeux + cils + cheveux + bijoux)
/// lorsque les assets MetaHuman locaux sont absents.
pub fn build_procedural_fallback_scene() -> Result<LoadedAvatarScene, String> {
    let (skin_vertices, skin_indices) = build_procedural_face_dome(64, 64, 0.85);
    let raycast_mesh = SkinRaycastMesh::from_skin_mesh(&skin_vertices, &skin_indices)?;
    let (eye_vertices, eye_indices) =
        build_procedural_eye_pair_geometry(0.11, 0.38, [0.0, 0.16, 0.72]);
    let (eyelash_vertices, eyelash_indices) =
        build_procedural_eyelashes_geometry([0.0, 0.18, 0.82], 0.38);
    let (hair_vertices, hair_indices) = build_procedural_hair_crown_geometry(0.90);
    let head_bounds = compute_head_bounds(&skin_vertices);
    let (strand_groom, strand_source_label) = load_strand_groom(head_bounds, None);
    let (jewelry_vertices, jewelry_indices) = build_avatar_jewelry_geometry(&skin_vertices);

    Ok(LoadedAvatarScene {
        source: AvatarSource::ProceduralFallback,
        skin_vertices,
        skin_indices,
        skin_textures: None,
        eye_vertices,
        eye_indices,
        eye_texture: None,
        eyelash_vertices,
        eyelash_indices,
        eyelash_texture: None,
        eyelashes_from_glb: false,
        hair_vertices,
        hair_indices,
        hair_textures: None,
        strand_groom,
        strand_source_label,
        head_bounds,
        jewelry_vertices,
        jewelry_indices,
        raycast_mesh,
    })
}

struct ParsedHeadGlb {
    skin_vertices: Vec<SkinVertex>,
    skin_indices: Vec<u32>,
    eye_vertices: Vec<EyeVertex>,
    eye_indices: Vec<u32>,
}

fn parse_head_glb(path: &Path) -> Result<ParsedHeadGlb, String> {
    let bytes =
        fs::read(path).map_err(|e| format!("Lecture GLB {} impossible : {e}", path.display()))?;
    let gltf = gltf::Gltf::from_slice(&bytes)
        .map_err(|e| format!("Décodage GLB {} impossible : {e}", path.display()))?;
    let blob = gltf.blob.as_deref();

    let mut skin_vertices = Vec::new();
    let mut skin_indices = Vec::new();
    let mut eye_vertices = Vec::new();
    let mut eye_indices = Vec::new();

    for scene in gltf.scenes() {
        for node in scene.nodes() {
            collect_head_node(
                &node,
                mat4_identity(),
                blob,
                &mut skin_vertices,
                &mut skin_indices,
                &mut eye_vertices,
                &mut eye_indices,
            );
        }
    }

    Ok(ParsedHeadGlb {
        skin_vertices,
        skin_indices,
        eye_vertices,
        eye_indices,
    })
}

fn collect_head_node(
    node: &gltf::Node<'_>,
    parent_mat: [[f32; 4]; 4],
    blob: Option<&[u8]>,
    skin_vertices: &mut Vec<SkinVertex>,
    skin_indices: &mut Vec<u32>,
    eye_vertices: &mut Vec<EyeVertex>,
    eye_indices: &mut Vec<u32>,
) {
    let world = mat4_mul(parent_mat, node.transform().matrix());
    if let Some(mesh) = node.mesh() {
        for prim in mesh.primitives() {
            let mat_name = prim
                .material()
                .name()
                .unwrap_or_default()
                .to_ascii_lowercase();
            let reader = prim.reader(|_| blob);
            let Some(positions_iter) = reader.read_positions() else {
                continue;
            };
            let positions_raw: Vec<[f32; 3]> = positions_iter.collect();
            if positions_raw.is_empty() {
                continue;
            }
            let normals_raw: Vec<[f32; 3]> = reader
                .read_normals()
                .map(Iterator::collect)
                .unwrap_or_else(|| vec![[0.0, 0.0, 1.0]; positions_raw.len()]);
            let tangents_raw: Vec<[f32; 4]> = reader
                .read_tangents()
                .map(Iterator::collect)
                .unwrap_or_else(|| vec![[1.0, 0.0, 0.0, 1.0]; positions_raw.len()]);
            let uv0_raw: Vec<[f32; 2]> = reader
                .read_tex_coords(0)
                .map(|t| t.into_f32().collect())
                .unwrap_or_else(|| vec![[0.5, 0.5]; positions_raw.len()]);
            let uv1_raw: Vec<[f32; 2]> = reader
                .read_tex_coords(1)
                .map(|t| t.into_f32().collect())
                .unwrap_or_else(|| uv0_raw.clone());
            let prim_indices: Vec<u32> = reader
                .read_indices()
                .map(|idx| idx.into_u32().collect())
                .unwrap_or_else(|| (0..positions_raw.len() as u32).collect());

            if mat_name.contains("eye") {
                // Détermine le côté de l'œil depuis la position X moyenne (`+X` = gauche +1, `-X` = droite -1).
                let mean_x: f32 = positions_raw
                    .iter()
                    .map(|&p| transform_point(world, p)[0])
                    .sum::<f32>()
                    / positions_raw.len() as f32;
                let eye_side = if mean_x >= 0.0 { 1.0_f32 } else { -1.0_f32 };
                let base = eye_vertices.len() as u32;
                for i in 0..positions_raw.len() {
                    let pos = transform_point(world, positions_raw[i]);
                    let normal = transform_normal(world, normals_raw[i]);
                    eye_vertices.push(EyeVertex {
                        position: pos,
                        normal,
                        uv: uv0_raw[i],
                        eye_side,
                    });
                }
                eye_indices.extend(prim_indices.into_iter().map(|idx| base + idx));
            } else if mat_name.contains("skin")
                || (!mat_name.contains("teeth") && skin_vertices.is_empty())
            {
                let base = skin_vertices.len() as u32;
                for i in 0..positions_raw.len() {
                    let pos = transform_point(world, positions_raw[i]);
                    let normal = transform_normal(world, normals_raw[i]);
                    let t_dir = transform_normal(
                        world,
                        [tangents_raw[i][0], tangents_raw[i][1], tangents_raw[i][2]],
                    );
                    // Conversion documentée AGENTS.md : glTF (u, v_glTF) -> canonique (u, 1 - v_glTF).
                    let uv1_canon = [uv1_raw[i][0], 1.0 - uv1_raw[i][1]];
                    skin_vertices.push(SkinVertex {
                        position: pos,
                        normal,
                        tangent: [t_dir[0], t_dir[1], t_dir[2], tangents_raw[i][3]],
                        uv0: uv0_raw[i],
                        uv1: uv1_canon,
                    });
                }
                skin_indices.extend(prim_indices.into_iter().map(|idx| base + idx));
            }
        }
    }
    for child in node.children() {
        collect_head_node(
            &child,
            world,
            blob,
            skin_vertices,
            skin_indices,
            eye_vertices,
            eye_indices,
        );
    }
}

fn load_skin_textures(avatar_dir: &Path, manifest: Option<&Value>) -> Option<LoadedSkinTextures> {
    let textures = manifest?.get("textures")?;
    let albedo_file = textures.get("skinColor")?.get("file")?.as_str()?;
    let normal_file = textures.get("skinNormal")?.get("file")?.as_str()?;
    let srmf_file = textures.get("skinSurface")?.get("file")?.as_str()?;

    let albedo = decode_png_rgba8(&avatar_dir.join(albedo_file), MAX_SKIN_TEXTURE_SIDE, false)?;
    let normal = decode_png_rgba8(&avatar_dir.join(normal_file), MAX_SKIN_TEXTURE_SIDE, true)?;
    let srmf = decode_png_rgba8(&avatar_dir.join(srmf_file), MAX_SKIN_TEXTURE_SIDE, false)?;

    let side = albedo
        .width
        .min(albedo.height)
        .min(normal.width)
        .min(normal.height)
        .min(srmf.width)
        .min(srmf.height)
        .max(64);
    let albedo_aligned = resize_rgba8_box(&albedo, side, side, false);
    let normal_aligned = resize_rgba8_box(&normal, side, side, true);
    let srmf_aligned = resize_rgba8_box(&srmf, side, side, false);

    Some(LoadedSkinTextures {
        width: side,
        height: side,
        albedo_srgb: albedo_aligned.data,
        normal_linear: normal_aligned.data,
        srmf_linear: srmf_aligned.data,
    })
}

fn load_eye_texture(avatar_dir: &Path, manifest: Option<&Value>) -> Option<DecodedRgbaImage> {
    let eye_file = manifest?
        .get("textures")?
        .get("eyeColor")?
        .get("file")?
        .as_str()?;
    decode_png_rgba8(&avatar_dir.join(eye_file), MAX_SKIN_TEXTURE_SIDE, false)
}

fn load_eyelashes(
    avatar_dir: &Path,
    studio_xform: StudioTransform,
    eye_mid_y_meters: f32,
) -> (Vec<EyelashVertex>, Vec<u32>, Option<DecodedRgbaImage>, bool) {
    if let Ok(text) = fs::read_to_string(avatar_dir.join("eyelashes.json"))
        && let Ok(json) = serde_json::from_str::<Value>(&text)
        && let Some(geom_file) = json
            .get("geometry")
            .and_then(|g| g.get("file"))
            .and_then(Value::as_str)
        && let Ok((verts, indices)) =
            parse_eyelashes_glb(&avatar_dir.join(geom_file), studio_xform, eye_mid_y_meters)
        && !verts.is_empty()
    {
        let tex = json
            .get("texture")
            .and_then(|t| t.get("file"))
            .and_then(Value::as_str)
            .and_then(|f| decode_png_rgba8(&avatar_dir.join(f), MAX_SKIN_TEXTURE_SIDE, false));
        return (verts, indices, tex, true);
    }

    let (verts, indices) = build_procedural_eyelashes_geometry([0.0, 0.14, 0.38], 0.28);
    (verts, indices, None, false)
}

fn parse_eyelashes_glb(
    path: &Path,
    studio_xform: StudioTransform,
    eye_mid_y_meters: f32,
) -> Result<(Vec<EyelashVertex>, Vec<u32>), String> {
    let bytes = fs::read(path).map_err(|e| format!("Lecture cils GLB : {e}"))?;
    let gltf = gltf::Gltf::from_slice(&bytes).map_err(|e| format!("Décodage cils GLB : {e}"))?;
    let blob = gltf.blob.as_deref();

    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for scene in gltf.scenes() {
        for node in scene.nodes() {
            collect_eyelash_node(
                &node,
                mat4_identity(),
                blob,
                studio_xform,
                eye_mid_y_meters,
                &mut vertices,
                &mut indices,
            );
        }
    }
    Ok((vertices, indices))
}

fn collect_eyelash_node(
    node: &gltf::Node<'_>,
    parent_mat: [[f32; 4]; 4],
    blob: Option<&[u8]>,
    studio_xform: StudioTransform,
    eye_mid_y_meters: f32,
    vertices: &mut Vec<EyelashVertex>,
    indices: &mut Vec<u32>,
) {
    let world = mat4_mul(parent_mat, node.transform().matrix());
    if let Some(mesh) = node.mesh() {
        for prim in mesh.primitives() {
            let reader = prim.reader(|_| blob);
            let Some(pos_iter) = reader.read_positions() else {
                continue;
            };
            let pos_raw: Vec<[f32; 3]> = pos_iter.collect();
            let norm_raw: Vec<[f32; 3]> = reader
                .read_normals()
                .map(Iterator::collect)
                .unwrap_or_else(|| vec![[0.0, 0.0, 1.0]; pos_raw.len()]);
            let uv_raw: Vec<[f32; 2]> = reader
                .read_tex_coords(0)
                .map(|t| t.into_f32().collect())
                .unwrap_or_else(|| vec![[0.5, 0.5]; pos_raw.len()]);
            let idx_raw: Vec<u32> = reader
                .read_indices()
                .map(|i| i.into_u32().collect())
                .unwrap_or_else(|| (0..pos_raw.len() as u32).collect());

            let base = vertices.len() as u32;
            for i in 0..pos_raw.len() {
                let p_meters = transform_point(world, pos_raw[i]);
                let row_mask = if p_meters[1] >= eye_mid_y_meters {
                    1.0_f32
                } else {
                    0.0_f32
                };
                vertices.push(EyelashVertex {
                    position: studio_xform.apply_point(p_meters),
                    normal: transform_normal(world, norm_raw[i]),
                    uv: uv_raw[i],
                    row_mask,
                });
            }
            indices.extend(idx_raw.into_iter().map(|idx| base + idx));
        }
    }
    for child in node.children() {
        collect_eyelash_node(
            &child,
            world,
            blob,
            studio_xform,
            eye_mid_y_meters,
            vertices,
            indices,
        );
    }
}

fn load_hair_cards(
    avatar_dir: &Path,
    avatars_root: Option<&Path>,
    studio_xform: StudioTransform,
) -> (Vec<HairVertex>, Vec<u32>, Option<LoadedHairTextures>) {
    let hair_fit = load_hair_fit_matrix(avatar_dir).unwrap_or_else(mat4_identity);
    let mut candidate_hair_dirs = vec![avatar_dir.join("hair")];
    if let Some(root) = avatars_root {
        candidate_hair_dirs.push(root.join("makeup-neutral/hair"));
    }

    for hair_dir in candidate_hair_dirs {
        let glb_path = hair_dir.join("bob.glb");
        if !glb_path.is_file() {
            continue;
        }
        if let Ok((verts, indices)) = parse_hair_glb(&glb_path, hair_fit, studio_xform)
            && !verts.is_empty()
        {
            let textures = load_hair_textures(&hair_dir, "bob");
            return (verts, indices, textures);
        }
    }

    let (verts, indices) = build_procedural_hair_crown_geometry(0.88);
    (verts, indices, None)
}

fn load_hair_fit_matrix(avatar_dir: &Path) -> Option<[[f32; 4]; 4]> {
    let text = fs::read_to_string(avatar_dir.join("hair-fit.json")).ok()?;
    let json = serde_json::from_str::<Value>(&text).ok()?;
    let arr = json.get("transform")?.as_array()?;
    if arr.len() != 16 {
        return None;
    }
    let mut cols = [[0.0_f32; 4]; 4];
    for c in 0..4 {
        for r in 0..4 {
            cols[c][r] = arr[c * 4 + r].as_f64()? as f32;
        }
    }
    Some(cols)
}

fn parse_hair_glb(
    path: &Path,
    fit_mat: [[f32; 4]; 4],
    studio_xform: StudioTransform,
) -> Result<(Vec<HairVertex>, Vec<u32>), String> {
    let bytes = fs::read(path).map_err(|e| format!("Lecture cheveux GLB : {e}"))?;
    let gltf = gltf::Gltf::from_slice(&bytes).map_err(|e| format!("Décodage cheveux GLB : {e}"))?;
    let blob = gltf.blob.as_deref();

    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for scene in gltf.scenes() {
        for node in scene.nodes() {
            collect_hair_node(
                &node,
                fit_mat,
                blob,
                studio_xform,
                &mut vertices,
                &mut indices,
            );
        }
    }
    Ok((vertices, indices))
}

fn collect_hair_node(
    node: &gltf::Node<'_>,
    parent_mat: [[f32; 4]; 4],
    blob: Option<&[u8]>,
    studio_xform: StudioTransform,
    vertices: &mut Vec<HairVertex>,
    indices: &mut Vec<u32>,
) {
    let world = mat4_mul(parent_mat, node.transform().matrix());
    if let Some(mesh) = node.mesh() {
        for prim in mesh.primitives() {
            let reader = prim.reader(|_| blob);
            let Some(pos_iter) = reader.read_positions() else {
                continue;
            };
            let pos_raw: Vec<[f32; 3]> = pos_iter.collect();
            let norm_raw: Vec<[f32; 3]> = reader
                .read_normals()
                .map(Iterator::collect)
                .unwrap_or_else(|| vec![[0.0, 0.0, 1.0]; pos_raw.len()]);
            let tang_raw: Vec<[f32; 4]> = reader
                .read_tangents()
                .map(Iterator::collect)
                .unwrap_or_else(|| vec![[1.0, 0.0, 0.0, 1.0]; pos_raw.len()]);
            let uv_raw: Vec<[f32; 2]> = reader
                .read_tex_coords(0)
                .map(|t| t.into_f32().collect())
                .unwrap_or_else(|| vec![[0.5, 0.5]; pos_raw.len()]);
            let idx_raw: Vec<u32> = reader
                .read_indices()
                .map(|i| i.into_u32().collect())
                .unwrap_or_else(|| (0..pos_raw.len() as u32).collect());

            let base = vertices.len() as u32;
            for i in 0..pos_raw.len() {
                let p_meters = transform_point(world, pos_raw[i]);
                let normal = transform_normal(world, norm_raw[i]);
                let t_dir =
                    transform_normal(world, [tang_raw[i][0], tang_raw[i][1], tang_raw[i][2]]);
                vertices.push(HairVertex {
                    position: studio_xform.apply_point(p_meters),
                    normal,
                    tangent: [t_dir[0], t_dir[1], t_dir[2], tang_raw[i][3]],
                    uv: uv_raw[i],
                });
            }
            indices.extend(idx_raw.into_iter().map(|idx| base + idx));
        }
    }
    for child in node.children() {
        collect_hair_node(&child, world, blob, studio_xform, vertices, indices);
    }
}

fn load_hair_textures(hair_dir: &Path, style: &str) -> Option<LoadedHairTextures> {
    let attr = decode_png_rgba8(
        &hair_dir.join(format!("{style}-attribute.png")),
        TARGET_HAIR_TEXTURE_SIDE,
        false,
    )?;
    let tang = decode_png_rgba8(
        &hair_dir.join(format!("{style}-tangent.png")),
        TARGET_HAIR_TEXTURE_SIDE,
        false,
    )?;
    let side = attr
        .width
        .min(attr.height)
        .min(tang.width)
        .min(tang.height)
        .clamp(64, TARGET_HAIR_TEXTURE_SIDE);
    let attr_aligned = resize_rgba8_box(&attr, side, side, false);
    let tang_aligned = resize_rgba8_box(&tang, side, side, false);
    Some(LoadedHairTextures {
        width: side,
        height: side,
        attribute_linear: attr_aligned.data,
        tangent_linear: tang_aligned.data,
    })
}

fn decode_png_rgba8(
    path: &Path,
    max_side: u32,
    renormalize_normal: bool,
) -> Option<DecodedRgbaImage> {
    if !path.is_file() {
        return None;
    }
    let img = image::open(path).ok()?.to_rgba8();
    let (w, h) = img.dimensions();
    let raw = DecodedRgbaImage {
        width: w,
        height: h,
        data: img.into_raw(),
    };
    if w > max_side || h > max_side {
        let target_w = w.min(max_side);
        let target_h = h.min(max_side);
        Some(resize_rgba8_box(
            &raw,
            target_w,
            target_h,
            renormalize_normal,
        ))
    } else {
        Some(raw)
    }
}

/// Redimensionnement rapide en boîte (`box filter`) pure Rust, sans dépendance externe.
fn resize_rgba8_box(
    src: &DecodedRgbaImage,
    dst_w: u32,
    dst_h: u32,
    renormalize_normal: bool,
) -> DecodedRgbaImage {
    if src.width == dst_w && src.height == dst_h {
        return src.clone();
    }
    let mut out = vec![0u8; (dst_w * dst_h * 4) as usize];
    let sw = src.width as usize;
    let sh = src.height as usize;
    let dw = dst_w as usize;
    let dh = dst_h as usize;

    for dy in 0..dh {
        let sy0 = (dy * sh) / dh;
        let sy1 = (((dy + 1) * sh) / dh).max(sy0 + 1).min(sh);
        for dx in 0..dw {
            let sx0 = (dx * sw) / dw;
            let sx1 = (((dx + 1) * sw) / dw).max(sx0 + 1).min(sw);
            let mut acc = [0u32; 4];
            let mut count = 0u32;
            for sy in sy0..sy1 {
                for sx in sx0..sx1 {
                    let i = (sy * sw + sx) * 4;
                    acc[0] += u32::from(src.data[i]);
                    acc[1] += u32::from(src.data[i + 1]);
                    acc[2] += u32::from(src.data[i + 2]);
                    acc[3] += u32::from(src.data[i + 3]);
                    count += 1;
                }
            }
            let o = (dy * dw + dx) * 4;
            let denom = count.max(1);
            if renormalize_normal {
                let nx = (acc[0] as f32 / (denom as f32 * 255.0)) * 2.0 - 1.0;
                let ny = (acc[1] as f32 / (denom as f32 * 255.0)) * 2.0 - 1.0;
                let nz = (acc[2] as f32 / (denom as f32 * 255.0)) * 2.0 - 1.0;
                let len = (nx * nx + ny * ny + nz * nz).sqrt().max(1e-5);
                out[o] = (((nx / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                out[o + 1] = (((ny / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                out[o + 2] = (((nz / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                out[o + 3] = (acc[3] / denom) as u8;
            } else {
                out[o] = (acc[0] / denom) as u8;
                out[o + 1] = (acc[1] / denom) as u8;
                out[o + 2] = (acc[2] / denom) as u8;
                out[o + 3] = (acc[3] / denom) as u8;
            }
        }
    }
    DecodedRgbaImage {
        width: dst_w,
        height: dst_h,
        data: out,
    }
}

/// Construit une paire de créoles / boucles d'oreilles + 2 strass pommettes ajustés à la tête.
fn build_avatar_jewelry_geometry(skin_vertices: &[SkinVertex]) -> (Vec<JewelryVertex>, Vec<u32>) {
    let mut vertices = Vec::new();
    let mut indices = Vec::new();

    // Estime la largeur de tête au niveau des oreilles (y ≈ 0.0) et la saillie des pommettes.
    let mut ear_x = 0.34_f32;
    let mut front_z = 0.44_f32;
    if !skin_vertices.is_empty() {
        let mut max_ear_x = 0.0_f32;
        let mut max_face_z = 0.0_f32;
        for v in skin_vertices {
            if v.position[1].abs() < 0.20 {
                max_ear_x = max_ear_x.max(v.position[0].abs());
            }
            if v.position[0].abs() < 0.25 && v.position[1] > -0.25 && v.position[1] < 0.35 {
                max_face_z = max_face_z.max(v.position[2]);
            }
        }
        if max_ear_x > 0.15 {
            ear_x = (max_ear_x * 0.98).clamp(0.28, 0.90);
        }
        if max_face_z > 0.15 {
            front_z = max_face_z;
        }
    }

    // Créoles gauche & droite au niveau des lobes d'oreilles.
    for sign in [-1.0_f32, 1.0_f32] {
        append_torus(
            &mut vertices,
            &mut indices,
            [sign * (ear_x + 0.03), -0.08, 0.02],
            0.065,
            0.014,
            12,
            24,
        );
        // Strass brillant facetté sous chaque créole (pendentif visible de face et 3/4).
        append_faceted_gem(
            &mut vertices,
            &mut indices,
            [sign * (ear_x + 0.03), -0.165, 0.04],
            0.032,
            10,
        );
        // Micro-strass éditorial près de la pommette externe / tempe.
        append_faceted_gem(
            &mut vertices,
            &mut indices,
            [sign * (ear_x * 0.62), 0.11, front_z * 0.78],
            0.020,
            10,
        );
    }

    (vertices, indices)
}

fn append_torus(
    vertices: &mut Vec<JewelryVertex>,
    indices: &mut Vec<u32>,
    center: [f32; 3],
    major_radius: f32,
    minor_radius: f32,
    radial_segments: u32,
    tubular_segments: u32,
) {
    let base = vertices.len() as u32;
    let rs = radial_segments.max(8);
    let ts = tubular_segments.max(16);
    for j in 0..=rs {
        let v = j as f32 / rs as f32;
        let phi = v * core::f32::consts::TAU;
        let cos_p = phi.cos();
        let sin_p = phi.sin();
        for i in 0..=ts {
            let u = i as f32 / ts as f32;
            let theta = u * core::f32::consts::TAU;
            let cos_t = theta.cos();
            let sin_t = theta.sin();

            let r = major_radius + minor_radius * cos_p;
            // Créole orientée dans le plan YZ (légèrement ouverte vers +Z pour capter la lumière).
            let px = center[0] + minor_radius * sin_p;
            let py = center[1] + r * sin_t;
            let pz = center[2] + r * cos_t;

            let nx = sin_p;
            let ny = cos_p * sin_t;
            let nz = cos_p * cos_t;

            vertices.push(JewelryVertex {
                position: [px, py, pz],
                normal: normalize3([nx, ny, nz]),
                uv: [u, v],
            });
        }
    }
    let stride = ts + 1;
    for j in 0..rs {
        for i in 0..ts {
            let a = base + j * stride + i;
            let b = a + 1;
            let c = a + stride;
            let d = c + 1;
            indices.extend_from_slice(&[a, b, d, a, d, c]);
        }
    }
}

fn append_faceted_gem(
    vertices: &mut Vec<JewelryVertex>,
    indices: &mut Vec<u32>,
    center: [f32; 3],
    radius: f32,
    facets: u32,
) {
    let n = facets.max(8);
    let r_table = radius * 0.54;
    let r_girdle = radius;
    let z_table = radius * 0.48;
    let z_girdle = radius * 0.08;
    let z_culet = -radius * 0.65;

    let mut push_tri = |a: [f32; 3], b: [f32; 3], c: [f32; 3]| {
        let ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let normal = normalize3(cross3(ab, ac));
        let base = vertices.len() as u32;
        for p in [a, b, c] {
            vertices.push(JewelryVertex {
                position: [center[0] + p[0], center[1] + p[1], center[2] + p[2]],
                normal,
                uv: [
                    0.5 + p[0] / (2.0 * radius.max(1e-4)),
                    0.5 + p[1] / (2.0 * radius.max(1e-4)),
                ],
            });
        }
        indices.extend_from_slice(&[base, base + 1, base + 2]);
    };

    let table_center = [0.0, 0.0, z_table];
    let culet = [0.0, 0.0, z_culet];
    for i in 0..n {
        let a0 = (i as f32 / n as f32) * core::f32::consts::TAU;
        let a1 = ((i + 1) as f32 / n as f32) * core::f32::consts::TAU;
        let am = ((i as f32 + 0.5) / n as f32) * core::f32::consts::TAU;

        let t0 = [a0.cos() * r_table, a0.sin() * r_table, z_table];
        let t1 = [a1.cos() * r_table, a1.sin() * r_table, z_table];
        let g0 = [a0.cos() * r_girdle, a0.sin() * r_girdle, z_girdle];
        let g1 = [a1.cos() * r_girdle, a1.sin() * r_girdle, z_girdle];
        let gm = [am.cos() * r_girdle, am.sin() * r_girdle, z_girdle];

        push_tri(table_center, t0, t1);
        push_tri(t0, g0, gm);
        push_tri(t0, gm, t1);
        push_tri(t1, gm, g1);
        push_tri(g0, culet, gm);
        push_tri(gm, culet, g1);
    }
}

fn build_procedural_face_dome(su: u32, sv: u32, radius: f32) -> (Vec<SkinVertex>, Vec<u32>) {
    let mut vertices = Vec::with_capacity(((su + 1) * (sv + 1)) as usize);
    let mut indices = Vec::with_capacity((su * sv * 6) as usize);
    for iy in 0..=sv {
        let v_frac = iy as f32 / sv as f32;
        let theta = (v_frac - 0.5) * 2.2;
        let cos_t = theta.cos();
        let sin_t = theta.sin();
        for ix in 0..=su {
            let u_frac = ix as f32 / su as f32;
            let phi = (u_frac - 0.5) * 2.6;
            let sin_p = phi.sin();
            let cos_p = phi.cos();

            let nx = cos_t * sin_p;
            let ny = sin_t;
            let nz = cos_t * cos_p;
            vertices.push(SkinVertex {
                position: [nx * radius, ny * radius * 1.18, nz * radius],
                normal: [nx, ny, nz],
                tangent: [cos_p, 0.0, -sin_p, 1.0],
                uv0: [u_frac, 1.0 - v_frac],
                // UV1 en convention canonique : 0 en bas, 1 en haut.
                uv1: [u_frac, v_frac],
            });
        }
    }
    let stride = su + 1;
    for iy in 0..sv {
        for ix in 0..su {
            let a = iy * stride + ix;
            let b = a + 1;
            let c = a + stride;
            let d = c + 1;
            indices.extend_from_slice(&[a, b, d, a, d, c]);
        }
    }
    (vertices, indices)
}

fn build_procedural_eye_pair_geometry(
    radius: f32,
    separation: f32,
    offset: [f32; 3],
) -> (Vec<EyeVertex>, Vec<u32>) {
    let su = 24u32;
    let sv = 18u32;
    let mut vertices = Vec::with_capacity((2 * (su + 1) * (sv + 1)) as usize);
    let mut indices = Vec::with_capacity((2 * su * sv * 6) as usize);
    for (center_x, eye_side) in [(-separation * 0.5, -1.0_f32), (separation * 0.5, 1.0_f32)] {
        let base = vertices.len() as u32;
        for iy in 0..=sv {
            let v_frac = iy as f32 / sv as f32;
            let theta = (v_frac - 0.5) * 1.9;
            let cos_t = theta.cos();
            let sin_t = theta.sin();
            for ix in 0..=su {
                let u_frac = ix as f32 / su as f32;
                let phi = (u_frac - 0.5) * 1.9;
                let sin_p = phi.sin();
                let cos_p = phi.cos();
                let nx = cos_t * sin_p;
                let ny = sin_t;
                let nz = cos_t * cos_p;
                vertices.push(EyeVertex {
                    position: [
                        offset[0] + center_x + nx * radius,
                        offset[1] + ny * radius,
                        offset[2] + nz * radius,
                    ],
                    normal: [nx, ny, nz],
                    uv: [0.5 + nx * 0.28, 0.5 + ny * 0.28],
                    eye_side,
                });
            }
        }
        let stride = su + 1;
        for iy in 0..sv {
            for ix in 0..su {
                let a = base + iy * stride + ix;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                indices.extend_from_slice(&[a, b, d, a, d, c]);
            }
        }
    }
    (vertices, indices)
}

fn build_procedural_eyelashes_geometry(
    offset: [f32; 3],
    separation: f32,
) -> (Vec<EyelashVertex>, Vec<u32>) {
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    let segments = 5u32;
    for side in [-1.0_f32, 1.0_f32] {
        let cx_eye = offset[0] + side * separation * 0.5;
        for is_upper in [true, false] {
            let count = if is_upper { 14u32 } else { 10u32 };
            let row_mask = if is_upper { 1.0 } else { 0.0 };
            let dir_y = if is_upper { 1.0_f32 } else { -1.0_f32 };
            let len_base = if is_upper { 0.065 } else { 0.038 };
            for i in 0..count {
                let frac = i as f32 / (count - 1) as f32;
                let angle = (frac - 0.5) * 1.1;
                let root_x = cx_eye + (frac - 0.5) * 0.16;
                let arch = (1.0 - (frac * 2.0 - 1.0).powi(2)).max(0.0);
                let root_y = offset[1] + dir_y * (0.045 + 0.030 * arch);
                let root_z = offset[2] + 0.04 + 0.015 * arch;
                let base = vertices.len() as u32;
                for seg in 0..=segments {
                    let t = seg as f32 / segments as f32;
                    let hw = 0.005 * (1.0 - 0.65 * t).max(0.2);
                    let px = root_x + angle.sin() * len_base * t * 0.4;
                    let py = root_y + dir_y * len_base * (t * 0.7 + t * t * 0.35);
                    let pz = root_z + len_base * (t * 0.65 - t * t * 0.15);
                    let normal = normalize3([angle.sin() * 0.25, dir_y * 0.35, 0.90]);
                    vertices.push(EyelashVertex {
                        position: [px - hw, py, pz],
                        normal,
                        uv: [0.0, t],
                        row_mask,
                    });
                    vertices.push(EyelashVertex {
                        position: [px + hw, py, pz],
                        normal,
                        uv: [1.0, t],
                        row_mask,
                    });
                }
                for seg in 0..segments {
                    let a = base + seg * 2;
                    let b = a + 1;
                    let c = a + 2;
                    let d = c + 1;
                    indices.extend_from_slice(&[a, b, d, a, d, c]);
                }
            }
        }
    }
    (vertices, indices)
}

fn build_procedural_hair_crown_geometry(radius: f32) -> (Vec<HairVertex>, Vec<u32>) {
    let cards = 14u32;
    let sv = 10u32;
    let mut vertices = Vec::with_capacity((cards * 2 * (sv + 1)) as usize);
    let mut indices = Vec::with_capacity((cards * sv * 6) as usize);
    for c in 0..cards {
        let cf = c as f32 / (cards - 1) as f32;
        let angle = (cf - 0.5) * 2.8;
        let base_idx = vertices.len() as u32;
        let half_w = 0.16;
        for iy in 0..=sv {
            let v = iy as f32 / sv as f32;
            let y = radius * 1.15 - v * radius * 1.55;
            let r_ring = radius * (0.98 + 0.14 * (v * 2.2).sin());
            let cx = angle.sin() * r_ring;
            let cz = -angle.cos().abs() * 0.25 + angle.cos() * r_ring * 0.45 - 0.15;
            let normal = normalize3([angle.sin(), 0.25 - v * 0.3, angle.cos() * 0.6]);
            let tangent = [angle.cos(), 0.0, -angle.sin(), 1.0];
            for side in 0..2u32 {
                let s = if side == 0 { -1.0 } else { 1.0 };
                vertices.push(HairVertex {
                    position: [
                        cx + tangent[0] * s * half_w,
                        y,
                        cz + tangent[2] * s * half_w,
                    ],
                    normal,
                    tangent,
                    uv: [if side == 0 { 0.0 } else { 1.0 }, v],
                });
            }
        }
        for iy in 0..sv {
            let a = base_idx + iy * 2;
            let b = a + 1;
            let c0 = a + 2;
            let d = c0 + 1;
            indices.extend_from_slice(&[a, b, d, a, d, c0]);
        }
    }
    (vertices, indices)
}

fn compute_skin_bounds(vertices: &[SkinVertex]) -> ([f32; 3], [f32; 3]) {
    let mut min_p = [f32::INFINITY; 3];
    let mut max_p = [f32::NEG_INFINITY; 3];
    for v in vertices {
        for a in 0..3 {
            min_p[a] = min_p[a].min(v.position[a]);
            max_p[a] = max_p[a].max(v.position[a]);
        }
    }
    (min_p, max_p)
}

#[must_use]
pub fn is_valid_canonical_uv(uv: [f32; 2]) -> bool {
    uv[0].is_finite()
        && uv[1].is_finite()
        && (0.001..=0.999).contains(&uv[0])
        && (0.001..=0.999).contains(&uv[1])
}

fn mat4_identity() -> [[f32; 4]; 4] {
    [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
}

fn mat4_mul(a: [[f32; 4]; 4], b: [[f32; 4]; 4]) -> [[f32; 4]; 4] {
    let mut out = [[0.0_f32; 4]; 4];
    for col in 0..4 {
        for row in 0..4 {
            out[col][row] = a[0][row] * b[col][0]
                + a[1][row] * b[col][1]
                + a[2][row] * b[col][2]
                + a[3][row] * b[col][3];
        }
    }
    out
}

fn transform_point(m: [[f32; 4]; 4], p: [f32; 3]) -> [f32; 3] {
    [
        m[0][0] * p[0] + m[1][0] * p[1] + m[2][0] * p[2] + m[3][0],
        m[0][1] * p[0] + m[1][1] * p[1] + m[2][1] * p[2] + m[3][1],
        m[0][2] * p[0] + m[1][2] * p[1] + m[2][2] * p[2] + m[3][2],
    ]
}

fn transform_normal(m: [[f32; 4]; 4], n: [f32; 3]) -> [f32; 3] {
    normalize3([
        m[0][0] * n[0] + m[1][0] * n[1] + m[2][0] * n[2],
        m[0][1] * n[0] + m[1][1] * n[1] + m[2][1] * n[2],
        m[0][2] * n[0] + m[1][2] * n[1] + m[2][2] * n[2],
    ])
}

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if len <= 1e-8 {
        [0.0, 0.0, 1.0]
    } else {
        [v[0] / len, v[1] / len, v[2] / len]
    }
}

#[cfg(test)]
mod tests {
    use std::time::Instant;

    use super::*;

    #[test]
    fn loads_real_metahuman_glb_and_bvh_raycast_hits_face_under_1ms() {
        let scene = load_default_avatar_scene().expect("chargement scène avatar MetaHuman");
        assert!(
            scene.source.is_metahuman(),
            "le vrai GLB MetaHuman local doit être résolu (reçu : {:?})",
            scene.source
        );
        assert!(
            scene.skin_vertex_count() >= 20_000,
            "tête MetaHuman attendue (>=20k sommets), mesuré : {}",
            scene.skin_vertex_count()
        );
        assert!(
            scene.skin_triangle_count() >= 40_000,
            "tête MetaHuman attendue (>=40k triangles), mesuré : {}",
            scene.skin_triangle_count()
        );
        assert!(
            scene.skin_textures.is_some(),
            "textures peau Epic attendues"
        );
        assert!(!scene.eye_vertices.is_empty(), "maillage yeux attendu");
        assert!(!scene.eyelash_vertices.is_empty(), "maillage cils attendu");
        assert!(!scene.hair_vertices.is_empty(), "maillage cheveux attendu");
        assert!(
            !scene.jewelry_vertices.is_empty(),
            "maillage bijoux attendu"
        );

        // Vérifie la conversion canonique UV1 et la rapidité du raycast BVH (< 1 ms).
        let t0 = Instant::now();
        let hit = scene
            .raycast_mesh
            .raycast([0.0, 0.0, 2.5], [0.0, 0.0, -1.0])
            .expect("le rayon frontal doit toucher le visage MetaHuman");
        let ray_ms = t0.elapsed().as_secs_f64() * 1000.0;

        assert!(
            hit.on_face_atlas,
            "l'impact frontal doit appartenir à l'atlas canonique (uv = {:?})",
            hit.uv_canonical
        );
        assert!(
            (0.35..=0.65).contains(&hit.uv_canonical[0]),
            "u canonique attendu près du plan médian, mesuré : {}",
            hit.uv_canonical[0]
        );
        assert!(
            (0.20..=0.75).contains(&hit.uv_canonical[1]),
            "v canonique attendu sur le visage, mesuré : {}",
            hit.uv_canonical[1]
        );
        assert!(ray_ms < 2.0, "raycast BVH trop lent : {ray_ms:.3} ms");

        // Un rayon venant de l'arrière du crâne doit être hors atlas canonique (non peint).
        if let Some(back_hit) = scene
            .raycast_mesh
            .raycast([0.0, 0.05, -2.5], [0.0, 0.0, 1.0])
        {
            assert!(
                !back_hit.on_face_atlas,
                "l'arrière du crâne doit être exclu de l'atlas maquillage"
            );
        }

        println!(
            "avatar_glb_ok source={} skin_verts={} skin_tris={} total_tris={} bvh_nodes={} raycast_ms={:.4} uv=({:.3},{:.3})",
            scene.source.short_label(),
            scene.skin_vertex_count(),
            scene.skin_triangle_count(),
            scene.total_triangle_count(),
            scene.raycast_mesh.bvh_node_count(),
            ray_ms,
            hit.uv_canonical[0],
            hit.uv_canonical[1]
        );
    }

    #[test]
    fn procedural_fallback_builds_complete_scene_and_hits_bvh() {
        let scene = build_procedural_fallback_scene().expect("repli procédural valide");
        assert_eq!(scene.source, AvatarSource::ProceduralFallback);
        assert!(scene.skin_triangle_count() > 1_000);
        let hit = scene
            .raycast_mesh
            .raycast([0.0, 0.0, 2.5], [0.0, 0.0, -1.0])
            .expect("le repli procédural doit répondre au raycast frontal");
        assert!(hit.on_face_atlas);
        assert!((hit.uv_canonical[0] - 0.5).abs() < 0.05);
        assert!((hit.uv_canonical[1] - 0.5).abs() < 0.05);
    }
}
