//! Pipeline de rendu Cheveux Kajiya-Kay / Marschner WGSL (`hair_kajiya_kay.wgsl`)
//! avec support **alpha-to-coverage** MSAA 4× hors-écran (Lot 38b).
//!
//! Contrats alignés sur `apps/web-studio/src/hair-shading.ts` (`hair-shading-v1` à `v16`) :
//! - Lobes Marschner `R` (cuticule), `TRT` (réflexion interne teintée), `TT` (contre-jour pointes fines) ;
//! - Texture `Tangent` linéaire (`RGB` direction fibre en espace carte, bitangente inversée glTF, `A` racine 0 → pointe 1) ;
//! - Texture `Attribute` linéaire (`R` couverture, `G` profondeur/occlusion, `B` variation par mèche) ;
//! - Alpha-to-coverage matériel sur cible MSAA 4× (`MsaaRenderTarget`) + repli 1× (`DynamicRenderTarget`).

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
    common::{StudioCameraUniform, sampled_texture_2d, tonemap_to_f32, upload_rgba8_texture},
    context::{
        COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, MSAA_SAMPLE_COUNT,
        MsaaRenderTarget, RenderContext,
    },
};

/// Teintes mélaniques historiques alignées sur `HAIR_TINTS` (`apps/web-studio/src/hair-shading.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HairTintPreset {
    Brown,
    Black,
    Chestnut,
    Auburn,
    Blond,
    BeigeBlond,
}

impl HairTintPreset {
    /// Retourne `(eumelanin, pheomelanin)` en unités pbrt alignées sur `HAIR_TINTS`.
    #[must_use]
    pub const fn melanin(self) -> (f32, f32) {
        match self {
            Self::Brown => (1.0, 0.75),
            Self::Black => (4.0, 0.30),
            Self::Chestnut => (0.50, 0.50),
            Self::Auburn => (0.30, 1.40),
            Self::Blond => (0.12, 0.25),
            Self::BeigeBlond => (0.22, 0.18),
        }
    }
}

/// Sommet d'une carte de cheveux (4 attributs ≤ limite 8 WebGPU, 48 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct HairVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub tangent: [f32; 4],
    pub uv: [f32; 2],
}

impl HairVertex {
    pub const STRIDE: u64 = 48;
}

/// Uniforme GPU typé `bytemuck::Pod` du pipeline Cheveux (352 octets, aligné 16 octets).
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct HairUniform {
    pub camera: StudioCameraUniform,
    /// `(eumelanin, pheomelanin, dye_weight, ior)`
    pub melanin_params: [f32; 4],
    /// `(dye_r, dye_g, dye_b, root_darken)`
    pub tint_rgb: [f32; 4],
    /// `(roughness, r_intensity, trt_intensity, tt_intensity)`
    pub lobe_params: [f32; 4],
    /// `(cuticle_shift, micro_variation, root_fade_extent, tip_tt_boost)`
    pub cuticle_params: [f32; 4],
    /// `(alpha_to_coverage, alpha_cutoff, coverage_edge, tonemap_mode)`
    pub coverage_params: [f32; 4],
}

impl HairUniform {
    pub const SIZE_BYTES: usize = core::mem::size_of::<Self>();

    /// Configuration studio par défaut alignée sur `HAIR_SHADING` + `HAIR_SHADING_V16`.
    #[must_use]
    pub fn studio_default(aspect: f32, preset: HairTintPreset, tonemap: ToneMappingMode) -> Self {
        let (eumelanin, pheomelanin) = preset.melanin();
        Self {
            camera: StudioCameraUniform::studio_portrait(aspect),
            melanin_params: [eumelanin, pheomelanin, 0.0, 1.55],
            tint_rgb: [0.35, 0.18, 0.10, 0.12],
            lobe_params: [0.30, 1.0, 1.0, 1.0],
            cuticle_params: [0.035, 1.0, 0.14, 0.65],
            coverage_params: [1.0, 0.03, 0.12, tonemap_to_f32(tonemap)],
        }
    }

