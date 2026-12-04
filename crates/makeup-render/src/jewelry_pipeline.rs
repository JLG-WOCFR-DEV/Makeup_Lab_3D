//! Pipeline de rendu Strass & Bijoux PBR WGSL (`jewelry_pbr.wgsl`) :
//! - Mode **Métal PBR** (argent, or jaune, or rose, titane noir — aligné sur `JEWELRY_METALS`) ;
//! - Mode **Gemme / Strass** (IOR élevé, dispersion chromatique RGB aux angles rasants, éclat spéculaire net).

use bytemuck::{Pod, Zeroable};
use wgpu::{
    BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingType, Buffer, BufferBindingType, BufferDescriptor, BufferUsages,
    Color, ColorTargetState, ColorWrites, CommandEncoder, CompareFunction, DepthBiasState,
    DepthStencilState, Face, FragmentState, FrontFace, IndexFormat, LoadOp, MultisampleState,
    Operations, PipelineLayoutDescriptor, PolygonMode, PrimitiveState, PrimitiveTopology,
    RenderPassColorAttachment, RenderPassDepthStencilAttachment, RenderPassDescriptor,
    RenderPipeline, RenderPipelineDescriptor, ShaderModuleDescriptor, ShaderSource, ShaderStages,
    StencilState, StoreOp, VertexAttribute, VertexBufferLayout, VertexFormat, VertexState,
    VertexStepMode,
};

use crate::{
    ToneMappingMode,
    common::{StudioCameraUniform, cross3, normalize3, srgb_u8_to_linear, tonemap_to_f32},
    context::{COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, RenderContext},
};

/// Métaux de bijouterie alignés sur `JEWELRY_METALS` (`apps/web-studio/src/jewelry.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JewelryMetalPreset {
    Silver,
    Gold,
    RoseGold,
    BlackTitanium,
}

impl JewelryMetalPreset {
    /// Couleur linéaire Rec. 709 alignée sur `JEWELRY_METALS`.
    #[must_use]
    pub fn linear_rgb(self) -> [f32; 3] {
        match self {
            Self::Silver => srgb_u8_to_linear(0xe8, 0xe9, 0xed),
            Self::Gold => srgb_u8_to_linear(0xe8, 0xbc, 0x69),
            Self::RoseGold => srgb_u8_to_linear(0xdf, 0xa6, 0x8f),
            Self::BlackTitanium => srgb_u8_to_linear(0x45, 0x49, 0x51),
        }
    }
}

/// Gemmes & strass alignés sur `apps/web-studio/src/avatar-jewelry.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JewelryGemPreset {
    /// Strass diamant clair (IOR 2,42, forte dispersion et éclat net).
    DiamondStrass,
    /// Cristal clair (`#eaf3ff`, IOR 1,75).
    Crystal,
    /// Cristal rose (`#e7adc5`, IOR 1,75).
    RoseCrystal,
    /// Améthyste (`#a04d99`, IOR 1,75).
    Amethyst,
}

impl JewelryGemPreset {
    /// Retourne `(rgb_linéaire, ior, dispersion, roughness)`.
    #[must_use]
    pub fn optical_params(self) -> ([f32; 3], f32, f32, f32) {
        match self {
            Self::DiamondStrass => (srgb_u8_to_linear(0xf4, 0xf8, 0xff), 2.42, 0.065, 0.035),
            Self::Crystal => (srgb_u8_to_linear(0xea, 0xf3, 0xff), 1.75, 0.040, 0.065),
            Self::RoseCrystal => (srgb_u8_to_linear(0xe7, 0xad, 0xc5), 1.75, 0.038, 0.065),
            Self::Amethyst => (srgb_u8_to_linear(0xa0, 0x4d, 0x99), 1.75, 0.042, 0.065),
        }
    }
}

/// Mode de matériau du shader `jewelry_pbr.wgsl`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JewelryMaterialMode {
    Metal,
    Gem,
}

/// Sommet d'un maillage bijou/strass (3 attributs ≤ limite 8 WebGPU, 32 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct JewelryVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub uv: [f32; 2],
}

impl JewelryVertex {
    pub const STRIDE: u64 = 32;
}

/// Uniforme GPU typé `bytemuck::Pod` du pipeline Strass & Bijoux (320 octets, aligné 16 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct JewelryUniform {
    pub camera: StudioCameraUniform,
    /// `(r, g, b, material_mode)` : `0.0` = Métal, `1.0` = Gemme/Strass
    pub base_color: [f32; 4],
    /// `(metallic, roughness, ior, dispersion)`
    pub pbr_params: [f32; 4],
    /// `(sparkle_intensity, transmission, clearcoat, tonemap_mode)`
    pub gem_params: [f32; 4],
}

impl JewelryUniform {
    pub const SIZE_BYTES: usize = core::mem::size_of::<Self>();

    /// Configuration studio en mode **Métal PBR** (`metallic = 1.0`, `roughness = 0.22`).
    #[must_use]
    pub fn metal(aspect: f32, preset: JewelryMetalPreset, tonemap: ToneMappingMode) -> Self {
        let rgb = preset.linear_rgb();
        Self {
            camera: StudioCameraUniform::with_camera(
                [0.0, 0.18, 2.3],
                [0.0, 0.0, 0.0],
                34.0,
                aspect,
            ),
            base_color: [rgb[0], rgb[1], rgb[2], 0.0],
            pbr_params: [1.0, 0.22, 1.50, 0.0],
            gem_params: [0.0, 0.0, 0.0, tonemap_to_f32(tonemap)],
        }
    }

