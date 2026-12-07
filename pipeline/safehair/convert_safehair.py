#!/usr/bin/env python3
"""Pipeline hors ligne SAFE-Hair (.npz / .hair) -> Makeup Lab 3D (Lot 42b).

Convertit un groom SAFE-Hair (`.npz` ou `.hair` binaire Cem Yuksel) — ou un groom
synthétique `--demo` — vers :
  1. `<nom>.hair`          : fichier binaire Cem Yuksel recalé MetaHuman (`ada` / `MakeupNeutral`),
                             prêt pour `apps/desktop-gpui/` (`MAKEUP_SAFEHAIR_FILE=...`).
  2. `<nom>.glb`           : glTF 2.0 binaire (hair cards avec `POSITION`, `NORMAL`,
                             `TEXCOORD_0`, `TANGENT`, indices, noeud `scale=[0.01,0.01,0.01]`),
                             compatible `GLTFLoader` Three.js, `avatar-hair.ts` et `hair-skull-fit-v2`.
  3. `<nom>-tangent.png`   : atlas linéaire RGBA8 aligné sur `hair-shading.ts`
                             (RGB = direction fibre en espace tangent avec G inversé pour glTF V,
                              A = racine 0 -> pointe 1).
  4. `<nom>-attribute.png` : atlas linéaire RGBA8 aligné sur `hair-shading.ts`
                             (R = couverture alpha multi-brins, G = profondeur/occlusion racine,
                              B = graine aléatoire par fibre, A = 255).
  5. `<nom>-manifest.json` : métadonnées, boîtes englobantes, couleur dominante et intégration.

Fonctionne en Python 3 standard pur (macOS Apple Silicon et Windows, sans Blender ni
dépendance obligatoire). Utilise NumPy / Pillow si présents pour accélérer les très gros
fichiers, avec repli natif pur Python (lecteur `.npz`/`.npy` + encodeur PNG zlib intégrés).
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import io
import json
import math
import os
import random
import struct
import sys
import time
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    import numpy as _np  # type: ignore
except ImportError:
    _np = None  # type: ignore

# ---------------------------------------------------------------------------
# Constantes géométriques MetaHuman (alignées sur hair-scalp-geometry.ts)
# ---------------------------------------------------------------------------

NEUTRAL_HEAD_CENTRE_M = (0.0, 1.632, 0.021)
SCALP_POLAR_MAX = 1.85
MAX_SKULL_PUSH_CM = 3.0
DEFAULT_CLEARANCE_CM = 0.15

# Repli `ada` dérivé de apps/web-studio/public/assets/avatars/ada/hair-fit.json
DEFAULT_ADA_TRANSFORM = [
    0.948135023, -0.001083529, -0.001396243, 0.0,
    0.001094661,  0.948105723,  0.007581795, 0.0,
    0.001387533, -0.007583393,  0.948105327, 0.0,
    -0.001685789, 0.098543996, -0.015173232, 1.0,
]

# Palette `HAIR_TINTS` de apps/web-studio/src/hair-shading.ts (références approximatives sRGB)
HAIR_TINT_REFERENCES: Tuple[Tuple[str, Tuple[float, float, float]], ...] = (
    ("black", (0.07, 0.06, 0.06)),
    ("brown", (0.24, 0.15, 0.11)),
    ("chestnut", (0.42, 0.25, 0.16)),
    ("auburn", (0.52, 0.22, 0.12)),
    ("blond", (0.76, 0.62, 0.36)),
    ("beige-blond", (0.68, 0.59, 0.45)),
)

Vec3 = Tuple[float, float, float]


# ---------------------------------------------------------------------------
# Utilitaires vectoriels 3D légers (sans dépendance)
# ---------------------------------------------------------------------------

def v_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_scale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def v_dot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def v_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_len(a: Vec3) -> float:
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def v_norm(a: Vec3, fallback: Vec3 = (0.0, 1.0, 0.0)) -> Vec3:
    length = v_len(a)
    if length <= 1e-9:
        return fallback
    inv = 1.0 / length
    return (a[0] * inv, a[1] * inv, a[2] * inv)


def v_lerp(a: Vec3, b: Vec3, t: float) -> Vec3:
    mt = 1.0 - t
    return (a[0] * mt + b[0] * t, a[1] * mt + b[1] * t, a[2] * mt + b[2] * t)


def clamp(val: float, lo: float, hi: float) -> float:
    return lo if val < lo else (hi if val > hi else val)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 == edge0:
        return 0.0 if x < edge0 else 1.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def apply_mat4_col_major(m: Sequence[float], p: Vec3) -> Vec3:
    """Applique une matrice 4x4 column-major (Three.js Matrix4.toArray()) à un point 3D."""
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------------------
# Résolution des fichiers de référence MetaHuman (compatible git worktree)
# ---------------------------------------------------------------------------

def resolve_repo_roots() -> List[Path]:
    """Renvoie les racines candidates du dépôt (worktree courant + dépôt git principal)."""
    roots: List[Path] = []
    script_root = Path(__file__).resolve().parents[2]
    for candidate in (Path.cwd().resolve(), script_root):
        if candidate not in roots:
            roots.append(candidate)
        dot_git = candidate / ".git"
        if dot_git.is_file():
            try:
                content = dot_git.read_text(encoding="utf-8", errors="ignore")
                for line in content.splitlines():
                    if line.startswith("gitdir:"):
                        gitdir_raw = line.split(":", 1)[1].strip()
                        gitdir = Path(gitdir_raw)
                        if not gitdir.is_absolute():
                            gitdir = (candidate / gitdir).resolve()
                        cursor = gitdir
                        while cursor.name and cursor != cursor.parent:
                            if cursor.name == ".git":
                                main_root = cursor.parent
                                if main_root not in roots:
                                    roots.append(main_root)
                                break
                            cursor = cursor.parent
            except OSError:
                pass
    return roots


def find_repo_file(rel_path: str) -> Optional[Path]:
    p = Path(rel_path)
    if p.is_file():
        return p.resolve()
    for root in resolve_repo_roots():
        cand = root / rel_path
        if cand.is_file():
            return cand.resolve()
    return None


# ---------------------------------------------------------------------------
# Modèle de crâne MetaHuman (`hair-profile.json` + `hair-fit.json`)
# ---------------------------------------------------------------------------

@dataclass
class SkullReference:
    target: str
    head_center_cm: Vec3
    crown_top_cm: float
    skull_width_cm: float
    skull_depth_cm: float
    scalp_back_z_cm: float
    scalp_mid_z_cm: float
    clearance_cm: float
    columns: int
    rows: int
    max_polar: float
    radii_cm: Optional[List[float]]
    hair_fit_path: Optional[str]
    hair_profile_path: Optional[str]

    def sample_radius_cm(self, point_cm: Vec3) -> Tuple[float, float]:
        """Renvoie (rayon_crâne_cm, angle_polaire_rad) dans la direction de `point_cm`."""
        dx = point_cm[0] - self.head_center_cm[0]
        dy = point_cm[1] - self.head_center_cm[1]
        dz = point_cm[2] - self.head_center_cm[2]
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist <= 1e-8:
            return (8.5, 0.0)
        polar = math.acos(clamp(dy / dist, -1.0, 1.0))
        if self.radii_cm is None or self.columns <= 0 or self.rows <= 0:
            # Ellipsoïde crânien analytique de repli (dimensions MetaHuman en cm)
            ux, uy, uz = dx / dist, dy / dist, dz / dist
            rx = self.skull_width_cm * 0.5
            ry = max(7.8, self.crown_top_cm - self.head_center_cm[1])
            rz = self.skull_depth_cm * 0.5
            denom = math.sqrt((ux / rx) ** 2 + (uy / ry) ** 2 + (uz / rz) ** 2)
            return (1.0 / max(denom, 1e-6), polar)

        u = (((math.atan2(dx, dz) + math.pi) / (2.0 * math.pi)) % 1.0) * self.columns
        v = min((polar / self.max_polar) * self.rows, self.rows - 1e-5)
        x = int(math.floor(u))
        y = int(math.floor(v))
        fx = u - x
        fy = v - y
        x1 = min(x + 1, self.columns)
        stride = self.columns + 1
        r00 = self.radii_cm[y * stride + x]
        r10 = self.radii_cm[y * stride + x1]
        r01 = self.radii_cm[(y + 1) * stride + x]
        r11 = self.radii_cm[(y + 1) * stride + x1]
        radius = (r00 * (1.0 - fx) + r10 * fx) * (1.0 - fy) + (r01 * (1.0 - fx) + r11 * fx) * fy
        return (radius, polar)


def load_skull_reference(
    target: str = "ada",
    hair_fit_arg: Optional[str] = None,
    hair_profile_arg: Optional[str] = None,
) -> SkullReference:
    """Charge le profil crânien MetaHuman en cm depuis `hair-profile.json` + `hair-fit.json`."""
    profile_path = (
        Path(hair_profile_arg).resolve()
        if hair_profile_arg
        else find_repo_file("apps/web-studio/src/hair-profile.json")
    )
    default_fit_rel = f"apps/web-studio/public/assets/avatars/{target}/hair-fit.json"
    fit_path = (
        Path(hair_fit_arg).resolve()
        if hair_fit_arg
        else (find_repo_file(default_fit_rel) if target != "makeup-neutral" else None)
    )

    profile_data: Optional[Dict[str, Any]] = None
    if profile_path and profile_path.is_file():
        profile_data = json.loads(profile_path.read_text(encoding="utf-8"))

    fit_data: Optional[Dict[str, Any]] = None
    if fit_path and fit_path.is_file():
        fit_data = json.loads(fit_path.read_text(encoding="utf-8"))

    # Cas d'un hair-fit.json personnalisé simplifié (ex. tests)
    if fit_data and "headCenterCm" in fit_data:
        hc = fit_data["headCenterCm"]
        hc_vec = (float(hc[0]), float(hc[1]), float(hc[2]))
        depth = float(fit_data.get("skullDepthCm", 18.2))
        return SkullReference(
            target=str(fit_data.get("face", target)),
            head_center_cm=hc_vec,
            crown_top_cm=float(fit_data.get("crownTopCm", hc_vec[1] + 8.1)),
            skull_width_cm=float(fit_data.get("skullWidthCm", 15.0)),
            skull_depth_cm=depth,
            scalp_back_z_cm=hc_vec[2] - depth * 0.48,
            scalp_mid_z_cm=hc_vec[2] - 0.8,
            clearance_cm=float(fit_data.get("clearanceCm", DEFAULT_CLEARANCE_CM)),
            columns=0,
            rows=0,
            max_polar=2.4,
            radii_cm=None,
            hair_fit_path=str(fit_path),
            hair_profile_path=str(profile_path) if profile_path else None,
        )

    # Transformation MakeupNeutral (m) -> target (m)
    if target == "makeup-neutral":
        transform = [
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            0.0, 0.0, 0.0, 1.0,
        ]
        scale = 1.0
        clearance_cm = DEFAULT_CLEARANCE_CM
        radial_offsets_m: Optional[List[float]] = None
    elif fit_data and isinstance(fit_data.get("transform"), list) and len(fit_data["transform"]) == 16:
        transform = [float(v) for v in fit_data["transform"]]
        scale = float(fit_data.get("scale", v_len((transform[0], transform[1], transform[2]))))
        clearance_cm = float(fit_data.get("clearanceMetres", 0.0015)) * 100.0
        raw_offsets = fit_data.get("radialOffsetMetres")
        radial_offsets_m = [float(v) for v in raw_offsets] if isinstance(raw_offsets, list) else None
    else:
        transform = list(DEFAULT_ADA_TRANSFORM)
        scale = 0.94813667
        clearance_cm = DEFAULT_CLEARANCE_CM
        radial_offsets_m = None

    center_m = apply_mat4_col_major(transform, NEUTRAL_HEAD_CENTRE_M)
    center_cm = v_scale(center_m, 100.0)

    if profile_data and isinstance(profile_data.get("points"), list):
        cols = int(profile_data["columns"])
        rows = int(profile_data["rows"])
        max_polar = float(profile_data["maxPolar"])
        pts = profile_data["points"]
        grid_count = (rows + 1) * (cols + 1)
        radii_cm: List[float] = []
        min_x = min_z = float("inf")
        max_x = max_z = float("-inf")
        max_y = float("-inf")
        cx_n, cy_n, cz_n = NEUTRAL_HEAD_CENTRE_M
        for idx in range(grid_count):
            px = float(pts[idx * 3])
            py = float(pts[idx * 3 + 1])
            pz = float(pts[idx * 3 + 2])
            dx = px - cx_n
            dy = py - cy_n
            dz = pz - cz_n
            r_n = math.sqrt(dx * dx + dy * dy + dz * dz)
            off = radial_offsets_m[idx] if (radial_offsets_m and idx < len(radial_offsets_m)) else 0.0
            r_target_m = max(0.05, (r_n + off) * scale)
            radii_cm.append(r_target_m * 100.0)
            # Limite au crâne supérieur (polar <= SCALP_POLAR_MAX) pour la largeur/profondeur du scalp
            row_idx = idx // (cols + 1)
            polar = (row_idx / rows) * max_polar
            if polar <= 1.55 and r_n > 1e-6:
                scale_pt = (r_n + off) / r_n
                p_adj = (cx_n + dx * scale_pt, cy_n + dy * scale_pt, cz_n + dz * scale_pt)
                p_tgt = v_scale(apply_mat4_col_major(transform, p_adj), 100.0)
                min_x = min(min_x, p_tgt[0])
                max_x = max(max_x, p_tgt[0])
                min_z = min(min_z, p_tgt[2])
                max_z = max(max_z, p_tgt[2])
                max_y = max(max_y, p_tgt[1])

        crown_top_cm = max_y if math.isfinite(max_y) else (center_cm[1] + 8.1)
        skull_width_cm = (max_x - min_x) if (math.isfinite(min_x) and max_x > min_x) else 15.0
        skull_depth_cm = (max_z - min_z) if (math.isfinite(min_z) and max_z > min_z) else 18.2
        scalp_back_z_cm = min_z if math.isfinite(min_z) else (center_cm[2] - 8.7)
        scalp_mid_z_cm = 0.5 * (min_z + max_z) if (math.isfinite(min_z) and math.isfinite(max_z)) else (center_cm[2] - 0.8)
        return SkullReference(
            target=target,
            head_center_cm=center_cm,
            crown_top_cm=crown_top_cm,
            skull_width_cm=skull_width_cm,
            skull_depth_cm=skull_depth_cm,
            scalp_back_z_cm=scalp_back_z_cm,
            scalp_mid_z_cm=scalp_mid_z_cm,
            clearance_cm=clearance_cm,
            columns=cols,
            rows=rows,
            max_polar=max_polar,
            radii_cm=radii_cm,
            hair_fit_path=str(fit_path) if (fit_path and fit_path.is_file()) else None,
            hair_profile_path=str(profile_path) if (profile_path and profile_path.is_file()) else None,
        )

    # Repli sans hair-profile.json sur disque
    return SkullReference(
        target=target,
        head_center_cm=center_cm,
        crown_top_cm=center_cm[1] + 8.10 * scale,
        skull_width_cm=15.7 * scale,
        skull_depth_cm=19.2 * scale,
        scalp_back_z_cm=center_cm[2] - 9.1 * scale,
        scalp_mid_z_cm=center_cm[2] - 0.8 * scale,
        clearance_cm=clearance_cm,
        columns=0,
        rows=0,
        max_polar=2.4,
        radii_cm=None,
        hair_fit_path=str(fit_path) if (fit_path and fit_path.is_file()) else None,
        hair_profile_path=None,
    )


# ---------------------------------------------------------------------------
# Représentation interne d'un groom
# ---------------------------------------------------------------------------

@dataclass
class GroomData:
    strands: List[List[Vec3]]
    guide_families: Optional[List[int]] = None
    follicle_ids: Optional[List[int]] = None
    scalp_uv: Optional[List[Tuple[float, float]]] = None
    strand_colors: Optional[List[Vec3]] = None
    default_color: Vec3 = (0.28, 0.18, 0.12)
    default_thickness: float = 0.08  # cm (~0.8 mm pour visualisation strand)
    source_format: str = "demo"
    source_path: str = "demo"


# ---------------------------------------------------------------------------
# Lecteur pur Python `.npy` / `.npz` (zéro dépendance obligatoire)
# ---------------------------------------------------------------------------

_NPY_DTYPE_MAP: Dict[str, Tuple[str, int]] = {
    "<f2": ("<e", 2),
    "=f2": ("<e", 2),
    ">f2": (">e", 2),
    "<f4": ("<f", 4),
    "=f4": ("<f", 4),
    "|f4": ("<f", 4),
    ">f4": (">f", 4),
    "<f8": ("<d", 8),
    "=f8": ("<d", 8),
    ">f8": (">d", 8),
    "<i4": ("<i", 4),
    "=i4": ("<i", 4),
    ">i4": (">i", 4),
    "<i8": ("<q", 8),
    "=i8": ("<q", 8),
    ">i8": (">q", 8),
    "<u2": ("<H", 2),
    "=u2": ("<H", 2),
    ">u2": (">H", 2),
    "<u4": ("<I", 4),
    "=u4": ("<I", 4),
    ">u4": (">I", 4),
    "<u1": ("<B", 1),
    "|u1": ("<B", 1),
    "|i1": ("<b", 1),
    "|b1": ("<?", 1),
    "<i2": ("<h", 2),
    "=i2": ("<h", 2),
    ">i2": (">h", 2),
}


def _read_npy_pure(raw: bytes) -> Tuple[Tuple[int, ...], List[Any]]:
    """Décode un buffer `.npy` v1/v2/v3 numérique en `(shape, flat_values)` sans NumPy."""
    if len(raw) < 10 or raw[:6] != b"\x93NUMPY":
        raise ValueError("Signature .npy invalide.")
    major, minor = raw[6], raw[7]
    if major == 1:
        header_len = struct.unpack_from("<H", raw, 8)[0]
        offset = 10
    elif major in (2, 3):
        header_len = struct.unpack_from("<I", raw, 8)[0]
        offset = 12
    else:
        raise ValueError(f"Version .npy non supportée : {major}.{minor}")

    header_str = raw[offset : offset + header_len].decode("latin1" if major < 3 else "utf-8")
    header = ast.literal_eval(header_str)
    descr = str(header["descr"])
    fortran_order = bool(header["fortran_order"])
    shape = tuple(int(d) for d in header["shape"])

    if descr not in _NPY_DTYPE_MAP:
        raise ValueError(
            f"Type .npy non supporté en mode pur Python : {descr!r} (installez numpy pour les tableaux d'objets)."
        )
    fmt_char, itemsize = _NPY_DTYPE_MAP[descr]
    count = 1
    for dim in shape:
        count *= dim
    data_start = offset + header_len
    expected_bytes = count * itemsize
    if len(raw) - data_start < expected_bytes:
        raise ValueError(f"Données .npy tronquées ({len(raw) - data_start} < {expected_bytes} o).")

    endian = fmt_char[0]
    code = fmt_char[1]
    flat = list(struct.unpack_from(f"{endian}{count}{code}", raw, data_start))

    if fortran_order and len(shape) > 1:
        # Conversion Fortran (column-major) -> C (row-major)
        c_flat = [0] * count
        strides_f = [1] * len(shape)
        for i in range(1, len(shape)):
            strides_f[i] = strides_f[i - 1] * shape[i - 1]
        strides_c = [1] * len(shape)
        for i in range(len(shape) - 2, -1, -1):
            strides_c[i] = strides_c[i + 1] * shape[i + 1]
        for idx in range(count):
            rem = idx
            f_idx = 0
            for dim_i in range(len(shape)):
                coord = rem // strides_c[dim_i]
                rem %= strides_c[dim_i]
                f_idx += coord * strides_f[dim_i]
            c_flat[idx] = flat[f_idx]
        flat = c_flat

    return shape, flat


def _load_npz_arrays(path: Path) -> Dict[str, Tuple[Tuple[int, ...], List[Any]]]:
    """Charge toutes les entrées `.npy` d'un archive `.npz` (avec NumPy si présent, sinon pur Python)."""
    result: Dict[str, Tuple[Tuple[int, ...], List[Any]]] = {}
    if _np is not None:
        with _np.load(str(path), allow_pickle=True) as data:
            for key in data.files:
                arr = data[key]
                if arr.dtype == object:
                    result[key] = (tuple(int(d) for d in arr.shape), list(arr))
                else:
                    result[key] = (tuple(int(d) for d in arr.shape), arr.reshape(-1).tolist())
        return result

    with zipfile.ZipFile(str(path), "r") as zf:
        for name in zf.namelist():
            if not name.endswith(".npy"):
                continue
            key = name[:-4]
            try:
                result[key] = _read_npy_pure(zf.read(name))
            except ValueError:
                # Ignore les champs auxiliaires non numériques (ex. `meta.npy` en dtype `|O` dans SAFE-Hair).
                if key in ("points", "strands", "pts", "hair_points"):
                    raise
    return result