    /// Active ou désactive le mode alpha-to-coverage dans l'uniforme.
    pub fn set_alpha_to_coverage(&mut self, enabled: bool) {
        self.coverage_params[0] = if enabled { 1.0 } else { 0.0 };
    }

    /// Définit la concentration mélanique `(eumelanin, pheomelanin)`.
    pub fn set_melanin(&mut self, eumelanin: f32, pheomelanin: f32) {
        self.melanin_params[0] = eumelanin.max(0.0);
        self.melanin_params[1] = pheomelanin.max(0.0);
    }

    /// Définit une teinte de coloration linéaire `[r, g, b]` et son poids `[0, 1]`.
    pub fn set_dye_tint(&mut self, rgb_linear: [f32; 3], weight: f32) {
        self.tint_rgb[0] = rgb_linear[0];
        self.tint_rgb[1] = rgb_linear[1];
        self.tint_rgb[2] = rgb_linear[2];
        self.melanin_params[2] = weight.clamp(0.0, 1.0);
    }

    /// Définit la rugosité longitudinale et les intensités des lobes `R`, `TRT` et `TT`.
    pub fn set_lobes(&mut self, roughness: f32, r: f32, trt: f32, tt: f32) {
        self.lobe_params = [
            roughness.clamp(0.08, 0.85),
            r.max(0.0),
            trt.max(0.0),
            tt.max(0.0),
        ];
    }

