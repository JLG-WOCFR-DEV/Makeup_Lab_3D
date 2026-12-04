//! Pipeline de rendu Cils WGSL (`eyelash.wgsl`) : rubans/fibres de cils avec masque de
//! couverture alpha, courbure et atténuation racine-pointe, teinte et intensité configurables
//! indépendamment par rangée supérieure / inférieure (Lot 38b).
//!
//! Aligné sur `apps/web-studio/src/eyelashes.ts` (`EYELASHES`) et `eyelash-color.ts` (`EYELASH_COLOR`).

use bytemuck::{Pod, Zeroable};
use wgpu::{
    AddressMode, BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingResource, BindingType, Buffer, BufferBindingType,
    BufferDescriptor, BufferUsages, Color, ColorTargetState, ColorWrites, CommandEncoder,
    CompareFunction, DepthBiasState, DepthStencilState, FilterMode, FragmentState, FrontFace,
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
        StudioCameraUniform, sampled_texture_2d, srgb_u8_to_linear, tonemap_to_f32,
        upload_rgba8_texture,
    },
    context::{
        COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, MSAA_SAMPLE_COUNT,
        MsaaRenderTarget, RenderContext,
    },
};

/// Teintes de cils alignées sur `EYELASH_COLORS` (`apps/web-studio/src/eyelash-color.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EyelashColorPreset {
    Native,
    Black,
    Brown,
    Chestnut,
    Auburn,
    Blond,
    Blue,
    Plum,
}

impl EyelashColorPreset {
    /// Retourne `[r, g, b, intensity]` en linéaire Rec. 709 (`intensity = 0` pour `Native`).
    #[must_use]
    pub fn to_linear_rgba(self, intensity: f32) -> [f32; 4] {
        let clamped = intensity.clamp(0.0, 1.0);
        let rgb = match self {
            Self::Native => return [0.0, 0.0, 0.0, 0.0],
            Self::Black => srgb_u8_to_linear(0x17, 0x13, 0x11),
            Self::Brown => srgb_u8_to_linear(0x49, 0x30, 0x26),
            Self::Chestnut => srgb_u8_to_linear(0x79, 0x53, 0x3b),
            Self::Auburn => srgb_u8_to_linear(0xa2, 0x63, 0x3c),
            Self::Blond => srgb_u8_to_linear(0xc6, 0xa1, 0x6b),
            Self::Blue => srgb_u8_to_linear(0x27, 0x4f, 0xa4),
            Self::Plum => srgb_u8_to_linear(0x74, 0x34, 0x52),
        };
        [rgb[0], rgb[1], rgb[2], clamped]
    }
}

/// Sommet d'un ruban/fibre de cils (4 attributs ≤ limite 8 WebGPU, 36 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct EyelashVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    /// `uv[0]` = travers du brin, `uv[1]` = racine (`0.0`) → pointe (`1.0`).
    pub uv: [f32; 2],
    /// `1.0` = rangée supérieure, `0.0` = rangée inférieure.
    pub row_mask: f32,
}

impl EyelashVertex {
    pub const STRIDE: u64 = 36;
}

/// Uniforme GPU typé `bytemuck::Pod` du pipeline Cils (352 octets, aligné 16 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct EyelashUniform {
    pub camera: StudioCameraUniform,
    /// Teinte linéaire rangée supérieure : `[r, g, b, intensity]`
    pub upper_tint: [f32; 4],
    /// Teinte linéaire rangée inférieure : `[r, g, b, intensity]`
    pub lower_tint: [f32; 4],
    /// `(roughness, specular_intensity, alpha_test, tip_taper)`
    pub lash_params: [f32; 4],
    /// `(curl_strength, root_darken, detail_floor, detail_gain)`
    pub curl_params: [f32; 4],
    /// `(tonemap_mode, alpha_to_coverage, 0, 0)`
    pub render_flags: [f32; 4],
}

impl EyelashUniform {
    pub const SIZE_BYTES: usize = core::mem::size_of::<Self>();