def _normalize_rgb(r: float, g: float, b: float) -> Vec3:
    if max(r, g, b) > 1.5:
        return (clamp(r / 255.0, 0.0, 1.0), clamp(g / 255.0, 0.0, 1.0), clamp(b / 255.0, 0.0, 1.0))
    return (clamp(r, 0.0, 1.0), clamp(g, 0.0, 1.0), clamp(b, 0.0, 1.0))


def load_safehair_npz(path: Path) -> GroomData:
    """Charge un fichier `.npz` SAFE-Hair (`points`/`strands`/`pts`, `guide_families`, `follicle_ids`, `scalp_uv`, `hair_color`)."""
    arrays = _load_npz_arrays(path)
    strands: List[List[Vec3]] = []

    pts_key = next((k for k in ("points", "strands", "pts", "hair_points") if k in arrays), None)
    if pts_key is None:
        raise ValueError(
            f"Archive .npz sans clé de géométrie reconnue (clés trouvées : {sorted(arrays.keys())})."
        )
    shape, flat = arrays[pts_key]

    if len(shape) == 3 and shape[2] >= 3:
        n_strands, n_pts, stride = shape[0], shape[1], shape[2]
        for s in range(n_strands):
            strand: List[Vec3] = []
            base_s = s * n_pts * stride
            for p in range(n_pts):
                i = base_s + p * stride
                strand.append((float(flat[i]), float(flat[i + 1]), float(flat[i + 2])))
            if len(strand) >= 2:
                strands.append(strand)
    elif len(shape) == 2 and shape[1] >= 3:
        # Tableau plat `(P, 3)` accompagné de `lengths` / `segments` / `strand_lengths`
        len_key = next((k for k in ("lengths", "strand_lengths", "num_points", "segments") if k in arrays), None)
        if len_key is None:
            raise ValueError("Tableau de points 2D sans clé `lengths` ou `segments`.")
        _, len_vals = arrays[len_key]
        is_segments = len_key == "segments"
        stride = shape[1]
        cursor = 0
        for raw_len in len_vals:
            cnt = int(raw_len) + (1 if is_segments else 0)
            strand = []
            for p in range(cnt):
                idx = (cursor + p) * stride
                if idx + 2 < len(flat):
                    strand.append((float(flat[idx]), float(flat[idx + 1]), float(flat[idx + 2])))
            cursor += cnt
            if len(strand) >= 2:
                strands.append(strand)
    elif len(shape) == 1 and flat and hasattr(flat[0], "__len__"):
        # Tableau d'objets de mèches de longueurs variables (via NumPy)
        for item in flat:
            strand = [(float(pt[0]), float(pt[1]), float(pt[2])) for pt in item]
            if len(strand) >= 2:
                strands.append(strand)
    else:
        raise ValueError(f"Forme non supportée pour `{pts_key}` : {shape}")

    if not strands:
        raise ValueError("Aucune mèche valide dans le fichier .npz.")

    n = len(strands)
    guide_families: Optional[List[int]] = None
    for gf_key in ("guide_families", "guide_id", "family_ids", "cluster_ids", "guide_ids"):
        if gf_key in arrays and len(arrays[gf_key][1]) >= n:
            guide_families = [int(v) for v in arrays[gf_key][1][:n]]
            break

    follicle_ids: Optional[List[int]] = None
    for fid_key in ("follicle_ids", "follicle_id"):
        if fid_key in arrays and len(arrays[fid_key][1]) >= n:
            follicle_ids = [int(v) for v in arrays[fid_key][1][:n]]
            break

    scalp_uv: Optional[List[Tuple[float, float]]] = None
    for uv_key in ("scalp_uv", "uv", "root_uv", "follicle_uv"):
        if uv_key in arrays:
            uv_shape, uv_flat = arrays[uv_key]
            if len(uv_shape) == 2 and uv_shape[0] >= n and uv_shape[1] >= 2:
                stride = uv_shape[1]
                scalp_uv = [(float(uv_flat[i * stride]), float(uv_flat[i * stride + 1])) for i in range(n)]
                break

    strand_colors: Optional[List[Vec3]] = None
    default_color: Vec3 = (0.28, 0.18, 0.12)
    for c_key in ("hair_color", "strand_colors", "colors", "color"):
        if c_key not in arrays:
            continue
        c_shape, c_flat = arrays[c_key]
        if len(c_shape) == 1 and c_shape[0] >= 3:
            default_color = _normalize_rgb(float(c_flat[0]), float(c_flat[1]), float(c_flat[2]))
            strand_colors = [default_color] * n
            break
        if len(c_shape) == 2 and c_shape[0] >= n and c_shape[1] >= 3:
            stride = c_shape[1]
            strand_colors = [
                _normalize_rgb(float(c_flat[i * stride]), float(c_flat[i * stride + 1]), float(c_flat[i * stride + 2]))
                for i in range(n)
            ]
            default_color = _mean_color(strand_colors)
            break
        if len(c_shape) == 3 and c_shape[0] >= n and c_shape[2] >= 3:
            pts_per = c_shape[1]
            stride = c_shape[2]
            strand_colors = []
            for s in range(n):
                mid = (s * pts_per + pts_per // 2) * stride
                strand_colors.append(
                    _normalize_rgb(float(c_flat[mid]), float(c_flat[mid + 1]), float(c_flat[mid + 2]))
                )
            default_color = _mean_color(strand_colors)
            break

    return GroomData(
        strands=strands,
        guide_families=guide_families,
        follicle_ids=follicle_ids,
        scalp_uv=scalp_uv,
        strand_colors=strand_colors,
        default_color=default_color,
        source_format="npz",
        source_path=str(path),
    )


def _mean_color(colors: Sequence[Vec3]) -> Vec3:
    if not colors:
        return (0.28, 0.18, 0.12)
    inv = 1.0 / len(colors)
    return (
        sum(c[0] for c in colors) * inv,
        sum(c[1] for c in colors) * inv,
        sum(c[2] for c in colors) * inv,
    )


# ---------------------------------------------------------------------------
# Lecteur & Écrivain binaire Cem Yuksel `.hair`
# ---------------------------------------------------------------------------

HAIR_HEADER_FMT = "<4sIIIIff3f88s"
HAIR_HEADER_SIZE = struct.calcsize(HAIR_HEADER_FMT)
assert HAIR_HEADER_SIZE == 128

HAIR_FLAG_SEGMENTS = 0x01
HAIR_FLAG_POINTS = 0x02
HAIR_FLAG_THICKNESS = 0x04
HAIR_FLAG_TRANSPARENCY = 0x08
HAIR_FLAG_COLOR = 0x10


def load_cem_yuksel_hair(path: Path) -> GroomData:
    """Lit un fichier binaire `.hair` au format Cem Yuksel (`cyHairFile`)."""
    raw = path.read_bytes()
    if len(raw) < HAIR_HEADER_SIZE:
        raise ValueError(f"Fichier .hair trop court ({len(raw)} < 128 o).")

    (
        sig,
        hair_count,
        point_count,
        flags,
        d_segments,
        d_thickness,
        _d_transparency,
        dr,
        dg,
        db,
        _info,
    ) = struct.unpack_from(HAIR_HEADER_FMT, raw, 0)

    if sig != b"HAIR":
        raise ValueError(f"Signature .hair invalide : {sig!r} (attendu b'HAIR').")
    if not (flags & HAIR_FLAG_POINTS):
        raise ValueError("Fichier .hair sans tableau de points (bit 0x02 absent).")

    offset = HAIR_HEADER_SIZE
    if flags & HAIR_FLAG_SEGMENTS:
        seg_bytes = hair_count * 2
        if offset + seg_bytes > len(raw):
            raise ValueError("Tableau segments .hair tronqué.")
        segments = list(struct.unpack_from(f"<{hair_count}H", raw, offset))
        offset += seg_bytes
    else:
        segments = [int(d_segments)] * hair_count

    expected_points = sum(s + 1 for s in segments)
    if expected_points != point_count:
        raise ValueError(
            f"Incohérence compteurs .hair : somme(segments+1)={expected_points} != point_count={point_count}."
        )

    pts_bytes = point_count * 3 * 4
    if offset + pts_bytes > len(raw):
        raise ValueError("Tableau points .hair tronqué.")
    pts_flat = struct.unpack_from(f"<{point_count * 3}f", raw, offset)
    offset += pts_bytes

    if flags & HAIR_FLAG_THICKNESS:
        offset += point_count * 4
    if flags & HAIR_FLAG_TRANSPARENCY:
        offset += point_count * 4

    colors_flat: Optional[Tuple[float, ...]] = None
    if flags & HAIR_FLAG_COLOR:
        col_bytes = point_count * 3 * 4
        if offset + col_bytes > len(raw):
            raise ValueError("Tableau couleurs .hair tronqué.")
        colors_flat = struct.unpack_from(f"<{point_count * 3}f", raw, offset)
        offset += col_bytes

    strands: List[List[Vec3]] = []
    strand_colors: Optional[List[Vec3]] = [] if colors_flat is not None else None
    cursor = 0
    for seg in segments:
        cnt = seg + 1
        strand: List[Vec3] = []
        for k in range(cnt):
            p_idx = (cursor + k) * 3
            strand.append((float(pts_flat[p_idx]), float(pts_flat[p_idx + 1]), float(pts_flat[p_idx + 2])))
        if len(strand) >= 2:
            strands.append(strand)
            if colors_flat is not None and strand_colors is not None:
                mid_idx = (cursor + cnt // 2) * 3
                strand_colors.append(
                    _normalize_rgb(
                        float(colors_flat[mid_idx]),
                        float(colors_flat[mid_idx + 1]),
                        float(colors_flat[mid_idx + 2]),
                    )
                )
        cursor += cnt

    default_color = _normalize_rgb(float(dr), float(dg), float(db))
    if strand_colors:
        default_color = _mean_color(strand_colors)

    return GroomData(
        strands=strands,
        strand_colors=strand_colors,
        default_color=default_color,
        default_thickness=float(d_thickness) if d_thickness > 0 else 0.08,
        source_format="hair",
        source_path=str(path),
    )


def write_cem_yuksel_hair(
    path: Path,
    groom: GroomData,
    info_text: str,
    coord_scale: float = 1.0,
) -> bytes:
    """Écrit un fichier `.hair` Cem Yuksel valide et retourne ses octets bruts."""
    strands = [s for s in groom.strands if len(s) >= 2]
    hair_count = len(strands)
    segments = [len(s) - 1 for s in strands]
    point_count = sum(len(s) for s in strands)
    uniform_segs = len(set(segments)) == 1
    d_segments = segments[0] if segments else 0

    has_colors = groom.strand_colors is not None and len(groom.strand_colors) == hair_count
    flags = HAIR_FLAG_POINTS
    if not uniform_segs:
        flags |= HAIR_FLAG_SEGMENTS
    if has_colors:
        flags |= HAIR_FLAG_COLOR

    info_bytes = info_text.encode("ascii", errors="replace")[:87]
    info_padded = info_bytes + b"\x00" * (88 - len(info_bytes))

    dr, dg, db = groom.default_color
    buf = io.BytesIO()
    buf.write(
        struct.pack(
            HAIR_HEADER_FMT,
            b"HAIR",
            hair_count,
            point_count,
            flags,
            d_segments,
            float(groom.default_thickness * coord_scale),
            0.0,
            float(dr),
            float(dg),
            float(db),
            info_padded,
        )
    )

    if flags & HAIR_FLAG_SEGMENTS:
        buf.write(struct.pack(f"<{hair_count}H", *segments))

    pts_flat: List[float] = []
    for strand in strands:
        for x, y, z in strand:
            pts_flat.append(x * coord_scale)
            pts_flat.append(y * coord_scale)
            pts_flat.append(z * coord_scale)
    buf.write(struct.pack(f"<{point_count * 3}f", *pts_flat))

    if has_colors and groom.strand_colors is not None:
        col_flat: List[float] = []
        for s_idx, strand in enumerate(strands):
            cr, cg, cb = groom.strand_colors[s_idx]
            for _ in strand:
                col_flat.append(cr)
                col_flat.append(cg)
                col_flat.append(cb)
        buf.write(struct.pack(f"<{point_count * 3}f", *col_flat))

    data = buf.getvalue()
    path.write_bytes(data)
    return data


# ---------------------------------------------------------------------------
# Générateur de groom synthétique `--demo` (ondulé / bouclé en repère USC m)
# ---------------------------------------------------------------------------

def generate_demo_groom(
    num_strands: int = 480,
    points_per_strand: int = 20,
    num_families: int = 48,
    seed: int = 42,
) -> GroomData:
    """Génère un groom bouclé/ondulé synthétique en mètres (repère USC) avec `guide_families`."""
    rng = random.Random(seed)
    # Tête synthétique style USC en mètres (proportions crâniennes réalistes)
    usc_center = (0.0, 1.70, 0.0)
    rx, ry, rz = 0.078, 0.085, 0.092

    # Génération de `num_families` centres de guides sur le scalp (hors visage frontal)
    family_centers: List[Tuple[float, float, float, float, float]] = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    f_idx = 0
    attempts = 0
    while len(family_centers) < num_families and attempts < num_families * 10:
        attempts += 1
        t = (attempts - 0.5) / (num_families * 1.35)
        # Angle polaire depuis le sommet (0 = sommet, ~1.55 = nuque/tempes)
        polar = math.acos(clamp(1.0 - 1.05 * t, -0.25, 0.999))
        az = (attempts * golden) % (2.0 * math.pi) - math.pi
        # Découpe du visage frontal (+Z, az proche de 0, polar > 0.62)
        if abs(az) < 0.72 and polar > 0.62:
            continue
        if abs(az) < 1.05 and polar > 1.02:
            continue
        length = 0.14 + 0.07 * (0.5 + 0.5 * math.cos(az - math.pi)) + rng.uniform(-0.015, 0.02)
        curl_amp = rng.uniform(0.005, 0.011)
        curl_freq = rng.uniform(2.2, 3.6)
        family_centers.append((az, polar, length, curl_amp, curl_freq))
        f_idx += 1

    strands: List[List[Vec3]] = []
    guide_families: List[int] = []
    follicle_ids: List[int] = []
    scalp_uv: List[Tuple[float, float]] = []
    strand_colors: List[Vec3] = []

    base_rgb = (0.31, 0.18, 0.12)  # Châtain chaud naturel
    for i in range(num_strands):
        fam = i % len(family_centers)
        az0, pol0, length0, curl_amp0, curl_freq0 = family_centers[fam]
        az = az0 + rng.uniform(-0.14, 0.14)
        pol = clamp(pol0 + rng.uniform(-0.09, 0.09), 0.04, 1.58)
        # Évite que des mèches perturbées tombent sur les yeux
        if abs(az) < 0.65 and pol > 0.65:
            pol = 0.58 + rng.uniform(-0.04, 0.04)

        sin_p = math.sin(pol)
        cos_p = math.cos(pol)
        nx = sin_p * math.sin(az)
        ny = cos_p
        nz = sin_p * math.cos(az)

        root = (
            usc_center[0] + nx * rx,
            usc_center[1] + ny * ry,
            usc_center[2] + nz * rz,
        )
        # Direction horizontale radiale vers l'extérieur pour le drapé naturel
        rad_xz = v_norm((nx, 0.0, nz), fallback=(0.0, 0.0, -1.0))
        side_xz = (-rad_xz[2], 0.0, rad_xz[0])

        length = length0 * rng.uniform(0.88, 1.12)
        curl_amp = curl_amp0 * rng.uniform(0.75, 1.25)
        curl_phase = fam * 0.9 + rng.uniform(-0.4, 0.4)
        lift = 0.014 + 0.010 * (1.0 - pol / 1.6)

        pts: List[Vec3] = []
        for k in range(points_per_strand):
            u = k / max(1, points_per_strand - 1)
            # Arc sortant du crâne puis retombée gravitaire + ondulation hélicoïdale
            out_push = lift * math.sin(min(1.0, u * 1.4) * math.pi * 0.65) + 0.022 * (u ** 1.2)
            drop = length * (0.15 * u + 0.85 * (u ** 1.35))
            wave_env = smoothstep(0.12, 0.45, u)
            angle = u * curl_freq0 * math.pi * 2.0 + curl_phase
            w_side = math.sin(angle) * curl_amp * wave_env
            w_out = math.cos(angle) * curl_amp * 0.65 * wave_env

            px = root[0] + rad_xz[0] * (out_push + w_out) + side_xz[0] * w_side
            py = root[1] + ny * (0.008 * math.sin(u * math.pi)) - drop
            pz = root[2] + rad_xz[2] * (out_push + w_out) + side_xz[2] * w_side
            pts.append((px, py, pz))

        strands.append(pts)
        guide_families.append(fam)
        follicle_ids.append(i)
        scalp_uv.append(((az + math.pi) / (2.0 * math.pi), pol / math.pi))
        jitter = rng.uniform(-0.03, 0.03)
        strand_colors.append(
            (
                clamp(base_rgb[0] + jitter, 0.02, 0.98),
                clamp(base_rgb[1] + jitter * 0.7, 0.02, 0.98),
                clamp(base_rgb[2] + jitter * 0.5, 0.02, 0.98),
            )
        )

    return GroomData(
        strands=strands,
        guide_families=guide_families,
        follicle_ids=follicle_ids,
        scalp_uv=scalp_uv,
        strand_colors=strand_colors,
        default_color=base_rgb,
        default_thickness=0.0008,  # m (0.8 mm) -> 0.08 cm après recalage
        source_format="demo",
        source_path="--demo",
    )


# ---------------------------------------------------------------------------
# Recalage automatique USC / SAFE-Hair -> MetaHuman (cm) + clamp anti-crâne
# ---------------------------------------------------------------------------

@dataclass
class RecalibrationStats:
    units_detected: str
    unit_scale_to_cm: float
    fit_scale: float
    translation_cm: Vec3
    points_clamped: int
    max_push_cm: float


def compute_bounds(strands: Sequence[Sequence[Vec3]]) -> Tuple[Vec3, Vec3]:
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    for strand in strands:
        for x, y, z in strand:
            if x < min_x:
                min_x = x
            if y < min_y:
                min_y = y
            if z < min_z:
                min_z = z
            if x > max_x:
                max_x = x
            if y > max_y:
                max_y = y
            if z > max_z:
                max_z = z
    return (min_x, min_y, min_z), (max_x, max_y, max_z)


def recalibrate_to_metahuman(
    groom: GroomData,
    skull: SkullReference,
    source_units: str = "auto",
    auto_fit_scale: bool = True,
) -> Tuple[GroomData, RecalibrationStats]:
    """Convertit les unités vers cm MetaHuman, centre le scalp sur le crâne et empêche la pénétration."""
    roots = [s[0] for s in groom.strands if s]
    r_xs = [p[0] for p in roots]
    r_ys = [p[1] for p in roots]
    r_zs = [p[2] for p in roots]
    span_x = max(r_xs) - min(r_xs)
    span_z = max(r_zs) - min(r_zs)
    root_span = max(span_x, span_z, 1e-6)

    if source_units == "auto":
        if root_span < 1.0:
            detected, unit_scale = "m", 100.0
        elif root_span > 50.0:
            detected, unit_scale = "mm", 0.1
        else:
            detected, unit_scale = "cm", 1.0
    elif source_units == "m":
        detected, unit_scale = "m", 100.0
    elif source_units == "mm":
        detected, unit_scale = "mm", 0.1
    else:
        detected, unit_scale = "cm", 1.0

    # Échelle douce d'adaptation au crâne cible basée sur la largeur latérale symétrique du scalp
    width_cm = span_x * unit_scale
    target_width_cm = skull.skull_width_cm + 2.0 * skull.clearance_cm
    if auto_fit_scale and width_cm > 1e-3:
        raw_fit = target_width_cm / width_cm
        # Si déjà à moins de 6 % du crâne cible, préserve l'échelle exacte (idempotence roundtrip)
        fit_scale = 1.0 if abs(raw_fit - 1.0) < 0.06 else clamp(raw_fit, 0.72, 1.38)
    else:
        fit_scale = 1.0

    total_scale = unit_scale * fit_scale

    # Centrage anatomique sur le crâne MetaHuman :
    # - X : centré symétriquement sur head_center_cm.x
    # - Y : 98e percentile des racines posé sur crown_top_cm + clearance_cm
    # - Z : occiput (2e percentile des racines en Z) calé sur scalp_back_z_cm - clearance_cm
    root_cx = 0.5 * (min(r_xs) + max(r_xs)) * total_scale
    sorted_ry = sorted(y * total_scale for y in r_ys)
    sorted_rz = sorted(z * total_scale for z in r_zs)
    crown_src = sorted_ry[min(len(sorted_ry) - 1, int(0.98 * len(sorted_ry)))]
    back_z_src = sorted_rz[max(0, int(0.02 * len(sorted_rz)))]

    tx = skull.head_center_cm[0] - root_cx
    ty = (skull.crown_top_cm + skull.clearance_cm) - crown_src
    tz = (skull.scalp_back_z_cm - skull.clearance_cm) - back_z_src

    # Si le groom est déjà aligné à < 1.5 cm en X/Y/Z (roundtrip .hair), conserve sa position exacte
    if (
        detected == "cm"
        and abs(fit_scale - 1.0) < 1e-4
        and abs(tx) < 1.5
        and abs(ty) < 1.5
        and abs(tz) < 2.0
    ):
        tx = ty = tz = 0.0

    points_clamped = 0
    max_push_cm = 0.0
    recalibrated_strands: List[List[Vec3]] = []
    hc = skull.head_center_cm
    y_clamp_min = hc[1] - 5.2

    for strand in groom.strands:
        out_strand: List[Vec3] = []
        for x, y, z in strand:
            px = x * total_scale + tx
            py = y * total_scale + ty
            pz = z * total_scale + tz

            if py > y_clamp_min:
                dx = px - hc[0]
                dy = py - hc[1]
                dz = pz - hc[2]
                r = math.sqrt(dx * dx + dy * dy + dz * dz)
                skull_r, polar = skull.sample_radius_cm((px, py, pz))
                if polar < SCALP_POLAR_MAX and r > 1e-6:
                    target_r = skull_r + skull.clearance_cm
                    if r < target_r:
                        push = min(MAX_SKULL_PUSH_CM, target_r - r)
                        inv_r = 1.0 / r
                        px += dx * inv_r * push
                        py += dy * inv_r * push
                        pz += dz * inv_r * push
                        points_clamped += 1
                        if push > max_push_cm:
                            max_push_cm = push
            out_strand.append((px, py, pz))
        recalibrated_strands.append(out_strand)

    recal_groom = GroomData(
        strands=recalibrated_strands,
        guide_families=groom.guide_families,
        follicle_ids=groom.follicle_ids,
        scalp_uv=groom.scalp_uv,
        strand_colors=groom.strand_colors,
        default_color=groom.default_color,
        default_thickness=clamp(groom.default_thickness * total_scale, 0.03, 0.25),
        source_format=groom.source_format,
        source_path=groom.source_path,
    )
    stats = RecalibrationStats(
        units_detected=detected,
        unit_scale_to_cm=unit_scale,
        fit_scale=fit_scale,
        translation_cm=(tx, ty, tz),
        points_clamped=points_clamped,
        max_push_cm=max_push_cm,
    )
    return recal_groom, stats


# ---------------------------------------------------------------------------
# Construction des rubans / hair cards à partir des mèches ou guide_families
# ---------------------------------------------------------------------------

def clip_strand_length(groom: GroomData, skull: SkullReference, max_drop_cm: float, seed: int) -> GroomData:
    """Coupe chaque mèche là où elle descend sous `centre de la tête - max_drop_cm`.

    SAFE-Hair invente l'arrière de la coiffure, invisible sur le portrait : sur une coupe
    courte, quelques mèches peuvent y pendre bien plus bas que le reste. Le seuil varie de
    ±1 cm par mèche (graine fixe) pour garder une pointe effilée plutôt qu'une coupe droite.
    Les mèches réduites à moins de deux points sont retirées avec leurs attributs.
    """
    rng = random.Random(seed)
    base = skull.head_center_cm[1] - max_drop_cm
    keep: List[int] = []
    strands: List[List[Vec3]] = []
    for i, strand in enumerate(groom.strands):
        y_min = base + rng.uniform(-1.0, 1.0)
        out: List[Vec3] = [strand[0]] if strand else []
        for a, b in zip(strand, strand[1:]):
            if b[1] >= y_min:
                out.append(b)
                continue
            if a[1] > y_min:
                t = (a[1] - y_min) / (a[1] - b[1])
                out.append(v_lerp(a, b, t))
            break
        if len(out) >= 2:
            keep.append(i)
            strands.append(out)

    def pick(values):
        return [values[i] for i in keep] if values is not None and len(values) == len(groom.strands) else values

    return GroomData(
        strands=strands,
        guide_families=pick(groom.guide_families),
        follicle_ids=pick(groom.follicle_ids),
        scalp_uv=pick(groom.scalp_uv),
        strand_colors=pick(groom.strand_colors),
        default_color=groom.default_color,
        default_thickness=groom.default_thickness,
        source_format=groom.source_format,
        source_path=groom.source_path,
    )


def resample_polyline(pts: Sequence[Vec3], count: int) -> List[Vec3]:
    """Rééchantillonne une polyligne en `count` sommets espacés uniformément par abscisse curviligne."""
    if len(pts) == count:
        return list(pts)
    if len(pts) < 2:
        return [pts[0]] * count if pts else [(0.0, 0.0, 0.0)] * count

    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + v_len(v_sub(pts[i], pts[i - 1])))
    total = cum[-1]
    if total <= 1e-9:
        return [pts[0]] * count

    out: List[Vec3] = []
    seg = 0
    for k in range(count):
        target_d = (k / max(1, count - 1)) * total
        while seg + 1 < len(cum) - 1 and cum[seg + 1] < target_d:
            seg += 1
        d0, d1 = cum[seg], cum[seg + 1]
        t = 0.0 if d1 <= d0 else clamp((target_d - d0) / (d1 - d0), 0.0, 1.0)
        out.append(v_lerp(pts[seg], pts[seg + 1], t))
    return out


@dataclass
class HairCardSpec:
    centerline: List[Vec3]
    half_width_cm: float
    atlas_col: int


def build_card_specs(
    groom: GroomData,
    skull: SkullReference,
    max_cards: int,
    segments: int,
) -> List[HairCardSpec]:
    """Regroupe les mèches (via `guide_families`, `scalp_uv` ou regroupement angulaire) en rubans."""
    n = len(groom.strands)
    if n == 0:
        return []
    sample_pts = segments + 1
    hc = skull.head_center_cm

    # Regroupement en familles
    groups: Dict[int, List[int]] = {}
    if groom.guide_families is not None and len(groom.guide_families) == n:
        for i, fam in enumerate(groom.guide_families):
            groups.setdefault(fam, []).append(i)
    elif groom.scalp_uv is not None and len(groom.scalp_uv) == n:
        grid_side = max(4, int(math.sqrt(max(16, max_cards))))
        for i, (u, v) in enumerate(groom.scalp_uv):
            gx = clamp(int(u * grid_side), 0, grid_side - 1)
            gy = clamp(int(v * grid_side), 0, grid_side - 1)
            groups.setdefault(gy * grid_side + gx, []).append(i)
    else:
        # Partitionnement angulaire déterministe sur le scalp
        az_bins = max(8, int(math.sqrt(max(16, max_cards) * 2)))
        pol_bins = max(4, max(16, max_cards) // az_bins)
        for i, strand in enumerate(groom.strands):
            r0 = strand[0]
            dx, dy, dz = r0[0] - hc[0], r0[1] - hc[1], r0[2] - hc[2]
            dist = max(1e-6, math.sqrt(dx * dx + dy * dy + dz * dz))
            az = (math.atan2(dx, dz) + math.pi) / (2.0 * math.pi)
            pol = math.acos(clamp(dy / dist, -1.0, 1.0)) / math.pi
            bx = min(az_bins - 1, max(0, int(az * az_bins)))
            by = min(pol_bins - 1, max(0, int(pol * pol_bins)))
            groups.setdefault(by * az_bins + bx, []).append(i)

    group_keys = sorted(groups.keys())
    if len(group_keys) > max_cards:
        # Sélection stratifiée pour respecter strictement le budget `--max-cards`
        step = len(group_keys) / float(max_cards)
        selected_keys = [group_keys[int(i * step)] for i in range(max_cards)]
    else:
        selected_keys = group_keys

    # Si `len(selected_keys) < max_cards`, on peut répartir quelques cartes supplémentaires
    # sur les familles les plus peuplées pour enrichir la silhouette tout en restant <= max_cards.
    cards_per_group: Dict[int, int] = {k: 1 for k in selected_keys}
    remaining = max(0, max_cards - len(selected_keys))
    if remaining > 0 and selected_keys:
        by_size = sorted(selected_keys, key=lambda k: (-len(groups[k]), k))
        for k in by_size:
            if remaining <= 0:
                break
            g_size = len(groups[k])
            extra = min(remaining, min(3, max(0, (g_size // 4) - 1)))
            if extra > 0:
                cards_per_group[k] += extra
                remaining -= extra

    specs: List[HairCardSpec] = []
    for g_idx, k in enumerate(selected_keys):
        member_indices = groups[k]
        resampled = [resample_polyline(groom.strands[i], sample_pts) for i in member_indices]
        # Centre moyen de la famille
        mean_line: List[Vec3] = []
        inv_m = 1.0 / len(resampled)
        for p in range(sample_pts):
            sx = sum(line[p][0] for line in resampled) * inv_m
            sy = sum(line[p][1] for line in resampled) * inv_m
            sz = sum(line[p][2] for line in resampled) * inv_m
            mean_line.append((sx, sy, sz))

        # Largeur naturelle issue de la dispersion latérale de la famille (bornée à [0.65, 1.55] cm demi-largeur)
        spread_acc = 0.0
        for line in resampled:
            mid = sample_pts // 2
            spread_acc += v_len(v_sub(line[mid], mean_line[mid]))
        mean_spread = spread_acc * inv_m
        base_half_w = clamp(mean_spread * 0.85 + 0.45, 0.55, 1.45)

        n_cards = cards_per_group[k]
        if n_cards == 1:
            # Choix de colonne d'atlas selon la distance au crâne (intérieur dense vs extérieur aérien)
            mid_pt = mean_line[sample_pts // 2]
            r_mid = v_len(v_sub(mid_pt, hc))
            skull_r, _ = skull.sample_radius_cm(mid_pt)
            gap = r_mid - skull_r
            col = 0 if gap < 1.2 else (1 if gap < 2.4 else (2 if gap < 3.6 else 3))
            specs.append(HairCardSpec(centerline=mean_line, half_width_cm=base_half_w, atlas_col=col))
        else:
            # 1 carte guide principale + (n_cards - 1) sous-cartes sur des mèches représentatives
            specs.append(HairCardSpec(centerline=mean_line, half_width_cm=base_half_w * 0.92, atlas_col=g_idx % 2))
            step_m = max(1, len(resampled) // n_cards)
            for c in range(1, n_cards):
                rep = resampled[min(len(resampled) - 1, c * step_m)]
                # Lissage léger vers la guide pour éviter les mèches isolées trop erratiques
                blended = [v_lerp(rep[p], mean_line[p], 0.25) for p in range(sample_pts)]
                col = 2 if (c % 2 == 1) else 3
                specs.append(
                    HairCardSpec(
                        centerline=blended,
                        half_width_cm=clamp(base_half_w * 0.72, 0.45, 1.15),
                        atlas_col=col,
                    )
                )

    return specs[:max_cards]


def build_strand_card_specs(
    groom: GroomData,
    skull: SkullReference,
    max_cards: int,
    segments: int,
) -> List[HairCardSpec]:
    """`strand-cards-v1` : une carte par mèche réelle, choisie par répartition uniforme des racines.

    Le mode « familles » moyenne les mèches d'une famille ; au sommet, les familles partent
    des deux côtés de la raie et leur moyenne quitte le crâne, d'où un sommet dégarni.
    Ici, aucune moyenne : chaque carte suit une vraie mèche, et les racines sont tirées
    à tour de rôle dans des secteurs de 5° × 10° du crâne pour que tout le cuir chevelu
    occupé par des mèches reçoive des cartes.
    """
    n = len(groom.strands)
    if n == 0:
        return []
    sample_pts = segments + 1
    hc = skull.head_center_cm

    bins: Dict[Tuple[int, int], List[int]] = {}
    for i, strand in enumerate(groom.strands):
        if len(strand) < 2:
            continue
        r0 = strand[0]
        dx, dy, dz = r0[0] - hc[0], r0[1] - hc[1], r0[2] - hc[2]
        dist = max(1e-6, math.sqrt(dx * dx + dy * dy + dz * dz))
        pol = math.degrees(math.acos(clamp(dy / dist, -1.0, 1.0)))
        az = math.degrees(math.atan2(dx, dz)) % 360.0
        bins.setdefault((int(pol // 5.0), int(az // 10.0)), []).append(i)

    # Ordre déterministe : chaque secteur donne ses mèches espacées régulièrement, tour par tour.
    queues: List[List[int]] = []
    for key in sorted(bins.keys()):
        members = bins[key]
        count = len(members)
        order: List[int] = []
        stride = 1
        while stride * 2 <= count:
            stride *= 2
        seen = set()
        step = stride
        while step >= 1:
            for start in range(0, count, step):
                if start not in seen:
                    seen.add(start)
                    order.append(members[start])
            step //= 2
        queues.append(order)

    chosen: List[int] = []
    depth = 0
    while len(chosen) < max_cards:
        progressed = False
        for q in queues:
            if depth < len(q):
                chosen.append(q[depth])
                progressed = True
                if len(chosen) >= max_cards:
                    break
        if not progressed:
            break
        depth += 1

    specs: List[HairCardSpec] = []
    for rank, idx in enumerate(chosen):
        line = resample_polyline(groom.strands[idx], sample_pts)
        mid_pt = line[sample_pts // 2]
        gap = v_len(v_sub(mid_pt, hc)) - skull.sample_radius_cm(mid_pt)[0]
        col = 0 if gap < 1.2 else (1 if gap < 2.4 else (2 if gap < 3.6 else 3))
        # Largeur alternée pour varier les épaisseurs de mèches.
        half_w = 0.62 if rank % 3 else 0.8
        specs.append(HairCardSpec(centerline=line, half_width_cm=half_w, atlas_col=col))
    return specs


# ---------------------------------------------------------------------------
# Exportateur glTF 2.0 binaire (`.glb`) aligné sur `bob.glb` & `avatar-hair.ts`
# ---------------------------------------------------------------------------

@dataclass
class GlbBuildStats:
    cards: int
    vertices: int
    triangles: int
    bounds_cm: Tuple[Vec3, Vec3]
    bytes_written: int
    sha256: str


def _outside_skull(pos: Vec3, skull: SkullReference) -> Vec3:
    """Les bords d'une carte s'écartent de la ligne centrale de ±largeur : sur une mèche
    plaquée, un bord peut passer sous le profil du crâne. On le repousse radialement à la
    même distance que les mèches (profil + clearance), sans plafond."""
    hc = skull.head_center_cm
    dx, dy, dz = pos[0] - hc[0], pos[1] - hc[1], pos[2] - hc[2]
    r = math.sqrt(dx * dx + dy * dy + dz * dz)
    if r < 1e-6:
        return pos
    skull_r, polar = skull.sample_radius_cm(pos)
    target_r = skull_r + skull.clearance_cm
    if polar >= SCALP_POLAR_MAX or r >= target_r:
        return pos
    k = target_r / r
    return (hc[0] + dx * k, hc[1] + dy * k, hc[2] + dz * k)


def build_hair_cards_glb(
    path: Path,
    specs: Sequence[HairCardSpec],
    skull: SkullReference,
    dominant_color: Vec3,
    mesh_name: str,
) -> GlbBuildStats:
    """Génère un fichier `.glb` glTF 2.0 complet avec POSITION, NORMAL, TEXCOORD_0, TANGENT et indices."""
    positions: List[float] = []
    normals: List[float] = []
    uvs: List[float] = []
    tangents: List[float] = []
    indices: List[int] = []

    min_p = [float("inf"), float("inf"), float("inf")]
    max_p = [float("-inf"), float("-inf"), float("-inf")]

    hc = skull.head_center_cm
    atlas_cols = 4
    margin_u = 0.01

    for card_idx, spec in enumerate(specs):
        pts = spec.centerline
        m = len(pts)
        if m < 2:
            continue

        col = spec.atlas_col % atlas_cols
        u0 = (col / atlas_cols) + margin_u
        u1 = ((col + 1) / atlas_cols) - margin_u

        base_vert = len(positions) // 3
        prev_n: Optional[Vec3] = None

        # Légère rotation azimutale alternée entre cartes d'une même famille pour le volume en vue rasante
        twist_angle = ((card_idx % 3) - 1) * 0.24
        cos_tw = math.cos(twist_angle)
        sin_tw = math.sin(twist_angle)

        for k in range(m):
            v_coord = k / float(m - 1)
            p = pts[k]
            if k == 0:
                d_raw = v_sub(pts[1], pts[0])
            elif k == m - 1:
                d_raw = v_sub(pts[m - 1], pts[m - 2])
            else:
                d_raw = v_sub(pts[k + 1], pts[k - 1])
            d_dir = v_norm(d_raw, fallback=(0.0, -1.0, 0.0))

            # Normale sortante du crâne orthogonale à la direction de la mèche (transport parallèle)
            rad = v_norm(v_sub(p, hc), fallback=(0.0, 0.0, 1.0))
            if prev_n is not None:
                rad = v_norm(v_lerp(rad, prev_n, 0.45), fallback=rad)
            n_proj = v_sub(rad, v_scale(d_dir, v_dot(rad, d_dir)))
            if v_len(n_proj) < 1e-5:
                alt = (1.0, 0.0, 0.0) if abs(d_dir[0]) < 0.8 else (0.0, 0.0, 1.0)
                n_proj = v_sub(alt, v_scale(d_dir, v_dot(alt, d_dir)))
            n_base = v_norm(n_proj, fallback=(0.0, 0.0, 1.0))

            # Repère droit : T = normalize(cross(D, N)), B = cross(N, T) * (+1) = +D (racine -> pointe)
            t_base = v_norm(v_cross(d_dir, n_base), fallback=(1.0, 0.0, 0.0))
            # Inclinaison volumétrique douce autour de l'axe de la mèche D
            n_vec = v_norm(v_add(v_scale(n_base, cos_tw), v_scale(t_base, sin_tw)), fallback=n_base)
            t_vec = v_norm(v_cross(d_dir, n_vec), fallback=t_base)
            n_vec = v_norm(v_cross(t_vec, d_dir), fallback=n_vec)
            prev_n = n_vec

            # Profil de largeur : légèrement pincé à la racine, plein au milieu, affiné à la pointe
            taper = (0.72 + 0.28 * smoothstep(0.0, 0.18, v_coord)) * (1.0 - 0.48 * smoothstep(0.65, 1.0, v_coord))
            hw = spec.half_width_cm * taper

            left = _outside_skull(v_sub(p, v_scale(t_vec, hw)), skull)
            right = _outside_skull(v_add(p, v_scale(t_vec, hw)), skull)

            for pos, u_val in ((left, u0), (right, u1)):
                positions.extend(pos)
                normals.extend(n_vec)
                uvs.append(u_val)
                uvs.append(v_coord)
                # TANGENT VEC4 : xyz = +U, w = +1.0 => cross(N, T) * w = +D (+V)
                tangents.extend((t_vec[0], t_vec[1], t_vec[2], 1.0))
                for axis in range(3):
                    if pos[axis] < min_p[axis]:
                        min_p[axis] = pos[axis]
                    if pos[axis] > max_p[axis]:
                        max_p[axis] = pos[axis]

        for k in range(m - 1):
            a = base_vert + k * 2
            b = a + 1
            c = a + 2
            d = a + 3
            # (R - L) x (L_next - L) = T x D = +N (face avant orientée vers l'extérieur)
            indices.extend((a, b, c, b, d, c))

    vert_count = len(positions) // 3
    index_count = len(indices)
    if vert_count == 0 or index_count == 0:
        raise ValueError("Aucune géométrie de hair cards générée.")

    # Empaquetage du buffer binaire BIN (aligné sur 4 octets)
    bin_parts: List[bytes] = []
    buffer_views: List[Dict[str, Any]] = []
    accessors: List[Dict[str, Any]] = []
    byte_offset = 0

    def append_chunk(raw_bytes: bytes, target: int) -> int:
        nonlocal byte_offset
        view_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": byte_offset,
                "byteLength": len(raw_bytes),
                "target": target,
            }
        )
        bin_parts.append(raw_bytes)
        byte_offset += len(raw_bytes)
        pad = (4 - (byte_offset % 4)) % 4
        if pad:
            bin_parts.append(b"\x00" * pad)
            byte_offset += pad
        return view_idx

    # 0: POSITION (ARRAY_BUFFER = 34962, FLOAT = 5126)
    pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
    bv_pos = append_chunk(pos_bytes, 34962)
    accessors.append(
        {
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC3",
            "min": [float(min_p[0]), float(min_p[1]), float(min_p[2])],
            "max": [float(max_p[0]), float(max_p[1]), float(max_p[2])],
        }
    )

    # 1: NORMAL
    norm_bytes = struct.pack(f"<{len(normals)}f", *normals)
    bv_norm = append_chunk(norm_bytes, 34962)
    accessors.append(
        {
            "bufferView": bv_norm,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC3",
        }
    )

    # 2: TEXCOORD_0
    uv_bytes = struct.pack(f"<{len(uvs)}f", *uvs)
    bv_uv = append_chunk(uv_bytes, 34962)
    accessors.append(
        {
            "bufferView": bv_uv,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC2",
        }
    )

    # 3: TANGENT (VEC4)
    tang_bytes = struct.pack(f"<{len(tangents)}f", *tangents)
    bv_tang = append_chunk(tang_bytes, 34962)
    accessors.append(
        {
            "bufferView": bv_tang,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC4",
        }
    )

    # 4: INDICES (ELEMENT_ARRAY_BUFFER = 34963)
    if vert_count <= 65535:
        idx_bytes = struct.pack(f"<{index_count}H", *indices)
        idx_comp = 5123  # UNSIGNED_SHORT
    else:
        idx_bytes = struct.pack(f"<{index_count}I", *indices)
        idx_comp = 5125  # UNSIGNED_INT
    bv_idx = append_chunk(idx_bytes, 34963)
    accessors.append(
        {
            "bufferView": bv_idx,
            "componentType": idx_comp,
            "count": index_count,
            "type": "SCALAR",
        }
    )

    bin_blob = b"".join(bin_parts)
    cr, cg, cb = dominant_color

    gltf_json: Dict[str, Any] = {
        "asset": {
            "version": "2.0",
            "generator": "Makeup Lab 3D SAFE-Hair Bridge (Lot 42b)",
        },
        "scene": 0,
        "scenes": [{"name": "SafeHairScene", "nodes": [0]}],
        "nodes": [
            {
                "name": f"{mesh_name}_CardsMesh_LOD0",
                "mesh": 0,
                # Convention identique à bob.glb et ada.glb : sommets en cm MetaHuman,
                # échelle nœud 0.01 -> mètres en espace monde Three.js / hair-skull-fit-v2.
                "scale": [0.01, 0.01, 0.01],
                "extras": {"currentUVSet": "map1", "units": "cm", "source": "SAFE-Hair"},
            }
        ],
        "materials": [
            {
                "name": "SafeHair_Cards",
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [round(cr, 4), round(cg, 4), round(cb, 4), 1.0],
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.5,
                },
                "extras": {"makeupSurface": "hair"},
            }
        ],
        "meshes": [
            {
                "name": f"{mesh_name}_Cards",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": 0,
                            "NORMAL": 1,
                            "TEXCOORD_0": 2,
                            "TANGENT": 3,
                        },
                        "indices": 4,
                        "material": 0,
                        "mode": 4,
                    }
                ],
            }
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf_json, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    if json_pad:
        json_bytes += b" " * json_pad

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    glb_buf = io.BytesIO()
    glb_buf.write(struct.pack("<4sII", b"glTF", 2, total_length))
    glb_buf.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))  # JSON
    glb_buf.write(json_bytes)
    glb_buf.write(struct.pack("<II", len(bin_blob), 0x004E4942))  # BIN\0
    glb_buf.write(bin_blob)

    glb_bytes = glb_buf.getvalue()
    path.write_bytes(glb_bytes)
    return GlbBuildStats(
        cards=len(specs),
        vertices=vert_count,
        triangles=index_count // 3,
        bounds_cm=((min_p[0], min_p[1], min_p[2]), (max_p[0], max_p[1], max_p[2])),
        bytes_written=len(glb_bytes),
        sha256=sha256_bytes(glb_bytes),
    )


# ---------------------------------------------------------------------------
# Encodeur PNG RGBA8 pur Python (zlib) + Générateur d'atlas Tangent / Attribute
# ---------------------------------------------------------------------------

def encode_png_rgba8(width: int, height: int, rgba_bytes: bytes) -> bytes:
    """Encode un buffer RGBA8 (`width * height * 4` octets) en PNG standard sans dépendance externe."""
    expected = width * height * 4
    if len(rgba_bytes) != expected:
        raise ValueError(f"Taille buffer RGBA invalide ({len(rgba_bytes)} != {expected}).")

    def make_chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    row_stride = width * 4
    raw = bytearray((row_stride + 1) * height)
    mv = memoryview(rgba_bytes)
    dst_pos = 0
    for y in range(height):
        raw[dst_pos] = 0  # Filtre PNG 0 (None)
        dst_pos += 1
        src_start = y * row_stride
        raw[dst_pos : dst_pos + row_stride] = mv[src_start : src_start + row_stride]
        dst_pos += row_stride

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    return (
        b"\x89PNG\r\n\x1a\n"
        + make_chunk(b"IHDR", ihdr)
        + make_chunk(b"IDAT", idat)
        + make_chunk(b"IEND", b"")
    )


def generate_hair_atlases(
    attribute_path: Path,
    tangent_path: Path,
    size: int = 512,
    seed: int = 42,
) -> Tuple[Tuple[int, str], Tuple[int, str]]:
    """Génère les atlas `<nom>-attribute.png` et `<nom>-tangent.png` alignés sur `hair-shading.ts`.

    Conventions vérifiées dans `apps/web-studio/src/hair-shading.ts` et `avatar-hair.ts` :
    - `uvConvention = 'gltf-flipY-false'` : ligne `y = 0` = racine (`v = 0`), ligne `y = size - 1` = pointe (`v = 1`).
    - `Attribute.png` (RGBA8 linéaire) :
        R = couverture alpha des fibres multi-brins [0..255]
        G = profondeur / occlusion racine [0..255]
        B = variation aléatoire constante par fibre [0..255]
        A = 255 partout (évite la perte RGB par prémultiplication canvas)
    - `Tangent.png` (RGBA8 linéaire) :
        R = tx * 0.5 + 0.5 (déviation latérale le long de T)
        G = -ty * 0.5 + 0.5 (inversé une fois car `hair-shading.ts` applique `-(g*2-1)` pour glTF V)
        B = tz * 0.5 + 0.5 (relief cylindrique subtil)
        A = coordonnée racine (0) -> pointe (255)
    """
    w = h = size
    attr = bytearray(w * h * 4)
    tang = bytearray(w * h * 4)

    # Initialisation des fonds propres :
    # Attribute : R=0 (transparent), G=70 (occlusion profonde), B=128 (neutre), A=255
    # Tangent   : R=128 (tx=0), G=0 (ty=+1 le long de +V), B=128 (tz=0), A=round(v*255)
    inv_hm1 = 1.0 / max(1, h - 1)
    for y in range(h):
        a_tip = int(round((y * inv_hm1) * 255.0))
        row_off = y * w * 4
        # Construction d'une ligne modèle répétée en C (très rapide en pur Python)
        attr_row = bytes((0, 70, 128, 255)) * w
        tang_row = bytes((128, 0, 128, a_tip)) * w
        attr[row_off : row_off + w * 4] = attr_row
        tang[row_off : row_off + w * 4] = tang_row

    rng = random.Random(seed)
    # 4 bandes verticales dans l'atlas : 0 dense (base), 1 médium, 2 ondulé, 3 aérien (pointes/silhouette)
    strip_configs = (
        (46, 0.92, 0.012, 1.8),  # Bande 0 : dense
        (38, 0.86, 0.022, 2.3),  # Bande 1 : médium souple
        (32, 0.80, 0.034, 3.0),  # Bande 2 : ondulé / bouclé
        (24, 0.72, 0.042, 3.4),  # Bande 3 : mèches fines / lisière
    )
    strip_w = w / 4.0
    px_scale = size / 512.0

    for col, (strand_count, fill_width, max_amp_u, max_freq) in enumerate(strip_configs):
        x_left = col * strip_w
        x_pad = strip_w * 0.06
        usable_w = strip_w - 2.0 * x_pad

        # Génère et trie les brins par profondeur croissante (arrière -> avant)
        fibres = []
        for idx in range(strand_count):
            depth = (idx + rng.uniform(0.0, 0.7)) / float(strand_count)
            base_frac = (idx + 0.5) / float(strand_count)
            x0 = x_left + x_pad + clamp(base_frac + rng.uniform(-0.08, 0.08), 0.02, 0.98) * usable_w * fill_width + usable_w * (1.0 - fill_width) * 0.5
            amp_px = rng.uniform(0.25, 1.0) * max_amp_u * w
            freq = rng.uniform(0.65, 1.0) * max_freq
            phase = rng.uniform(0.0, math.tau)
            v_start = rng.uniform(0.0, 0.05) if col >= 2 else 0.0
            v_end = rng.uniform(0.68, 1.0) if (idx % 3 == 0) else rng.uniform(0.86, 1.0)
            half_w_px = rng.uniform(1.15, 2.25) * px_scale
            fibre_seed = int(round(rng.uniform(0.06, 0.96) * 255.0))
            fibres.append((depth, x0, amp_px, freq, phase, v_start, v_end, half_w_px, fibre_seed))
        fibres.sort(key=lambda item: item[0])

        x_min_col = int(math.floor(x_left + 1))
        x_max_col = int(math.ceil(x_left + strip_w - 1))

        for depth, x0, amp_px, freq, phase, v_start, v_end, half_w_px, fibre_seed in fibres:
            y_start = int(v_start * (h - 1))
            y_end = min(h - 1, int(v_end * (h - 1)))
            omega = freq * math.tau
            depth_base = 0.28 + 0.72 * depth

            for y in range(y_start, y_end + 1):
                v = y * inv_hm1
                # Enveloppe douce racine et pointe effilée
                root_env = smoothstep(v_start, v_start + 0.06, v) if v_start > 0.0 else (0.55 + 0.45 * smoothstep(0.0, 0.08, v))
                tip_env = 1.0 - smoothstep(v_end - 0.14, v_end, v)
                env = root_env * tip_env
                if env <= 0.01:
                    continue

                wave_env = smoothstep(0.04, 0.35, v)
                angle = v * omega + phase
                cx = x0 + amp_px * wave_env * math.sin(angle)
                # Dérivée analytique dx/dy en pixels (pour une direction tangente exacte)
                dx_dv_px = amp_px * wave_env * omega * math.cos(angle)
                dx_dy = dx_dv_px * inv_hm1
                inv_norm = 1.0 / math.sqrt(dx_dy * dx_dy + 1.0)
                tx = dx_dy * inv_norm
                ty = inv_norm

                t_r = int(round(clamp(tx * 0.5 + 0.5, 0.0, 1.0) * 255.0))
                t_g = int(round(clamp(-ty * 0.5 + 0.5, 0.0, 1.0) * 255.0))

                rad = half_w_px * (0.45 + 0.55 * tip_env)
                ix0 = max(x_min_col, int(math.floor(cx - rad - 1.0)))
                ix1 = min(x_max_col, int(math.ceil(cx + rad + 1.0)))

                # Profondeur + légère occlusion près de la racine
                occ_val = int(round(clamp(depth_base * (0.62 + 0.38 * smoothstep(0.0, 0.26, v)), 0.0, 1.0) * 255.0))
                row_base = y * w * 4

                for x in range(ix0, ix1 + 1):
                    dist = abs(x - cx)
                    if dist >= rad + 0.85:
                        continue
                    cov = clamp((rad + 0.85 - dist) / 1.35, 0.0, 1.0) * env
                    if cov <= 0.01:
                        continue

                    p_off = row_base + x * 4
                    old_r = attr[p_off] / 255.0
                    new_r = 1.0 - (1.0 - old_r) * (1.0 - cov)
                    attr[p_off] = int(round(new_r * 255.0))

                    # Le brin le plus au premier plan impose sa profondeur, sa graine et sa tangente
                    if cov >= 0.32 or old_r < 0.25:
                        attr[p_off + 1] = occ_val
                        attr[p_off + 2] = fibre_seed
                        # Micro-relief cylindrique transversal dans Tangent.B
                        tz = math.sqrt(max(0.0, 1.0 - min(1.0, (dist / max(rad, 0.5)) ** 2))) * 0.35
                        tang[p_off] = t_r
                        tang[p_off + 1] = t_g
                        tang[p_off + 2] = int(round((tz * 0.5 + 0.5) * 255.0))

    attr_png = encode_png_rgba8(w, h, bytes(attr))
    tang_png = encode_png_rgba8(w, h, bytes(tang))
    attribute_path.write_bytes(attr_png)
    tangent_path.write_bytes(tang_png)
    return (len(attr_png), sha256_bytes(attr_png)), (len(tang_png), sha256_bytes(tang_png))


# ---------------------------------------------------------------------------
# Utilitaires couleur & manifeste
# ---------------------------------------------------------------------------

def suggest_hair_tint(rgb: Vec3) -> str:
    best_id = "brown"
    best_dist = float("inf")
    for tint_id, ref in HAIR_TINT_REFERENCES:
        d = (rgb[0] - ref[0]) ** 2 + (rgb[1] - ref[1]) ** 2 + (rgb[2] - ref[2]) ** 2
        if d < best_dist:
            best_dist = d
            best_id = tint_id
    return best_id


def rgb_to_hex(rgb: Vec3) -> str:
    return "#{:02x}{:02x}{:02x}".format(
        int(round(clamp(rgb[0], 0.0, 1.0) * 255.0)),
        int(round(clamp(rgb[1], 0.0, 1.0) * 255.0)),
        int(round(clamp(rgb[2], 0.0, 1.0) * 255.0)),
    )


# ---------------------------------------------------------------------------
# Point d'entrée CLI
# ---------------------------------------------------------------------------

def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Convertit un groom SAFE-Hair (.npz / .hair) ou --demo vers Makeup Lab 3D (.hair + .glb + PNG + manifest)."
    )
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--input", type=str, help="Chemin du fichier SAFE-Hair d'entrée (.npz ou .hair).")
    src.add_argument(
        "--demo",
        action="store_true",
        help="Génère un groom synthétique bouclé/ondulé pour valider toute la chaîne sans fichier externe.",
    )
    parser.add_argument("--out-dir", type=str, required=True, help="Dossier de sortie des fichiers générés.")
    parser.add_argument("--name", type=str, default=None, help="Nom de base des fichiers produits (défaut : nom du fichier ou 'safehair-demo').")
    parser.add_argument(
        "--target",
        type=str,
        choices=("ada", "makeup-neutral"),
        default="ada",
        help="Avatar MetaHuman cible pour le recalage (défaut : ada).",
    )
    parser.add_argument(
        "--hair-fit",
        type=str,
        default=None,
        help="Chemin optionnel vers hair-fit.json (défaut : apps/web-studio/public/assets/avatars/<target>/hair-fit.json).",
    )
    parser.add_argument(
        "--hair-profile",
        type=str,
        default=None,
        help="Chemin optionnel vers hair-profile.json (défaut : apps/web-studio/src/hair-profile.json).",
    )
    parser.add_argument(
        "--source-units",
        type=str,
        choices=("auto", "m", "cm", "mm"),
        default="auto",
        help="Unités du fichier source (défaut : auto-détection depuis l'emprise du scalp).",
    )
    parser.add_argument(
        "--hair-units",
        type=str,
        choices=("cm", "m"),
        default="cm",
        help="Unités écrites dans le fichier <nom>.hair recalé (défaut : cm MetaHuman).",
    )
    parser.add_argument("--max-cards", type=int, default=256, help="Nombre maximal de hair cards dans le .glb (défaut : 256).")
    parser.add_argument(
        "--max-drop-cm",
        type=float,
        default=None,
        help="Coupe les mèches sous centre de la tête - N cm (±1 cm par mèche), pour retirer "
        "les mèches inventées qui pendent à l'arrière d'une coupe courte (défaut : aucune coupe).",
    )
    parser.add_argument(
        "--card-layout",
        choices=("families", "strands"),
        default="families",
        help="families : une carte moyenne par famille de guides (historique) ; "
        "strands : strand-cards-v1, une carte par vraie mèche répartie sur tout le crâne.",
    )
    parser.add_argument("--segments", type=int, default=12, help="Nombre de segments longitudinaux par carte (défaut : 12).")
    parser.add_argument("--tex-size", type=int, default=512, help="Résolution carrée des atlas PNG tangent/attribute (défaut : 512).")
    parser.add_argument("--demo-strands", type=int, default=480, help="Nombre de mèches en mode --demo (défaut : 480).")
    parser.add_argument("--seed", type=int, default=42, help="Graine déterministe pour le mode --demo et les atlas PNG.")
    parser.add_argument("--no-fit-scale", action="store_true", help="Désactive l'adaptation isotrope au diamètre du crâne.")
    return parser


def run_pipeline(args: argparse.Namespace) -> Dict[str, Any]:
    t0 = time.perf_counter()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.demo:
        base_name = args.name or "safehair-demo"
        groom = generate_demo_groom(num_strands=max(16, args.demo_strands), seed=args.seed)
    else:
        input_path = Path(args.input).resolve()
        if not input_path.is_file():
            raise FileNotFoundError(f"Fichier d'entrée introuvable : {input_path}")
        base_name = args.name or input_path.stem
        ext = input_path.suffix.lower()
        if ext == ".npz":
            groom = load_safehair_npz(input_path)
        elif ext == ".hair":
            groom = load_cem_yuksel_hair(input_path)
        else:
            raise ValueError(f"Extension non supportée : {ext!r} (attendu .npz ou .hair).")

    t_load = time.perf_counter()

    skull = load_skull_reference(
        target=args.target,
        hair_fit_arg=args.hair_fit,
        hair_profile_arg=args.hair_profile,
    )
    recal_groom, recal_stats = recalibrate_to_metahuman(
        groom,
        skull,
        source_units=args.source_units,
        auto_fit_scale=not args.no_fit_scale,
    )
    max_drop = getattr(args, "max_drop_cm", None)
    if max_drop is not None:
        recal_groom = clip_strand_length(recal_groom, skull, float(max_drop), seed=args.seed)
    t_recal = time.perf_counter()

    hair_file = f"{base_name}.hair"
    glb_file = f"{base_name}.glb"
    attr_file = f"{base_name}-attribute.png"
    tang_file = f"{base_name}-tangent.png"
    manifest_file = f"{base_name}-manifest.json"

    hair_path = out_dir / hair_file
    glb_path = out_dir / glb_file
    attr_path = out_dir / attr_file
    tang_path = out_dir / tang_file
    manifest_path = out_dir / manifest_file

    # 1. Export .hair Cem Yuksel recalé MetaHuman
    hair_coord_scale = 0.01 if args.hair_units == "m" else 1.0
    hair_info = f"MakeupLab3D SAFE-Hair->{args.target} units={args.hair_units} Y-up Lot42b"
    hair_bytes = write_cem_yuksel_hair(hair_path, recal_groom, hair_info, coord_scale=hair_coord_scale)
    hair_sha = sha256_bytes(hair_bytes)
    t_hair = time.perf_counter()

    # 2. Génération des hair cards & export .glb glTF 2.0
    max_cards = max(1, int(args.max_cards))
    segments = max(2, int(args.segments))
    card_layout = getattr(args, "card_layout", "families")
    build_specs = build_strand_card_specs if card_layout == "strands" else build_card_specs
    specs = build_specs(recal_groom, skull, max_cards=max_cards, segments=segments)
    glb_stats = build_hair_cards_glb(
        glb_path,
        specs,
        skull,
        dominant_color=recal_groom.default_color,
        mesh_name=base_name,
    )
    t_glb = time.perf_counter()

    # 3. Atlas procéduraux Tangent & Attribute
    tex_size = max(64, int(args.tex_size))
    (attr_bytes, attr_sha), (tang_bytes, tang_sha) = generate_hair_atlases(
        attr_path, tang_path, size=tex_size, seed=args.seed
    )
    t_tex = time.perf_counter()

    strands_min_cm, strands_max_cm = compute_bounds(recal_groom.strands)
    glb_min_cm, glb_max_cm = glb_stats.bounds_cm
    glb_min_m = [round(v * 0.01, 6) for v in glb_min_cm]
    glb_max_m = [round(v * 0.01, 6) for v in glb_max_cm]

    dom_rgb = recal_groom.default_color
    source_points = sum(len(s) for s in recal_groom.strands)

    manifest: Dict[str, Any] = {
        "schemaVersion": 1,
        "model": "safehair-bridge-v1",
        "name": base_name,
        "source": {
            "path": recal_groom.source_path,
            "format": recal_groom.source_format,
            "unitsDetected": recal_stats.units_detected,
            "strands": len(recal_groom.strands),
            "points": source_points,
            "hasGuideFamilies": recal_groom.guide_families is not None,
            "hasFollicleIds": recal_groom.follicle_ids is not None,
            "hasScalpUv": recal_groom.scalp_uv is not None,
            "hasHairColor": recal_groom.strand_colors is not None,
        },
        "recalibration": {
            "target": skull.target,
            "hairFitPath": skull.hair_fit_path,
            "hairProfilePath": skull.hair_profile_path,
            "headCenterCm": [round(v, 4) for v in skull.head_center_cm],
            "crownTopCm": round(skull.crown_top_cm, 4),
            "unitScaleToCm": recal_stats.unit_scale_to_cm,
            "fitScale": round(recal_stats.fit_scale, 6),
            "translationCm": [round(v, 4) for v in recal_stats.translation_cm],
            "clearanceCm": round(skull.clearance_cm, 4),
            "maxDropCm": None if getattr(args, "max_drop_cm", None) is None else float(args.max_drop_cm),
            "pointsClamped": recal_stats.points_clamped,
            "maxPushCm": round(recal_stats.max_push_cm, 4),
            "hairFileUnits": args.hair_units,
        },
        "geometry": {
            "cardLayout": "strand-cards-v1" if card_layout == "strands" else "family-cards-v1",
            "cards": glb_stats.cards,
            "segmentsPerCard": segments,
            "vertices": glb_stats.vertices,
            "triangles": glb_stats.triangles,
            "nodeScale": [0.01, 0.01, 0.01],
            "positionUnits": "cm",
            "worldUnits": "m",
        },
        "boundsMetaHumanCm": {
            "strands": {
                "min": [round(v, 4) for v in strands_min_cm],
                "max": [round(v, 4) for v in strands_max_cm],
            },
            "glbCards": {
                "min": [round(v, 4) for v in glb_min_cm],
                "max": [round(v, 4) for v in glb_max_cm],
            },
        },
        "gltfBoundsMetres": [glb_min_m, glb_max_m],
        "textures": {
            "size": [tex_size, tex_size],
            "atlasLayout": "compact-4strip",
            "colorSpace": "linear",
            "uvConvention": "gltf-flipY-false",
            "attributeChannels": "R=coverage, G=depth_occlusion, B=fibre_seed, A=255",
            "tangentChannels": "RGB=tangent_space_fibre_dir(G_flipped_for_gltf_V), A=root_to_tip",
        },
        "dominantColor": {
            "rgb": [round(dom_rgb[0], 4), round(dom_rgb[1], 4), round(dom_rgb[2], 4)],
            "hex": rgb_to_hex(dom_rgb),
            "suggestedHairTint": suggest_hair_tint(dom_rgb),
        },
        "files": {
            hair_file: {"bytes": len(hair_bytes), "sha256": hair_sha},
            glb_file: {"bytes": glb_stats.bytes_written, "sha256": glb_stats.sha256},
            attr_file: {"bytes": attr_bytes, "sha256": attr_sha},
            tang_file: {"bytes": tang_bytes, "sha256": tang_sha},
        },
        "webStudioEntry": {
            "sourceName": f"SafeHair_{base_name}",
            "geometry": glb_file,
            "attribute": attr_file,
            "tangent": tang_file,
            "triangles": glb_stats.triangles,
        },
        "integration": {
            "desktopGpuiEnv": f"MAKEUP_SAFEHAIR_FILE={hair_path}",
            "webStudioNotes": (
                "Copier le .glb et les deux PNG dans apps/web-studio/public/assets/avatars/makeup-neutral/hair/ "
                "(avec --target makeup-neutral) puis référencer l'entrée dans manifest.json."
            ),
        },
        "timingsMs": {
            "load": round((t_load - t0) * 1000.0, 2),
            "recalibrate": round((t_recal - t_load) * 1000.0, 2),
            "exportHair": round((t_hair - t_recal) * 1000.0, 2),
            "exportGlb": round((t_glb - t_hair) * 1000.0, 2),
            "exportTextures": round((t_tex - t_glb) * 1000.0, 2),
            "total": round((t_tex - t0) * 1000.0, 2),
        },
    }

    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    manifest = run_pipeline(args)
    print(
        json.dumps(
            {
                "ok": True,
                "name": manifest["name"],
                "strands": manifest["source"]["strands"],
                "cards": manifest["geometry"]["cards"],
                "triangles": manifest["geometry"]["triangles"],
                "boundsCm": manifest["boundsMetaHumanCm"]["glbCards"],
                "totalMs": manifest["timingsMs"]["total"],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
