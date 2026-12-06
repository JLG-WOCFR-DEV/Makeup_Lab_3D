//! Pipeline GPU « vraies mèches 3D » (`StrandHairPipeline`, Lot 42a) orientées caméra
//! en vertex shader (`hair_strands.wgsl`).
//!
//! Caractéristiques :
//! - Convertit un [`StrandGroom`] (`.hair` SAFE-Hair / USC-HairSalon ou démo bouclée) en rubans
//!   de quad-strips à 2 sommets par nœud (`side = -1 / +1`, tangente, `t ∈ [0, 1]`, épaisseur,
//!   graine de variation, AO profondeur racine/intérieure, couleur fibre) ;
//! - Largeur minimale anti-aliasing calculée en espace écran dans le vertex shader ;
//! - Shading Marschner / Kajiya-Kay (`R` + `TRT` + `TT`), mélanine compatible [`HairUniform`] ;
//! - Supporte MSAA 4× **alpha-to-coverage** (`MsaaRenderTarget`), passe 1× (`DynamicRenderTarget`),
//!   passe 1× à **profondeur partagée** (`LoadOp::Load` sur couleur + profondeur) et passe
//!   profondeur `R32Float` pour le compositeur multi-pipelines natif.

use bytemuck::{Pod, Zeroable};
use wgpu::{
    BindGroup, BindGroupDescriptor, BindGroupEntry, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingType, Buffer, BufferBindingType, BufferDescriptor, BufferUsages,
    Color, ColorTargetState, ColorWrites, CommandEncoder, CompareFunction, DepthBiasState,
    DepthStencilState, FragmentState, FrontFace, IndexFormat, LoadOp, MultisampleState, Operations,
    PipelineLayoutDescriptor, PolygonMode, PrimitiveState, PrimitiveTopology,
    RenderPassColorAttachment, RenderPassDepthStencilAttachment, RenderPassDescriptor,
    RenderPipeline, RenderPipelineDescriptor, ShaderModuleDescriptor, ShaderSource, ShaderStages,
    StencilState, StoreOp, TextureFormat, TextureView, VertexAttribute, VertexBufferLayout,
    VertexFormat, VertexState, VertexStepMode,
};

use crate::{
    HairTintPreset, HairUniform, ToneMappingMode,
    context::{
        COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, MSAA_SAMPLE_COUNT,
        MsaaRenderTarget, RenderContext,
    },
    strand_hair::StrandGroom,
};

/// Sommet d'un ruban de mèche 3D orienté caméra (5 attributs ≤ limite 8 WebGPU, 64 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct StrandHairVertex {
    /// Position 3D du nœud sur l'axe central de la mèche.
    pub position: [f32; 3],
    /// Côté du ruban (`-1.0` ou `+1.0`).
    pub side: f32,
    /// `(tangent.x, tangent.y, tangent.z, root_to_tip t ∈ [0, 1])`.
    pub tangent_t: [f32; 4],
    /// `(half_width_world, seed_variation ∈ [0, 1], depth_ao ∈ [0, 1], opacity ∈ [0, 1])`.
    pub strand_params: [f32; 4],
    /// `(fiber_r, fiber_g, fiber_b, fiber_color_weight)`.
    pub color_weight: [f32; 4],
}

impl StrandHairVertex {
    pub const STRIDE: u64 = 64;
}

/// Uniforme GPU typé `bytemuck::Pod` du pipeline Mèches 3D (368 octets, aligné 16 octets).
/// Embarque directement [`HairUniform`] (`HairMaterialUniform`) + paramètres viewport AA.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct StrandHairUniform {
    pub hair: HairUniform,
    /// `(viewport_width, viewport_height, min_pixel_width, width_scale)`
    pub screen_params: [f32; 4],
}

impl StrandHairUniform {
    pub const SIZE_BYTES: usize = core::mem::size_of::<Self>();

    /// Enveloppe un [`HairUniform`] existant avec les paramètres anti-aliasing de rubans 3D.
    #[must_use]
    pub fn from_hair_uniform(hair: HairUniform, viewport_width: u32, viewport_height: u32) -> Self {
        Self {
            hair,
            screen_params: [
                viewport_width.max(64) as f32,
                viewport_height.max(64) as f32,
                1.15,
                1.0,
            ],
        }
    }