    /// Configuration studio alignée sur `EYELASHES` (`roughness = 0.45`, `specular = 0.40`, `alphaTest = 0.10`)
    /// et `EYELASH_COLOR` (`detailFloor = 0.80`, `detailGain = 0.20`).
    #[must_use]
    pub fn studio_default(
        aspect: f32,
        upper: EyelashColorPreset,
        lower: EyelashColorPreset,
        intensity: f32,
        tonemap: ToneMappingMode,
    ) -> Self {
        Self {
            camera: StudioCameraUniform::with_camera(
                [0.0, 0.0, 2.0],
                [0.0, 0.0, 0.0],
                34.0,
                aspect,
            ),
            upper_tint: upper.to_linear_rgba(intensity),
            lower_tint: lower.to_linear_rgba(intensity),
            lash_params: [0.45, 0.40, 0.10, 0.85],
            curl_params: [0.35, 0.25, 0.80, 0.20],
            render_flags: [tonemap_to_f32(tonemap), 0.0, 0.0, 0.0],
        }
    }

    /// Applique une teinte identique aux deux rangées de cils.
    pub fn set_tint(&mut self, preset: EyelashColorPreset, intensity: f32) {
        let rgba = preset.to_linear_rgba(intensity);
        self.upper_tint = rgba;
        self.lower_tint = rgba;
    }

    /// Applique une teinte linéaire personnalisée `[r, g, b]` et une intensité `[0, 1]`.
    pub fn set_custom_tint_linear(&mut self, rgb_linear: [f32; 3], intensity: f32) {
        let rgba = [
            rgb_linear[0],
            rgb_linear[1],
            rgb_linear[2],
            intensity.clamp(0.0, 1.0),
        ];
        self.upper_tint = rgba;
        self.lower_tint = rgba;
    }

    /// Règle la courbure racine→pointe des cils.
    pub fn set_curl(&mut self, curl_strength: f32) {
        self.curl_params[0] = curl_strength;
    }

