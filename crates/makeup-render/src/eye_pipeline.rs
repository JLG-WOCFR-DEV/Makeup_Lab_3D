//! Pipeline de rendu Yeux & Cornée WGSL (`eye_cornea.wgsl`) avec **hétérochromie**
//! (uniformes indépendants œil gauche `+X` et œil droit `-X`) et bande de ménisque lacrymal
//! en bord inférieur (Lot 38b).
//!
//! Aligné sur `apps/web-studio/src/eye-shading.ts`, `eye-color.ts` (`eye-color-v3`) et
//! `eye-surround.ts` (`tear-meniscus-v1`).

use bytemuck::{Pod, Zeroable};
use wgpu::{
    AddressMode, BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingResource, BindingType, Buffer, BufferBindingType,
    BufferDescriptor, BufferUsages, Color, ColorTargetState, ColorWrites, CommandEncoder,
    CompareFunction, DepthBiasState, DepthStencilState, Face, FilterMode, FragmentState, FrontFace,
    IndexFormat, LoadOp, MipmapFilterMode, MultisampleState, Operations, PipelineLayoutDescriptor,
    PolygonMode, PrimitiveState, PrimitiveTopology, RenderPassColorAttachment,
    RenderPassDepthStencilAttachment, RenderPassDescriptor, RenderPipeline,
    RenderPipelineDescriptor, Sampler, SamplerBindingType, SamplerDescriptor,
    ShaderModuleDescriptor, ShaderSource, ShaderStages, StencilState, StoreOp, Texture,
    TextureFormat, TextureView, VertexAttribute, VertexBufferLayout, VertexFormat, VertexState,
    VertexStepMode,
};

use crate::{
    ToneMappingMode,
    common::{
        StudioCameraUniform, sampled_texture_2d, srgb_channel_to_linear, srgb_u8_to_linear,
        tonemap_to_f32, upload_rgba8_texture,
    },
    context::{COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, RenderContext},
};

/// Teintes d'iris alignées sur `EYE_COLORS` (`eye-color-v3` dans `apps/web-studio/src/eye-color.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EyeColorPreset {
    Blue,
    Grey,
    Green,
    Hazel,
    Brown,
    Native,
}

impl EyeColorPreset {
    /// Retourne `[r, g, b, amount]` en linéaire Rec. 709 (`amount = 0` pour `Native`).
    #[must_use]
    pub fn to_linear_rgba(self) -> [f32; 4] {
        let rgb = match self {
            Self::Blue => srgb_u8_to_linear(0x4c, 0x65, 0x76),
            Self::Grey => srgb_u8_to_linear(0x60, 0x68, 0x6d),
            Self::Green => srgb_u8_to_linear(0x55, 0x63, 0x4b),
            Self::Hazel => srgb_u8_to_linear(0x70, 0x5b, 0x3f),
            Self::Brown => srgb_u8_to_linear(0x5c, 0x3b, 0x22),
            Self::Native => return [0.0, 0.0, 0.0, 0.0],
        };
        [rgb[0], rgb[1], rgb[2], 1.0]
    }
}

/// Sommet d'un globe oculaire (4 attributs ≤ limite 8 WebGPU, 36 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct EyeVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub uv: [f32; 2],
    /// `+1.0` = œil gauche (`+X`), `-1.0` = œil droit (`-X`).
    pub eye_side: f32,
}

impl EyeVertex {
    pub const STRIDE: u64 = 36;
}

/// Uniforme GPU typé `bytemuck::Pod` du pipeline Yeux & Cornée (384 octets, aligné 16 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct EyeUniform {
    pub camera: StudioCameraUniform,
    /// Teinte iris linéaire œil gauche (`+X`) : `[r, g, b, amount]`
    pub left_iris_tint: [f32; 4],
    /// Teinte iris linéaire œil droit (`-X`) : `[r, g, b, amount]`
    pub right_iris_tint: [f32; 4],
    /// `(cornea_radius_uv, iris_depth, cornea_ior, tear_ior)`
    pub cornea_params: [f32; 4],
    /// `(mean_luminance, max_detail, limbus_strength, sclera_roughness)`
    pub iris_params: [f32; 4],
    /// `(meniscus_strength, meniscus_lower, meniscus_band_y, meniscus_band_width)`
    pub meniscus_params: [f32; 4],
    /// `(cornea_roughness, sclera_tear_roughness, upper_lid_shade, tonemap_mode)`
    pub misc_params: [f32; 4],
    /// `(axis_x, axis_y, axis_z, up_v)`
    pub optical_axis: [f32; 4],
}

impl EyeUniform {
    pub const SIZE_BYTES: usize = core::mem::size_of::<Self>();