    /// Configuration studio par défaut alignée sur `HairUniform::studio_default`.
    #[must_use]
    pub fn studio_default(
        aspect: f32,
        preset: HairTintPreset,
        tonemap: ToneMappingMode,
        viewport_width: u32,
        viewport_height: u32,
    ) -> Self {
        Self::from_hair_uniform(
            HairUniform::studio_default(aspect, preset, tonemap),
            viewport_width,
            viewport_height,
        )
    }

    /// Règle la largeur minimale en pixels écran (anti-aliasing anti-scintillement) et l'échelle.
    pub fn set_ribbon_width(&mut self, min_pixel_width: f32, width_scale: f32) {
        self.screen_params[2] = min_pixel_width.clamp(0.5, 4.0);
        self.screen_params[3] = width_scale.clamp(0.25, 4.0);
    }

    /// Sérialise l'uniforme sans copie via `bytemuck::bytes_of`.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

/// Maillage GPU de rubans de mèches 3D prêt à être rendu par [`StrandHairPipeline`].
pub struct StrandHairMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    vertex_count: u32,
    index_count: u32,
    strand_count: u32,
    fiber_point_count: u32,
}

impl StrandHairMesh {
    /// Convertit un [`StrandGroom`] en maillage GPU de quad-strips (2 sommets par nœud)
    /// avec tangentes lissées, variation par fibre et occlusion de profondeur racine/intérieure.
    pub fn from_groom(ctx: &RenderContext, groom: &StrandGroom) -> Result<Self, String> {
        let (vertices, indices, valid_strands, fiber_points) = build_strand_ribbon_geometry(groom)?;
        Self::from_raw(ctx, &vertices, &indices, valid_strands, fiber_points)
    }

    /// Crée directement les buffers GPU à partir de tableaux de sommets et d'indices pré-calculés.
    pub fn from_raw(
        ctx: &RenderContext,
        vertices: &[StrandHairVertex],
        indices: &[u32],
        strand_count: u32,
        fiber_point_count: u32,
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage de mèches 3D vide".into());
        }
        let vbytes = bytemuck::cast_slice(vertices);
        let ibytes = bytemuck::cast_slice(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-strand-hair-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-strand-hair-indices"),
            size: ibytes.len() as u64,
            usage: BufferUsages::INDEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&index_buffer, 0, ibytes);

        Ok(Self {
            vertex_buffer,
            index_buffer,
            vertex_count: vertices.len() as u32,
            index_count: indices.len() as u32,
            strand_count,
            fiber_point_count,
        })
    }

    #[must_use]
    pub fn vertex_count(&self) -> u32 {
        self.vertex_count
    }

    #[must_use]
    pub fn index_count(&self) -> u32 {
        self.index_count
    }

    #[must_use]
    pub fn triangle_count(&self) -> u32 {
        self.index_count / 3
    }

    #[must_use]
    pub fn strand_count(&self) -> u32 {
        self.strand_count
    }

    #[must_use]
    pub fn fiber_point_count(&self) -> u32 {
        self.fiber_point_count
    }
}