    /// Sérialise l'uniforme sans copie via `bytemuck::bytes_of`.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

/// Maillage de rubans/fibres de cils téléversé sur le GPU.
pub struct EyelashMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

impl EyelashMesh {
    pub fn new(
        ctx: &RenderContext,
        vertices: &[EyelashVertex],
        indices: &[u32],
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage cils vide".into());
        }
        let vbytes = bytemuck::cast_slice(vertices);
        let ibytes = bytemuck::cast_slice(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eyelash-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eyelash-indices"),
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

    /// Génère un éventail réaliste de rubans de cils supérieurs et inférieurs courbés en 3D.
    pub fn create_lash_fan(
        ctx: &RenderContext,
        upper_count: u32,
        lower_count: u32,
    ) -> Result<Self, String> {
        let upper = upper_count.max(8);
        let lower = lower_count.max(6);
        let segments = 6u32;
        let total = upper + lower;
        let mut vertices = Vec::with_capacity((total * 2 * (segments + 1)) as usize);
        let mut indices = Vec::with_capacity((total * segments * 6) as usize);

        let mut push_row = |count: u32, is_upper: bool| {
            let row_mask = if is_upper { 1.0_f32 } else { 0.0_f32 };
            let dir_y = if is_upper { 1.0_f32 } else { -1.0_f32 };
            let length_base = if is_upper { 0.42_f32 } else { 0.24_f32 };
            let half_width_root = if is_upper { 0.032_f32 } else { 0.022_f32 };

            for i in 0..count {
                let frac = i as f32 / (count - 1) as f32;
                let angle = (frac - 0.5) * 1.4;
                // Arc de paupière supérieur ou inférieur.
                let root_x = (frac - 0.5) * 1.10;
                let arch = (1.0 - (frac * 2.0 - 1.0).powi(2)).max(0.0);
                let root_y = dir_y * (0.10 + 0.14 * arch);
                let root_z = 0.05 + 0.08 * arch;

                // Légère variation naturelle de longueur (plus longs vers le coin externe).
                let len = length_base * (0.80 + 0.35 * frac);
                let base_idx = vertices.len() as u32;

                for seg in 0..=segments {
                    let t = seg as f32 / segments as f32;
                    let spread_x = angle.sin() * len * t * 0.45;
                    let curve_y = dir_y * len * (t * 0.72 + t * t * 0.35);
                    let curve_z = len * (t * 0.55 - t * t * 0.20);
                    let hw = half_width_root * (1.0 - 0.72 * t).max(0.18);

                    let cx = root_x + spread_x;
                    let cy = root_y + curve_y;
                    let cz = root_z + curve_z;

                    let nx = angle.sin() * 0.25;
                    let ny = dir_y * (0.25 + 0.35 * t);
                    let nz = 0.90_f32;
                    let n_len = (nx * nx + ny * ny + nz * nz).sqrt().max(1e-6);
                    let normal = [nx / n_len, ny / n_len, nz / n_len];

                    vertices.push(EyelashVertex {
                        position: [cx - hw, cy, cz],
                        normal,
                        uv: [0.0, t],
                        row_mask,
                    });
                    vertices.push(EyelashVertex {
                        position: [cx + hw, cy, cz],
                        normal,
                        uv: [1.0, t],
                        row_mask,
                    });
                }

                for seg in 0..segments {
                    let a = base_idx + seg * 2;
                    let b = a + 1;
                    let c = a + 2;
                    let d = c + 1;
                    indices.extend_from_slice(&[a, b, d, a, d, c]);
                }
            }
        };

        push_row(upper, true);
        push_row(lower, false);
        Self::new(ctx, &vertices, &indices)
    }
}

/// Atlas de cils RGBA8 sRGB (couleur native RGB + masque de couverture alpha en A, `flipY = false`).
pub struct EyelashTextures {
    _atlas_tex: Texture,
    atlas_view: TextureView,
}

impl EyelashTextures {
    pub fn from_rgba8_srgb(
        ctx: &RenderContext,
        width: u32,
        height: u32,
        atlas_srgb: &[u8],
    ) -> Result<Self, String> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("Dimensions de texture cils hors limites")?;
        if atlas_srgb.len() != expected {
            return Err("Taille du buffer de texture cils incompatible".into());
        }
        let atlas_tex = upload_rgba8_texture(
            ctx,
            "makeup-eyelash-atlas-srgb",
            width,
            height,
            TextureFormat::Rgba8UnormSrgb,
            atlas_srgb,
        );
        let atlas_view = atlas_tex.create_view(&Default::default());
        Ok(Self {
            _atlas_tex: atlas_tex,
            atlas_view,
        })
    }

    /// Génère un atlas synthétique de fibre de cil brun-noir natif effilé de la racine à la pointe
    /// avec masque de couverture alpha progressif.
    pub fn create_synthetic_lashes(
        ctx: &RenderContext,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let mut data = Vec::with_capacity((width * height * 4) as usize);
        for y in 0..height {
            let v = (y as f32 + 0.5) / height as f32; // 0 = racine, 1 = pointe
            for x in 0..width {
                let u = (x as f32 + 0.5) / width as f32;
                let dist = (u - 0.5).abs() * 2.0;
                // Profil effilé : large à la racine, fin en pointe.
                let profile_w = (1.0 - 0.70 * v * v).max(0.18);
                let alpha = if dist <= profile_w * 0.55 {
                    1.0
                } else if dist <= profile_w {
                    ((profile_w - dist) / (profile_w * 0.45).max(1e-4)).clamp(0.0, 1.0)
                } else {
                    0.0
                };
                // Couleur kératine brun très sombre native légèrement plus claire vers les pointes.
                let shade = 0.14 + 0.10 * v;
                let r = ((shade * 1.15).clamp(0.0, 1.0) * 255.0).round() as u8;
                let g = ((shade * 0.90).clamp(0.0, 1.0) * 255.0).round() as u8;
                let b = ((shade * 0.76).clamp(0.0, 1.0) * 255.0).round() as u8;
                let a = (alpha * 255.0).round() as u8;
                data.extend_from_slice(&[r, g, b, a]);
            }
        }
        Self::from_rgba8_srgb(ctx, width, height, &data)
    }
}

/// Pipeline de rendu Cils WGSL (variantes 1× et MSAA 4× alpha-to-coverage).
pub struct EyelashPipeline {
    bind_group_layout: BindGroupLayout,
    pipeline_1x: RenderPipeline,
    pipeline_msaa4_a2c: RenderPipeline,
    sampler: Sampler,
    uniform_buffer: Buffer,
}

impl EyelashPipeline {
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-eyelash-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/eyelash.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-eyelash-bgl"),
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
            label: Some("makeup-eyelash-layout"),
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

