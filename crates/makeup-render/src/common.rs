//! Utilitaires communs partagés par les pipelines matériaux WGSL (Lot 38b) :
//! algèbre 3D colonne-major, éclairage studio 3 points `bytemuck::Pod`,
//! conversions sRGB→linéaire et helpers de téléversement de textures GPU.

use bytemuck::{Pod, Zeroable};
use wgpu::{
    BindGroupLayoutEntry, BindingType, Extent3d, Origin3d, ShaderStages, TexelCopyBufferLayout,
    TexelCopyTextureInfo, Texture, TextureAspect, TextureDescriptor, TextureDimension,
    TextureFormat, TextureSampleType, TextureUsages, TextureViewDimension,
};

use crate::{ToneMappingMode, context::RenderContext};

/// Bloc uniforme caméra + éclairage studio 3 points + ambiante hémisphérique,
/// aligné sur la disposition `std140`/WGSL (272 octets = 2 × mat4 + 9 × vec4).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct StudioCameraUniform {
    pub view_proj: [[f32; 4]; 4],
    pub model: [[f32; 4]; 4],
    /// `(cam_x, cam_y, cam_z, exposure)`
    pub camera_exposure: [f32; 4],
    /// `(dir_x, dir_y, dir_z, intensity)`
    pub key_dir: [f32; 4],
    pub key_color: [f32; 4],
    pub fill_dir: [f32; 4],
    pub fill_color: [f32; 4],
    pub rim_dir: [f32; 4],
    pub rim_color: [f32; 4],
    pub ambient_sky: [f32; 4],
    pub ambient_ground: [f32; 4],
}

impl StudioCameraUniform {
    /// Caméra portrait studio frontale (+Z) et éclairage 3 points équilibré (cohérent avec `SkinRenderParams`).
    #[must_use]
    pub fn studio_portrait(aspect: f32) -> Self {
        Self::with_camera([0.0, 0.0, 3.0], [0.0, 0.0, 0.0], 38.0, aspect)
    }

    /// Construit un bloc caméra/éclairage studio personnalisé pour un cadrage donné.
    #[must_use]
    pub fn with_camera(eye: [f32; 3], target: [f32; 3], fov_y_deg: f32, aspect: f32) -> Self {
        let proj = perspective_rh(fov_y_deg.to_radians(), aspect.max(0.1), 0.05, 25.0);
        let view = look_at_rh(eye, target, [0.0, 1.0, 0.0]);
        Self {
            view_proj: mat4_mul(proj, view),
            model: mat4_identity(),
            camera_exposure: [eye[0], eye[1], eye[2], 1.05],
            key_dir: [0.45, 0.55, 0.70, 2.35],
            key_color: [1.0, 0.97, 0.94, 0.0],
            fill_dir: [-0.65, 0.15, 0.74, 0.95],
            fill_color: [0.92, 0.96, 1.0, 0.0],
            rim_dir: [-0.25, 0.65, -0.72, 1.25],
            rim_color: [1.0, 0.95, 0.90, 0.0],
            ambient_sky: [0.32, 0.31, 0.30, 0.0],
            ambient_ground: [0.16, 0.14, 0.13, 0.0],
        }
    }
}

/// Convertit un `ToneMappingMode` en scalaire WGSL (`0.0 = Neutral`, `1.0 = AgX`).
#[must_use]
pub(crate) fn tonemap_to_f32(mode: ToneMappingMode) -> f32 {
    match mode {
        ToneMappingMode::Neutral => 0.0,
        ToneMappingMode::AgX => 1.0,
    }
}

/// Convertit un canal sRGB `[0, 1]` vers linéaire Rec. 709.
#[must_use]
pub(crate) fn srgb_channel_to_linear(c: f32) -> f32 {
    let x = c.clamp(0.0, 1.0);
    if x <= 0.04045 {
        x / 12.92
    } else {
        ((x + 0.055) / 1.055).powf(2.4)
    }
}

/// Convertit un triplet RGB 8 bits sRGB `(r, g, b)` vers linéaire `[0, 1]`.
#[must_use]
pub(crate) fn srgb_u8_to_linear(r: u8, g: u8, b: u8) -> [f32; 3] {
    [
        srgb_channel_to_linear(f32::from(r) / 255.0),
        srgb_channel_to_linear(f32::from(g) / 255.0),
        srgb_channel_to_linear(f32::from(b) / 255.0),
    ]
}

/// Réflectance normale diélectrique `F0 = ((n - 1) / (n + 1))²`.
#[must_use]
pub fn dielectric_f0(ior: f32) -> f32 {
    let r = (ior - 1.0) / (ior + 1.0);
    r * r
}

/// Entrée de bind group pour une texture 2D filtrable dans le fragment shader.
#[must_use]
pub(crate) fn sampled_texture_2d(binding: u32) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility: ShaderStages::FRAGMENT,
        ty: BindingType::Texture {
            sample_type: TextureSampleType::Float { filterable: true },
            view_dimension: TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    }
}

/// Téléverse une texture RGBA8 2D vers le GPU (sans mipmap).
pub(crate) fn upload_rgba8_texture(
    ctx: &RenderContext,
    label: &str,
    width: u32,
    height: u32,
    format: TextureFormat,
    data: &[u8],
) -> Texture {
    let size = Extent3d {
        width,
        height,
        depth_or_array_layers: 1,
    };
    let texture = ctx.device.create_texture(&TextureDescriptor {
        label: Some(label),
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format,
        usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        view_formats: &[],
    });
    ctx.queue.write_texture(
        TexelCopyTextureInfo {
            texture: &texture,
            mip_level: 0,
            origin: Origin3d::ZERO,
            aspect: TextureAspect::All,
        },
        data,
        TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(width * 4),
            rows_per_image: Some(height),
        },
        size,
    );
    texture
}

#[must_use]
pub(crate) fn mat4_identity() -> [[f32; 4]; 4] {
    [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
}

#[must_use]
pub(crate) fn mat4_mul(a: [[f32; 4]; 4], b: [[f32; 4]; 4]) -> [[f32; 4]; 4] {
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

/// Projection perspective main droite vers la plage de profondeur WebGPU `[0, 1]`.
#[must_use]
pub(crate) fn perspective_rh(
    fov_y_rad: f32,
    aspect: f32,
    z_near: f32,
    z_far: f32,
) -> [[f32; 4]; 4] {
    let f = 1.0 / (fov_y_rad * 0.5).tan();
    let nf = 1.0 / (z_near - z_far);
    [
        [f / aspect, 0.0, 0.0, 0.0],
        [0.0, f, 0.0, 0.0],
        [0.0, 0.0, z_far * nf, -1.0],
        [0.0, 0.0, z_far * z_near * nf, 0.0],
    ]
}

#[must_use]
pub(crate) fn look_at_rh(eye: [f32; 3], target: [f32; 3], up: [f32; 3]) -> [[f32; 4]; 4] {
    let f = normalize3([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    let s = normalize3(cross3(f, up));
    let u = cross3(s, f);
    [
        [s[0], u[0], -f[0], 0.0],
        [s[1], u[1], -f[1], 0.0],
        [s[2], u[2], -f[2], 0.0],
        [-dot3(s, eye), -dot3(u, eye), dot3(f, eye), 1.0],
    ]
}

#[must_use]
pub(crate) fn dot3(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[must_use]
pub(crate) fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[must_use]
pub(crate) fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = dot3(v, v).sqrt().max(1e-12);
    [v[0] / len, v[1] / len, v[2] / len]
}