    /// Configuration studio par défaut alignée sur `EYE_SHADING` (`eye-shading-v2`) et `TEAR_MENISCUS`.
    #[must_use]
    pub fn studio_default(
        aspect: f32,
        left: EyeColorPreset,
        right: EyeColorPreset,
        mean_iris_luminance: f32,
        tonemap: ToneMappingMode,
    ) -> Self {
        Self {
            camera: StudioCameraUniform::with_camera(
                [0.0, 0.0, 2.2],
                [0.0, 0.0, 0.0],
                34.0,
                aspect,
            ),
            left_iris_tint: left.to_linear_rgba(),
            right_iris_tint: right.to_linear_rgba(),
            cornea_params: [0.17, 0.30, 1.376, 1.336],
            iris_params: [mean_iris_luminance.max(1e-3), 2.5, 0.22, 0.35],
            meniscus_params: [0.45, 1.55, -0.115, 0.032],
            misc_params: [0.02, 0.07, 0.45, tonemap_to_f32(tonemap)],
            optical_axis: [0.0, 0.0, 1.0, 1.0],
        }
    }

    /// Définit la teinte indépendante de l'œil gauche (`+X`) et de l'œil droit (`-X`).
    pub fn set_heterochromia(&mut self, left: EyeColorPreset, right: EyeColorPreset) {
        self.left_iris_tint = left.to_linear_rgba();
        self.right_iris_tint = right.to_linear_rgba();
    }

    /// Définit des teintes linéaires arbitraires pour l'œil gauche (`+X`) et l'œil droit (`-X`).
    pub fn set_heterochromia_linear(&mut self, left: [f32; 4], right: [f32; 4]) {
        self.left_iris_tint = left;
        self.right_iris_tint = right;
    }

    /// Règle l'intensité de la bande de ménisque lacrymal en bord inférieur.
    pub fn set_meniscus_strength(&mut self, strength: f32) {
        self.meniscus_params[0] = strength.max(0.0);
    }

    /// Sérialise l'uniforme sans copie via `bytemuck::bytes_of`.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

/// Maillage oculaire (un globe ou une paire gauche/droite) téléversé sur le GPU.
pub struct EyeMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

impl EyeMesh {
    pub fn new(
        ctx: &RenderContext,
        vertices: &[EyeVertex],
        indices: &[u32],
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage œil vide".into());
        }
        let vbytes = bytemuck::cast_slice(vertices);
        let ibytes = bytemuck::cast_slice(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eye-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eye-indices"),
            size: ibytes.len() as u64,
            usage: BufferUsages::INDEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&index_buffer, 0, ibytes);

        Ok(Self {
            vertex_buffer,
            index_buffer,
            index_count: indices.len() as u32,
        })
    }

    #[must_use]
    pub fn index_count(&self) -> u32 {
        self.index_count
    }

    /// Génère une paire de globes oculaires face à `+Z` :
    /// œil gauche à `+separation * 0.5` (`eye_side = +1.0`) et œil droit à `-separation * 0.5` (`eye_side = -1.0`),
    /// avec UV centrés sur la pupille `(0.5, 0.5)` et couvrant cornée + sclère visible.
    pub fn create_eye_pair(
        ctx: &RenderContext,
        segments_u: u32,
        segments_v: u32,
        radius: f32,
        separation: f32,
    ) -> Result<Self, String> {
        let su = segments_u.max(16);
        let sv = segments_v.max(12);
        let mut vertices = Vec::with_capacity((2 * (su + 1) * (sv + 1)) as usize);
        let mut indices = Vec::with_capacity((2 * su * sv * 6) as usize);

        for (center_x, eye_side) in [(-separation * 0.5, -1.0_f32), (separation * 0.5, 1.0_f32)] {
            let base_idx = vertices.len() as u32;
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

                    // Projection UV frontale centrée sur (0.5, 0.5) : rayon iris 0.15 UV bien visible.
                    let uv_u = 0.5 + nx * 0.28;
                    let uv_v = 0.5 + ny * 0.28;

                    vertices.push(EyeVertex {
                        position: [center_x + nx * radius, ny * radius, nz * radius],
                        normal: [nx, ny, nz],
                        uv: [uv_u, uv_v],
                        eye_side,
                    });
                }
            }

            let stride = su + 1;
            for iy in 0..sv {
                for ix in 0..su {
                    let a = base_idx + iy * stride + ix;
                    let b = a + 1;
                    let c = a + stride;
                    let d = c + 1;
                    indices.extend_from_slice(&[a, b, d, a, d, c]);
                }
            }
        }

        Self::new(ctx, &vertices, &indices)
    }
}