        let build_variant = |label: &str, sample_count: u32, alpha_to_coverage_enabled: bool| {
            device.create_render_pipeline(&RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&pipeline_layout),
                vertex: VertexState {
                    module: &shader,
                    entry_point: Some("vs_main"),
                    compilation_options: Default::default(),
                    buffers: &[Some(VertexBufferLayout {
                        array_stride: EyelashVertex::STRIDE,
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
                    cull_mode: None,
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
                multisample: MultisampleState {
                    count: sample_count,
                    mask: !0,
                    alpha_to_coverage_enabled,
                },
                multiview_mask: None,
                cache: ctx.pipeline_cache(),
            })
        };

        let pipeline_1x = build_variant("makeup-eyelash-1x-pipeline", 1, false);
        let pipeline_msaa4_a2c =
            build_variant("makeup-eyelash-msaa4-a2c-pipeline", MSAA_SAMPLE_COUNT, true);

        let sampler = device.create_sampler(&SamplerDescriptor {
            label: Some("makeup-eyelash-linear-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });

        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-eyelash-uniform"),
            size: EyelashUniform::SIZE_BYTES as u64,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        Self {
            bind_group_layout,
            pipeline_1x,
            pipeline_msaa4_a2c,
            sampler,
            uniform_buffer,
        }
    }

    fn create_bind_group(
        &self,
        ctx: &RenderContext,
        textures: &EyelashTextures,
    ) -> wgpu::BindGroup {
        ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-eyelash-bg"),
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
                    resource: BindingResource::TextureView(&textures.atlas_view),
                },
            ],
        })
    }

    /// Encode un rendu Cils 1× (alpha-test) dans `target`.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &EyelashMesh,
        textures: &EyelashTextures,
        uniform: &EyelashUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        let mut u_1x = *uniform;
        u_1x.render_flags[1] = 0.0;
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, u_1x.as_bytes());
        let bind_group = self.create_bind_group(ctx, textures);
        let (vp_w, vp_h) = target.active_dimensions();

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-eyelash-1x-pass"),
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
        pass.set_pipeline(&self.pipeline_1x);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    /// Soumet immédiatement un rendu Cils 1× hors-écran vers `target`.
    pub fn render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &EyelashMesh,
        textures: &EyelashTextures,
        uniform: &EyelashUniform,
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

    /// Encode un rendu Cils MSAA 4× avec alpha-to-coverage vers `target`.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &EyelashMesh,
        textures: &EyelashTextures,
        uniform: &EyelashUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        let mut u_msaa = *uniform;
        u_msaa.render_flags[1] = 1.0;
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, u_msaa.as_bytes());
        let bind_group = self.create_bind_group(ctx, textures);
        let (vp_w, vp_h) = target.active_dimensions();

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-eyelash-msaa4-a2c-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: target.msaa_color_view(),
                resolve_target: Some(target.resolve_view()),
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Clear(Color {
                        r: clear_color[0],
                        g: clear_color[1],
                        b: clear_color[2],
                        a: clear_color[3],
                    }),
                    store: StoreOp::Discard,
                },
            })],
            depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                view: target.msaa_depth_view(),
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
        pass.set_pipeline(&self.pipeline_msaa4_a2c);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    /// Soumet immédiatement un rendu Cils MSAA 4× alpha-to-coverage hors-écran.
    pub fn render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &EyelashMesh,
        textures: &EyelashTextures,
        uniform: &EyelashUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render_msaa(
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