/// Construit les sommets/indices de rubans orientés caméra depuis un [`StrandGroom`].
pub fn build_strand_ribbon_geometry(
    groom: &StrandGroom,
) -> Result<(Vec<StrandHairVertex>, Vec<u32>, u32, u32), String> {
    if groom.points.len() < 2 {
        return Err("Groom .hair insuffisant (< 2 points)".into());
    }

    // Estime le centre interne du scalp (moyenne des racines) et le rayon externe maximal
    // afin de calculer une occlusion de profondeur intérieure/racine réaliste par nœud.
    let mut root_sum = [0.0_f64; 3];
    let mut root_n = 0usize;
    for strand in groom.iter_strands() {
        if let Some(&r) = strand.points.first() {
            root_sum[0] += f64::from(r[0]);
            root_sum[1] += f64::from(r[1]);
            root_sum[2] += f64::from(r[2]);
            root_n += 1;
        }
    }
    let core_center = if root_n > 0 {
        [
            (root_sum[0] / root_n as f64) as f32,
            (root_sum[1] / root_n as f64) as f32,
            (root_sum[2] / root_n as f64) as f32,
        ]
    } else {
        [0.0, 0.0, 0.0]
    };

    let mut max_rad = 1e-4_f32;
    for p in &groom.points {
        let dx = p[0] - core_center[0];
        let dy = p[1] - core_center[1];
        let dz = p[2] - core_center[2];
        max_rad = max_rad.max((dx * dx + dy * dy + dz * dz).sqrt());
    }

    let mut vertices = Vec::with_capacity(groom.points.len() * 2);
    let mut indices = Vec::with_capacity(groom.points.len().saturating_mul(6));
    let mut valid_strands = 0u32;
    let mut fiber_points = 0u32;

    let default_half_w = (groom.default_thickness * 0.5).max(1e-4);
    let default_opacity = (1.0 - groom.default_transparency).clamp(0.08, 1.0);
    let has_per_point_color = groom.color.is_some();

    for strand in groom.iter_strands() {
        let pts = strand.points;
        if pts.len() < 2 {
            continue;
        }
        valid_strands = valid_strands.saturating_add(1);
        fiber_points = fiber_points.saturating_add(pts.len() as u32);

        let seed = strand_hash_01(strand.strand_index as u32);
        let seg_count = (pts.len() - 1) as f32;
        let base_vertex = vertices.len() as u32;

        for (i, &p) in pts.iter().enumerate() {
            let t = i as f32 / seg_count;
            let tangent = if i == 0 {
                normalize3(sub3(pts[1], pts[0]))
            } else if i + 1 == pts.len() {
                normalize3(sub3(pts[i], pts[i - 1]))
            } else {
                normalize3(sub3(pts[i + 1], pts[i - 1]))
            };

            let half_w = strand
                .thickness
                .and_then(|arr| arr.get(i).copied())
                .map_or(default_half_w, |th| (th * 0.5).max(1e-4));

            let opacity = strand
                .transparency
                .and_then(|arr| arr.get(i).copied())
                .map_or(default_opacity, |tr| (1.0 - tr).clamp(0.08, 1.0));

            let (col_rgb, col_w) = match strand.color.and_then(|arr| arr.get(i).copied()) {
                Some(c) => (c, if has_per_point_color { 1.0 } else { 0.0 }),
                None => (groom.default_color, 0.0),
            };

            // Occlusion de profondeur radiale : les fibres profondes proches du centre crânien
            // sont plus ombrées que la couche externe exposée aux lumières studio.
            let dx = p[0] - core_center[0];
            let dy = p[1] - core_center[1];
            let dz = p[2] - core_center[2];
            let radial_norm = ((dx * dx + dy * dy + dz * dz).sqrt() / max_rad).clamp(0.0, 1.0);
            let depth_ao = (0.38 + 0.62 * radial_norm.powf(0.85)).clamp(0.32, 1.0);

            for side in [-1.0_f32, 1.0_f32] {
                vertices.push(StrandHairVertex {
                    position: p,
                    side,
                    tangent_t: [tangent[0], tangent[1], tangent[2], t],
                    strand_params: [half_w, seed, depth_ao, opacity],
                    color_weight: [col_rgb[0], col_rgb[1], col_rgb[2], col_w],
                });
            }
        }

        for seg in 0..(pts.len() - 1) as u32 {
            let a = base_vertex + seg * 2;
            let b = a + 1;
            let c = a + 2;
            let d = c + 1;
            indices.extend_from_slice(&[a, b, d, a, d, c]);
        }
    }

    if vertices.is_empty() || indices.is_empty() {
        return Err("Aucune mèche exploitable (≥ 2 points) dans le groom".into());
    }

    Ok((vertices, indices, valid_strands, fiber_points))
}