    /// Sérialise l'uniforme sans copie via `bytemuck::bytes_of`.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

/// Maillage de cartes de cheveux téléversé sur le GPU.
pub struct HairMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

impl HairMesh {
    /// Crée les buffers GPU pour un maillage de cartes de cheveux.
    pub fn new(
        ctx: &RenderContext,
        vertices: &[HairVertex],
        indices: &[u32],
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage cheveux vide".into());
        }
        let vbytes = bytemuck::cast_slice(vertices);
        let ibytes = bytemuck::cast_slice(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-hair-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-hair-indices"),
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

    /// Génère un ensemble de cartes/mèches courbées en 3D face à la caméra (`+Z`) pour les
    /// qualifications hors-écran (plusieurs couches légèrement étagées en profondeur).
    pub fn create_hair_cards(
        ctx: &RenderContext,
        card_count: u32,
        segments_v: u32,
    ) -> Result<Self, String> {
        let cards = card_count.max(4);
        let sv = segments_v.max(8);
        let mut vertices = Vec::with_capacity((cards * 2 * (sv + 1)) as usize);
        let mut indices = Vec::with_capacity((cards * sv * 6) as usize);

        for c in 0..cards {
            let cf = c as f32 / (cards - 1) as f32;
            let angle = (cf - 0.5) * 1.45;
            let base_x = angle.sin() * 0.78;
            let base_z = angle.cos() * 0.45 + (c % 3) as f32 * 0.04;
            let half_w = 0.24;
            let base_idx = vertices.len() as u32;

            for iy in 0..=sv {
                let v = iy as f32 / sv as f32; // 0 = racine (haut), 1 = pointe (bas)
                let y = 0.78 - v * 1.56;
                let wave = (v * 3.8 + cf * 2.1).sin() * 0.06;
                let curve_z = base_z + (1.0 - (v - 0.35).powi(2) * 1.3).max(-0.2) * 0.28;
                let x_center = base_x + wave;

                // Normale frontale légèrement inclinée selon la courbure de la mèche.
                let nx = angle.sin() * 0.45;
                let ny = (0.35 - v) * 0.32;
                let nz = 0.85_f32;
                let n_len = (nx * nx + ny * ny + nz * nz).sqrt().max(1e-6);
                let normal = [nx / n_len, ny / n_len, nz / n_len];

                // Tangente dans la direction +U (largeur de la carte), bitangente le long de la mèche.
                let tx = angle.cos();
                let ty = 0.0;
                let tz = -angle.sin();
                let t_len = (tx * tx + tz * tz).sqrt().max(1e-6);
                let tangent = [tx / t_len, ty, tz / t_len, 1.0];

                for side in 0..2u32 {
                    let s = if side == 0 { -1.0 } else { 1.0 };
                    let px = x_center + tangent[0] * (s * half_w);
                    let pz = curve_z + tangent[2] * (s * half_w);
                    vertices.push(HairVertex {
                        position: [px, y, pz],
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

        Self::new(ctx, &vertices, &indices)
    }
}

/// Jeu de textures Epic Hair Cards linéaires (`Attribute` + `Tangent`, `flipY = false`).
pub struct HairTextures {
    _attribute_tex: Texture,
    attribute_view: TextureView,
    _tangent_tex: Texture,
    tangent_view: TextureView,
}

impl HairTextures {
    /// Téléverse les textures `Attribute` et `Tangent` au format `Rgba8Unorm` linéaire.
    pub fn from_rgba8(
        ctx: &RenderContext,
        width: u32,
        height: u32,
        attribute_linear: &[u8],
        tangent_linear: &[u8],
    ) -> Result<Self, String> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("Dimensions de textures cheveux hors limites")?;
        if attribute_linear.len() != expected || tangent_linear.len() != expected {
            return Err("Taille des buffers de textures cheveux incompatible".into());
        }
        let attribute_tex = upload_rgba8_texture(
            ctx,
            "makeup-hair-attribute-linear",
            width,
            height,
            TextureFormat::Rgba8Unorm,
            attribute_linear,
        );
        let tangent_tex = upload_rgba8_texture(
            ctx,
            "makeup-hair-tangent-linear",
            width,
            height,
            TextureFormat::Rgba8Unorm,
            tangent_linear,
        );
        let attribute_view = attribute_tex.create_view(&Default::default());
        let tangent_view = tangent_tex.create_view(&Default::default());
        Ok(Self {
            _attribute_tex: attribute_tex,
            attribute_view,
            _tangent_tex: tangent_tex,
            tangent_view,
        })
    }

    /// Crée un atlas synthétique de cartes de mèches avec brins pleins, bords à couverture
    /// partielle (pour qualifier l'alpha-to-coverage MSAA 4×), variation par brin sur `B`,
    /// profondeur sur `G` et gradient racine→pointe sur `Tangent.a`.
    pub fn create_synthetic_cards(
        ctx: &RenderContext,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let count = (width * height) as usize;
        let mut attribute = Vec::with_capacity(count * 4);
        let mut tangent = Vec::with_capacity(count * 4);

        for y in 0..height {
            let v = (y as f32 + 0.5) / height as f32; // 0 = racine, 1 = pointe
            for x in 0..width {
                let u = (x as f32 + 0.5) / width as f32;
                // 10 brins verticaux par carte avec bords progressifs (zones à couverture partielle).
                let strand_f = u * 10.0;
                let strand_id = strand_f.floor();
                let local_u = strand_f.fract() - 0.5;
                // Effilement vers la pointe et frange semi-transparente sur les bords des brins.
                let half_width = 0.40 * (1.0 - 0.42 * v * v);
                let dist = local_u.abs();
                let cov = if dist <= half_width * 0.55 {
                    1.0
                } else if dist <= half_width {
                    let t = (half_width - dist) / (half_width * 0.45).max(1e-4);
                    t.clamp(0.0, 1.0)
                } else {
                    0.0
                };
                // Profondeur G : plus lumineux au centre de la carte, plus ombré sur les côtés.
                let depth = (1.0 - (u - 0.5).abs() * 0.75).clamp(0.25, 1.0);
                // Graine par brin sur B (déterministe).
                let seed = ((strand_id * 0.37 + 0.19).sin() * 43_758.547).fract().abs();

                attribute.extend_from_slice(&[
                    (cov * 255.0).round() as u8,
                    (depth * 255.0).round() as u8,
                    (seed * 255.0).round() as u8,
                    255,
                ]);

                // Direction fibre légèrement ondulée le long de V : R=dx, G=dy (en convention glTF), B=0.5, A=v.
                let tilt_x =
                    ((v * core::f32::consts::TAU + strand_id * 0.7).sin() * 0.18).clamp(-0.5, 0.5);
                let dir_x = tilt_x;
                let dir_y = -(1.0 - tilt_x * tilt_x).sqrt();
                let tr = ((dir_x * 0.5 + 0.5) * 255.0).round() as u8;
                let tg = ((dir_y * 0.5 + 0.5) * 255.0).round() as u8;
                let ta = (v * 255.0).round() as u8;
                tangent.extend_from_slice(&[tr, tg, 128, ta]);
            }
        }

        Self::from_rgba8(ctx, width, height, &attribute, &tangent)
    }
}

/// Pipeline de rendu Cheveux WGSL compilant les variantes MSAA 4× alpha-to-coverage et 1×.
pub struct HairPipeline {
    bind_group_layout: BindGroupLayout,
    pipeline_msaa4_a2c: RenderPipeline,
    pipeline_1x: RenderPipeline,
    sampler: Sampler,
    uniform_buffer: Buffer,
}

impl HairPipeline {
    /// Compile les deux variantes du pipeline Cheveux (`MSAA 4× alpha-to-coverage` et `1×`).
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-hair-kajiya-kay-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/hair_kajiya_kay.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-hair-bgl"),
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
                sampled_texture_2d(3),
            ],
        });

        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-hair-layout"),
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
                format: VertexFormat::Float32x4,
                offset: 24,
                shader_location: 2,
            },
            VertexAttribute {
                format: VertexFormat::Float32x2,
                offset: 40,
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
                        array_stride: HairVertex::STRIDE,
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
                    // Cartes de cheveux rendues double face (comme `THREE.DoubleSide`).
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
            build_variant("makeup-hair-msaa4-a2c-pipeline", MSAA_SAMPLE_COUNT, true);
        let pipeline_1x = build_variant("makeup-hair-1x-pipeline", 1, false);

        let sampler = device.create_sampler(&SamplerDescriptor {
            label: Some("makeup-hair-linear-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });

        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-hair-uniform"),
            size: HairUniform::SIZE_BYTES as u64,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        Self {
            bind_group_layout,
            pipeline_msaa4_a2c,
            pipeline_1x,
            sampler,
            uniform_buffer,
        }
    }

    fn create_bind_group(&self, ctx: &RenderContext, textures: &HairTextures) -> wgpu::BindGroup {
        ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-hair-bg"),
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
                    resource: BindingResource::TextureView(&textures.attribute_view),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: BindingResource::TextureView(&textures.tangent_view),
                },
            ],
        })
    }