    /// Configuration studio en mode **Gemme / Strass** (IOR élevé, dispersion chromatique RGB rasante).
    #[must_use]
    pub fn gem(aspect: f32, preset: JewelryGemPreset, tonemap: ToneMappingMode) -> Self {
        let (rgb, ior, dispersion, roughness) = preset.optical_params();
        Self {
            camera: StudioCameraUniform::with_camera(
                [0.0, 0.18, 2.3],
                [0.0, 0.0, 0.0],
                34.0,
                aspect,
            ),
            base_color: [rgb[0], rgb[1], rgb[2], 1.0],
            pbr_params: [0.0, roughness, ior, dispersion],
            gem_params: [1.65, 0.80, 0.80, tonemap_to_f32(tonemap)],
        }
    }

    #[must_use]
    pub fn mode(&self) -> JewelryMaterialMode {
        if self.base_color[3] >= 0.5 {
            JewelryMaterialMode::Gem
        } else {
            JewelryMaterialMode::Metal
        }
    }

    /// Sérialise l'uniforme sans copie via `bytemuck::bytes_of`.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

/// Maillage bijou / strass téléversé sur le GPU.
pub struct JewelryMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

impl JewelryMesh {
    pub fn new(
        ctx: &RenderContext,
        vertices: &[JewelryVertex],
        indices: &[u32],
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage bijou vide".into());
        }
        let vbytes = bytemuck::cast_slice(vertices);
        let ibytes = bytemuck::cast_slice(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-jewelry-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-jewelry-indices"),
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

    /// Génère un strass / gemme taille brillant facettée (normales plates par facette) face à `+Z`.
    pub fn create_faceted_gem(
        ctx: &RenderContext,
        radius: f32,
        facets: u32,
    ) -> Result<Self, String> {
        let n = facets.max(8);
        let r_table = radius * 0.52;
        let r_girdle = radius;
        let z_table = radius * 0.44;
        let z_girdle = radius * 0.08;
        let z_culet = -radius * 0.72;

        let mut vertices = Vec::new();
        let mut indices = Vec::new();

        let mut push_tri = |a: [f32; 3], b: [f32; 3], c: [f32; 3]| {
            let ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            let ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            let normal = normalize3(cross3(ab, ac));
            let base = vertices.len() as u32;
            for p in [a, b, c] {
                let u = 0.5 + p[0] / (2.0 * radius.max(1e-4));
                let v = 0.5 + p[1] / (2.0 * radius.max(1e-4));
                vertices.push(JewelryVertex {
                    position: p,
                    normal,
                    uv: [u, v],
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

            // Table frontale
            push_tri(table_center, t0, t1);
            // Facettes étoiles et couronne
            push_tri(t0, g0, gm);
            push_tri(t0, gm, t1);
            push_tri(t1, gm, g1);
            // Pavillon arrière
            push_tri(g0, culet, gm);
            push_tri(gm, culet, g1);
        }

        Self::new(ctx, &vertices, &indices)
    }

    /// Génère un tore lisse métallique (créole / anneau) face à `+Z`.
    pub fn create_metal_torus(
        ctx: &RenderContext,
        major_radius: f32,
        minor_radius: f32,
        radial_segments: u32,
        tubular_segments: u32,
    ) -> Result<Self, String> {
        let rs = radial_segments.max(8);
        let ts = tubular_segments.max(16);
        let mut vertices = Vec::with_capacity(((rs + 1) * (ts + 1)) as usize);
        let mut indices = Vec::with_capacity((rs * ts * 6) as usize);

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
                let px = r * cos_t;
                let py = r * sin_t;
                let pz = minor_radius * sin_p;

                let nx = cos_p * cos_t;
                let ny = cos_p * sin_t;
                let nz = sin_p;

                vertices.push(JewelryVertex {
                    position: [px, py, pz],
                    normal: [nx, ny, nz],
                    uv: [u, v],
                });
            }
        }

        let stride = ts + 1;
        for j in 0..rs {
            for i in 0..ts {
                let a = j * stride + i;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                indices.extend_from_slice(&[a, b, d, a, d, c]);
            }
        }

        Self::new(ctx, &vertices, &indices)
    }
}

/// Pipeline de rendu Strass & Bijoux PBR WGSL.
pub struct JewelryPipeline {
    bind_group_layout: BindGroupLayout,
    pipeline: RenderPipeline,
    uniform_buffer: Buffer,
}

impl JewelryPipeline {
    /// Compile le pipeline Strass & Bijoux en réutilisant `ctx.pipeline_cache()` si disponible.
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-jewelry-pbr-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/jewelry_pbr.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-jewelry-bgl"),
            entries: &[BindGroupLayoutEntry {
                binding: 0,
                visibility: ShaderStages::VERTEX_FRAGMENT,
                ty: BindingType::Buffer {
                    ty: BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });

        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-jewelry-layout"),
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
        ];

        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("makeup-jewelry-pbr-pipeline"),
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: JewelryVertex::STRIDE,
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

        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-jewelry-uniform"),
            size: JewelryUniform::SIZE_BYTES as u64,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        Self {
            bind_group_layout,
            pipeline,
            uniform_buffer,
        }
    }

    /// Encode la passe Strass & Bijoux dans le viewport actif de `target`.
    pub fn encode_render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &JewelryMesh,
        uniform: &JewelryUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, uniform.as_bytes());
        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-jewelry-bg"),
            layout: &self.bind_group_layout,
            entries: &[BindGroupEntry {
                binding: 0,
                resource: self.uniform_buffer.as_entire_binding(),
            }],
        });

        let (vp_w, vp_h) = target.active_dimensions();
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-jewelry-pbr-pass"),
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

    /// Soumet immédiatement un rendu Strass & Bijoux hors-écran vers `target`.
    pub fn render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &JewelryMesh,
        uniform: &JewelryUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render(ctx, target, mesh, uniform, clear_color, &mut encoder);
        ctx.queue.submit([encoder.finish()]);
    }
}