/// Pipeline GPU de rendu « vraies mèches 3D » compilant les variantes :
/// - MSAA 4× alpha-to-coverage (`MsaaRenderTarget`) ;
/// - 1× standard et profondeur partagée (`DynamicRenderTarget`) ;
/// - Profondeur `R32Float` pour le compositeur multi-pipelines natif.
pub struct StrandHairPipeline {
    pipeline_msaa4_a2c: RenderPipeline,
    pipeline_1x: RenderPipeline,
    pipeline_depth_r32: RenderPipeline,
    uniform_buffer_msaa: Buffer,
    uniform_buffer_1x: Buffer,
    uniform_buffer_depth: Buffer,
    bind_group_msaa: BindGroup,
    bind_group_1x: BindGroup,
    bind_group_depth: BindGroup,
}

impl StrandHairPipeline {
    /// Compile les variantes WGSL du pipeline Mèches 3D (`MSAA 4× A2C`, `1×`, `R32Float depth`).
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-hair-strands-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/hair_strands.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-strand-hair-bgl"),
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
            label: Some("makeup-strand-hair-layout"),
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
                format: VertexFormat::Float32,
                offset: 12,
                shader_location: 1,
            },
            VertexAttribute {
                format: VertexFormat::Float32x4,
                offset: 16,
                shader_location: 2,
            },
            VertexAttribute {
                format: VertexFormat::Float32x4,
                offset: 32,
                shader_location: 3,
            },
            VertexAttribute {
                format: VertexFormat::Float32x4,
                offset: 48,
                shader_location: 4,
            },
        ];

        let build_color_variant =
            |label: &str, sample_count: u32, alpha_to_coverage_enabled: bool| {
                device.create_render_pipeline(&RenderPipelineDescriptor {
                    label: Some(label),
                    layout: Some(&pipeline_layout),
                    vertex: VertexState {
                        module: &shader,
                        entry_point: Some("vs_main"),
                        compilation_options: Default::default(),
                        buffers: &[Some(VertexBufferLayout {
                            array_stride: StrandHairVertex::STRIDE,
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

        let pipeline_msaa4_a2c =
            build_color_variant("makeup-strand-hair-msaa4-a2c", MSAA_SAMPLE_COUNT, true);
        let pipeline_1x = build_color_variant("makeup-strand-hair-1x", 1, false);

        let pipeline_depth_r32 = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("makeup-strand-hair-depth-r32"),
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: StrandHairVertex::STRIDE,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &attributes,
                })],
            },
            fragment: Some(FragmentState {
                module: &shader,
                entry_point: Some("fs_depth"),
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: TextureFormat::R32Float,
                    blend: None,
                    write_mask: ColorWrites::RED,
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
            multisample: MultisampleState::default(),
            multiview_mask: None,
            cache: ctx.pipeline_cache(),
        });

        let mk_uniform_and_bg = |label_buf: &str, label_bg: &str| {
            let buf = device.create_buffer(&BufferDescriptor {
                label: Some(label_buf),
                size: StrandHairUniform::SIZE_BYTES as u64,
                usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            let bg = device.create_bind_group(&BindGroupDescriptor {
                label: Some(label_bg),
                layout: &bind_group_layout,
                entries: &[BindGroupEntry {
                    binding: 0,
                    resource: buf.as_entire_binding(),
                }],
            });
            (buf, bg)
        };

        let (uniform_buffer_msaa, bind_group_msaa) =
            mk_uniform_and_bg("makeup-strand-hair-u-msaa", "makeup-strand-hair-bg-msaa");
        let (uniform_buffer_1x, bind_group_1x) =
            mk_uniform_and_bg("makeup-strand-hair-u-1x", "makeup-strand-hair-bg-1x");
        let (uniform_buffer_depth, bind_group_depth) =
            mk_uniform_and_bg("makeup-strand-hair-u-depth", "makeup-strand-hair-bg-depth");

        Self {
            pipeline_msaa4_a2c,
            pipeline_1x,
            pipeline_depth_r32,
            uniform_buffer_msaa,
            uniform_buffer_1x,
            uniform_buffer_depth,
            bind_group_msaa,
            bind_group_1x,
            bind_group_depth,
        }
    }

    /// Encode la passe Mèches 3D en **MSAA 4× alpha-to-coverage** résolue vers `target`.
    pub fn encode_render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        let (vp_w, vp_h) = target.active_dimensions();
        let mut u = *uniform;
        u.hair.set_alpha_to_coverage(true);
        u.screen_params[0] = vp_w as f32;
        u.screen_params[1] = vp_h as f32;
        ctx.queue
            .write_buffer(&self.uniform_buffer_msaa, 0, u.as_bytes());

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-strand-hair-msaa4-a2c-pass"),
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
        pass.set_bind_group(0, &self.bind_group_msaa, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    /// Soumet immédiatement un rendu Mèches 3D MSAA 4× alpha-to-coverage hors-écran.
    pub fn render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render_msaa(ctx, target, mesh, uniform, clear_color, &mut encoder);
        ctx.queue.submit([encoder.finish()]);
    }

    /// Encode la passe Mèches 3D 1× (efface couleur & profondeur) dans `DynamicRenderTarget`.
    pub fn encode_render_1x(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        self.encode_render_1x_internal(ctx, target, mesh, uniform, Some(clear_color), encoder);
    }

    /// Encode la passe Mèches 3D 1× **en partageant la couleur et la profondeur existantes**
    /// (`LoadOp::Load`) de `DynamicRenderTarget` (composition directe sur la peau/tête déjà rendue).
    pub fn encode_render_1x_shared_depth(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        encoder: &mut CommandEncoder,
    ) {
        self.encode_render_1x_internal(ctx, target, mesh, uniform, None, encoder);
    }

    fn encode_render_1x_internal(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        clear_color: Option<[f64; 4]>,
        encoder: &mut CommandEncoder,
    ) {
        let (vp_w, vp_h) = target.active_dimensions();
        let mut u = *uniform;
        u.hair.set_alpha_to_coverage(false);
        u.screen_params[0] = vp_w as f32;
        u.screen_params[1] = vp_h as f32;
        ctx.queue
            .write_buffer(&self.uniform_buffer_1x, 0, u.as_bytes());

        let (color_load, depth_load) = match clear_color {
            Some(c) => (
                LoadOp::Clear(Color {
                    r: c[0],
                    g: c[1],
                    b: c[2],
                    a: c[3],
                }),
                LoadOp::Clear(1.0),
            ),
            None => (LoadOp::Load, LoadOp::Load),
        };

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-strand-hair-1x-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: target.color_view(),
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: color_load,
                    store: StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                view: target.depth_view(),
                depth_ops: Some(Operations {
                    load: depth_load,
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
        pass.set_bind_group(0, &self.bind_group_1x, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    /// Soumet immédiatement un rendu Mèches 3D 1× hors-écran.
    pub fn render_1x(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render_1x(ctx, target, mesh, uniform, clear_color, &mut encoder);
        ctx.queue.submit([encoder.finish()]);
    }

    /// Encode la passe profondeur `R32Float` des rubans de mèches 3D orientés caméra
    /// (alignée au pixel près avec la passe couleur MSAA 4× pour le compositeur multi-pipelines).
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render_depth_r32(
        &self,
        ctx: &RenderContext,
        out_r32_view: &TextureView,
        scratch_depth_view: &TextureView,
        mesh: &StrandHairMesh,
        uniform: &StrandHairUniform,
        vp_w: u32,
        vp_h: u32,
        encoder: &mut CommandEncoder,
    ) {
        let mut u = *uniform;
        u.screen_params[0] = vp_w as f32;
        u.screen_params[1] = vp_h as f32;
        ctx.queue
            .write_buffer(&self.uniform_buffer_depth, 0, u.as_bytes());

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-strand-hair-depth-r32-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: out_r32_view,
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Clear(Color {
                        r: 1.0,
                        g: 1.0,
                        b: 1.0,
                        a: 1.0,
                    }),
                    store: StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                view: scratch_depth_view,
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
        pass.set_pipeline(&self.pipeline_depth_r32);
        pass.set_bind_group(0, &self.bind_group_depth, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }
}

fn strand_hash_01(idx: u32) -> f32 {
    let mut x = idx.wrapping_mul(0x9e37_79b9) ^ 0x517c_c1b7;
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    (x as f32) / (u32::MAX as f32)
}

fn sub3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if len <= 1e-8 {
        [0.0, -1.0, 0.0]
    } else {
        [v[0] / len, v[1] / len, v[2] / len]
    }
}