    /// Encode la passe Cheveux en **MSAA 4× avec alpha-to-coverage** résolue vers `target`.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &HairMesh,
        textures: &HairTextures,
        uniform: &HairUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, uniform.as_bytes());
        let bind_group = self.create_bind_group(ctx, textures);
        let (vp_w, vp_h) = target.active_dimensions();

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-hair-msaa4-a2c-pass"),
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

    /// Soumet immédiatement un rendu Cheveux MSAA 4× alpha-to-coverage hors-écran.
    pub fn render_msaa(
        &self,
        ctx: &RenderContext,
        target: &MsaaRenderTarget,
        mesh: &HairMesh,
        textures: &HairTextures,
        uniform: &HairUniform,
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

    /// Encode la passe Cheveux 1× (repli alpha-test sans MSAA) dans `target`.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render_1x(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &HairMesh,
        textures: &HairTextures,
        uniform: &HairUniform,
        clear_color: [f64; 4],
        encoder: &mut CommandEncoder,
    ) {
        let mut u_1x = *uniform;
        u_1x.set_alpha_to_coverage(false);
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, u_1x.as_bytes());
        let bind_group = self.create_bind_group(ctx, textures);
        let (vp_w, vp_h) = target.active_dimensions();

        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-hair-1x-pass"),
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

    /// Soumet immédiatement un rendu Cheveux 1× hors-écran.
    pub fn render_1x(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &HairMesh,
        textures: &HairTextures,
        uniform: &HairUniform,
        clear_color: [f64; 4],
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render_1x(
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