/// Texture d'iris/sclère sRGB et luminance moyenne mesurée sur l'anneau d'iris (`0.05..0.125` UV).
pub struct EyeTextures {
    _albedo_tex: Texture,
    albedo_view: TextureView,
    mean_iris_luminance: f32,
}

impl EyeTextures {
    /// Téléverse une texture oculaire RGBA8 sRGB et calcule la luminance moyenne de l'iris
    /// (miroir exact de `irisLuminanceOf` dans `apps/web-studio/src/eye-color.ts`).
    pub fn from_rgba8_srgb(
        ctx: &RenderContext,
        width: u32,
        height: u32,
        albedo_srgb: &[u8],
    ) -> Result<Self, String> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("Dimensions de texture œil hors limites")?;
        if albedo_srgb.len() != expected {
            return Err("Taille du buffer de texture œil incompatible".into());
        }
        let mean_iris_luminance = measure_iris_luminance(albedo_srgb, width, height);
        let albedo_tex = upload_rgba8_texture(
            ctx,
            "makeup-eye-albedo-srgb",
            width,
            height,
            TextureFormat::Rgba8UnormSrgb,
            albedo_srgb,
        );
        let albedo_view = albedo_tex.create_view(&Default::default());
        Ok(Self {
            _albedo_tex: albedo_tex,
            albedo_view,
            mean_iris_luminance,
        })
    }

    #[must_use]
    pub fn mean_iris_luminance(&self) -> f32 {
        self.mean_iris_luminance
    }

    /// Crée une texture oculaire synthétique réaliste alignée sur les rayons Epic :
    /// pupille `< 0.04` UV, fibres radiales d'iris jusqu'à `0.145` UV, anneau limbique `0.15..0.17` UV,
    /// sclère blanc chaud au-delà.
    pub fn create_synthetic_eye(ctx: &RenderContext, size: u32) -> Result<Self, String> {
        let s = size.max(64);
        let mut data = Vec::with_capacity((s * s * 4) as usize);
        for y in 0..s {
            let v = (y as f32 + 0.5) / s as f32;
            for x in 0..s {
                let u = (x as f32 + 0.5) / s as f32;
                let dx = u - 0.5;
                let dy = v - 0.5;
                let r = (dx * dx + dy * dy).sqrt();
                let angle = dy.atan2(dx);

                let (rf, gf, bf) = if r < 0.042 {
                    // Pupille sombre avec bord adouci.
                    let edge = ((r - 0.036) / 0.006).clamp(0.0, 1.0);
                    let base = 0.03 + 0.08 * edge;
                    (base, base, base)
                } else if r < 0.155 {
                    // Fibres radiales d'iris (teinte noisette/ambre de base modulable).
                    let fibres = 0.5
                        + 0.25 * (angle * 36.0 + r * 28.0).sin()
                        + 0.15 * (angle * 74.0 - r * 14.0).cos();
                    let collarette = 1.0 + 0.22 * (-((r - 0.075) / 0.02).powi(2)).exp();
                    let limbus = 1.0 - 0.45 * ((r - 0.13) / 0.025).clamp(0.0, 1.0);
                    let l = (0.36 + 0.28 * fibres) * collarette * limbus;
                    (l * 0.95, l * 0.84, l * 0.68)
                } else {
                    // Sclère blanc chaud légèrement rosée en périphérie.
                    let periph = ((r - 0.16) / 0.30).clamp(0.0, 1.0);
                    (
                        0.93 - 0.04 * periph,
                        0.90 - 0.09 * periph,
                        0.88 - 0.11 * periph,
                    )
                };

                data.extend_from_slice(&[
                    (rf.clamp(0.0, 1.0) * 255.0).round() as u8,
                    (gf.clamp(0.0, 1.0) * 255.0).round() as u8,
                    (bf.clamp(0.0, 1.0) * 255.0).round() as u8,
                    255,
                ]);
            }
        }
        Self::from_rgba8_srgb(ctx, s, s, &data)
    }
}

/// Calcule la luminance linéaire Rec. 709 moyenne sur l'anneau d'iris (`0.05..0.125` UV).
#[must_use]
pub fn measure_iris_luminance(albedo_srgb: &[u8], width: u32, height: u32) -> f32 {
    let mut sum = 0.0_f64;
    let mut count = 0usize;
    for y in 0..height {
        let dy = (y as f32 + 0.5) / height as f32 - 0.5;
        for x in 0..width {
            let dx = (x as f32 + 0.5) / width as f32 - 0.5;
            let r = (dx * dx + dy * dy).sqrt();
            if !(0.05..0.125).contains(&r) {
                continue;
            }
            let i = ((y * width + x) * 4) as usize;
            let lr = srgb_channel_to_linear(f32::from(albedo_srgb[i]) / 255.0);
            let lg = srgb_channel_to_linear(f32::from(albedo_srgb[i + 1]) / 255.0);
            let lb = srgb_channel_to_linear(f32::from(albedo_srgb[i + 2]) / 255.0);
            sum += f64::from(0.2126 * lr + 0.7152 * lg + 0.0722 * lb);
            count += 1;
        }
    }
    if count > 0 {
        (sum / count as f64).max(1e-3) as f32
    } else {
        0.08
    }
}

/// Pipeline de rendu Yeux & Cornée WGSL.
pub struct EyePipeline {
    bind_group_layout: BindGroupLayout,
    pipeline: RenderPipeline,
    sampler: Sampler,
    uniform_buffer: Buffer,
}

impl EyePipeline {
    /// Compile le pipeline Yeux & Cornée en réutilisant `ctx.pipeline_cache()` si disponible.
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-eye-cornea-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/eye_cornea.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-eye-bgl"),
            entries: &[
                BindGroupLayoutEntry {
                    binding: 0,
                    visibility: ShaderStages::VERTEX_FRAGMENT,
                    ty: BindingType::Buffer {
                        ty: BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                BindGroupLayoutEntry {
                    binding: 1,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Sampler(SamplerBindingType::Filtering),
                    count: None,
                },
                sampled_texture_2d(2),
            ],
        });

        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-eye-layout"),
            bind_group_layouts: &[Some(&bind_group_layout)],
            immediate_size: 0,
        });

        let attributes = [
            VertexAttribute {
                format: VertexFormat::Float32x3,
                offset: 0,
                shader_location: 0,
            },
            VertexAttribute {
                format: VertexFormat::Float32x3,
                offset: 12,
                shader_location: 1,
            },
            VertexAttribute {
                format: VertexFormat::Float32x2,
                offset: 24,
                shader_location: 2,
            },
            VertexAttribute {
                format: VertexFormat::Float32,
                offset: 32,
                shader_location: 3,
            },
        ];

        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("makeup-eye-cornea-pipeline"),
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: EyeVertex::STRIDE,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &attributes,
                })],
            },
            fragment: Some(FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: COLOR_TARGET_FORMAT,
                    blend: None,
                    write_mask: ColorWrites::ALL,
                })],
            }),
            primitive: PrimitiveState {
                topology: PrimitiveTopology::TriangleList,
                strip_index_format: None,
                front_face: FrontFace::Ccw,
                cull_mode: Some(Face::Back),
                unclipped_depth: false,
                polygon_mode: PolygonMode::Fill,
                conservative: false,
            },
            depth_stencil: Some(DepthStencilState {
                format: DEPTH_TARGET_FORMAT,
                depth_write_enabled: Some(true),
                depth_compare: Some(CompareFunction::Less),
                stencil: StencilState::default(),
                bias: DepthBiasState::default(),
            }),
            multisample: MultisampleState::default(),
            multiview_mask: None,
            cache: ctx.pipeline_cache(),
        });

        let sampler = device.create_sampler(&SamplerDescriptor {
            label: Some("makeup-eye-linear-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });

        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eye-uniform"),
            size: EyeUniform::SIZE_BYTES as u64,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        Self {
            bind_group_layout,
            pipeline,
            sampler,
            uniform_buffer,
        }
    }

    /// Encode la passe de rendu Yeux & Cornée dans le viewport actif de `target`.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &EyeMesh,
        textures: &EyeTextures,
        uniform: &EyeUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, uniform.as_bytes());
        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-eye-bg"),
            layout: &self.bind_group_layout,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: self.uniform_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::Sampler(&self.sampler),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: BindingResource::TextureView(&textures.albedo_view),
                },
            ],
        });

        let (vp_w, vp_h) = target.active_dimensions();
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-eye-cornea-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: target.color_view(),
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Clear(Color {
                        r: clear_color[0],
                        g: clear_color[1],
                        b: clear_color[2],
                        a: clear_color[3],
                    }),
                    store: StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                view: target.depth_view(),
                depth_ops: Some(Operations {
                    load: LoadOp::Clear(1.0),
                    store: StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_viewport(0.0, 0.0, vp_w as f32, vp_h as f32, 0.0, 1.0);
        pass.set_scissor_rect(0, 0, vp_w, vp_h);
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    /// Soumet immédiatement un rendu Yeux & Cornée hors-écran vers `target`.
    pub fn render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &EyeMesh,
        textures: &EyeTextures,
        uniform: &EyeUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render(
            ctx,
            target,
            mesh,
            textures,
            uniform,
            clear_color,
            &mut encoder,
        );
        ctx.queue.submit([encoder.finish()]);
    }
}
