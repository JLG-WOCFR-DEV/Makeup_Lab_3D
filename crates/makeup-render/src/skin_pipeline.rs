//! Pipeline de rendu Peau PBR WGSL : maillage peau (positions, normales, tangentes, UV0, UV1),
//! normale tangentielle `normalScale = (1, -1)`, SRMF (`F0 = 0.08 * R`), film maquillage KM
//! issu de `PaintPipeline`, éclairage studio 3 points et tonemapping Neutral / AgX.

use wgpu::{
    AddressMode, BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingResource, BindingType, Buffer, BufferBindingType,
    BufferDescriptor, BufferUsages, Color, ColorTargetState, ColorWrites, CommandEncoder,
    CompareFunction, DepthBiasState, DepthStencilState, Extent3d, Face, FilterMode, FragmentState,
    FrontFace, IndexFormat, LoadOp, MipmapFilterMode, MultisampleState, Operations, Origin3d,
    PipelineLayoutDescriptor, PolygonMode, PrimitiveState, PrimitiveTopology,
    RenderPassColorAttachment, RenderPassDepthStencilAttachment, RenderPassDescriptor,
    RenderPipeline, RenderPipelineDescriptor, Sampler, SamplerBindingType, SamplerDescriptor,
    ShaderModuleDescriptor, ShaderSource, ShaderStages, StencilState, StoreOp,
    TexelCopyBufferLayout, TexelCopyTextureInfo, Texture, TextureAspect, TextureDescriptor,
    TextureDimension, TextureFormat, TextureSampleType, TextureUsages, TextureView,
    TextureViewDimension, VertexAttribute, VertexBufferLayout, VertexFormat, VertexState,
    VertexStepMode,
};

use crate::{
    context::{
        COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, RenderContext,
        u32_slice_to_bytes,
    },
    paint_pipeline::GpuPaintAtlas,
};

/// Sommet d'un maillage de peau (5 attributs ≤ limite de 8 attributs WebGPU, 56 octets).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SkinVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub tangent: [f32; 4],
    pub uv0: [f32; 2],
    pub uv1: [f32; 2],
}

impl SkinVertex {
    pub const STRIDE: u64 = 56;

    fn write_bytes(&self, out: &mut Vec<u8>) {
        for v in self.position {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for v in self.normal {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for v in self.tangent {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for v in self.uv0 {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for v in self.uv1 {
            out.extend_from_slice(&v.to_le_bytes());
        }
    }
}

/// Maillage de peau téléversé sur le GPU.
pub struct SkinMesh {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

impl SkinMesh {
    /// Crée les buffers GPU (sommets + indices `u32`) d'un maillage de peau.
    pub fn new(
        ctx: &RenderContext,
        vertices: &[SkinVertex],
        indices: &[u32],
    ) -> Result<Self, String> {
        if vertices.is_empty() || indices.is_empty() {
            return Err("Maillage peau vide".into());
        }
        let mut vbytes = Vec::with_capacity(vertices.len() * SkinVertex::STRIDE as usize);
        for v in vertices {
            v.write_bytes(&mut vbytes);
        }
        let ibytes = u32_slice_to_bytes(indices);

        let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-skin-vertices"),
            size: vbytes.len() as u64,
            usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&vertex_buffer, 0, &vbytes);

        let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-skin-indices"),
            size: ibytes.len() as u64,
            usage: BufferUsages::INDEX | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        ctx.queue.write_buffer(&index_buffer, 0, &ibytes);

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

    /// Génère un dôme facial paramétrique (sphère frontale avec normales, tangentes cohérentes,
    /// UV0 peau et UV1 maquillage) pour les tests et aperçus autonomes sans asset externe.
    pub fn create_face_dome(
        ctx: &RenderContext,
        segments_u: u32,
        segments_v: u32,
        radius: f32,
    ) -> Result<Self, String> {
        let su = segments_u.max(8);
        let sv = segments_v.max(8);
        let mut vertices = Vec::with_capacity(((su + 1) * (sv + 1)) as usize);
        let mut indices = Vec::with_capacity((su * sv * 6) as usize);

        for iy in 0..=sv {
            let v_frac = iy as f32 / sv as f32;
            // Latitude de -70° à +70°
            let theta = (v_frac - 0.5) * 2.2;
            let cos_t = theta.cos();
            let sin_t = theta.sin();
            for ix in 0..=su {
                let u_frac = ix as f32 / su as f32;
                // Longitude de -75° à +75° face à +Z
                let phi = (u_frac - 0.5) * 2.6;
                let sin_p = phi.sin();
                let cos_p = phi.cos();

                let nx = cos_t * sin_p;
                let ny = sin_t;
                let nz = cos_t * cos_p;
                let px = nx * radius;
                let py = ny * radius * 1.18;
                let pz = nz * radius;

                // Tangente dans la direction +u (dP/dphi)
                let tx = cos_p;
                let ty = 0.0;
                let tz = -sin_p;

                let uv0 = [u_frac, 1.0 - v_frac];
                let uv1 = [u_frac, 1.0 - v_frac];

                vertices.push(SkinVertex {
                    position: [px, py, pz],
                    normal: [nx, ny, nz],
                    tangent: [tx, ty, tz, 1.0],
                    uv0,
                    uv1,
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

        Self::new(ctx, &vertices, &indices)
    }
}

/// Jeu de textures peau native sur UV0 (albédo sRGB, normale Epic linéaire, SRMF linéaire).
pub struct SkinTextures {
    _albedo_tex: Texture,
    albedo_view: TextureView,
    _normal_tex: Texture,
    normal_view: TextureView,
    _srmf_tex: Texture,
    srmf_view: TextureView,
}

impl SkinTextures {
    /// Téléverse trois textures RGBA8 (albédo en `Rgba8UnormSrgb`, normale et SRMF en `Rgba8Unorm` linéaire).
    pub fn from_rgba8(
        ctx: &RenderContext,
        width: u32,
        height: u32,
        albedo_srgb: &[u8],
        normal_linear: &[u8],
        srmf_linear: &[u8],
    ) -> Result<Self, String> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("Dimensions de textures peau hors limites")?;
        if albedo_srgb.len() != expected
            || normal_linear.len() != expected
            || srmf_linear.len() != expected
        {
            return Err("Taille des buffers de textures peau incompatible".into());
        }
        let albedo_tex = upload_rgba8_texture(
            ctx,
            "makeup-skin-albedo-srgb",
            width,
            height,
            TextureFormat::Rgba8UnormSrgb,
            albedo_srgb,
        );
        let normal_tex = upload_rgba8_texture(
            ctx,
            "makeup-skin-normal-linear",
            width,
            height,
            TextureFormat::Rgba8Unorm,
            normal_linear,
        );
        let srmf_tex = upload_rgba8_texture(
            ctx,
            "makeup-skin-srmf-linear",
            width,
            height,
            TextureFormat::Rgba8Unorm,
            srmf_linear,
        );
        let albedo_view = albedo_tex.create_view(&Default::default());
        let normal_view = normal_tex.create_view(&Default::default());
        let srmf_view = srmf_tex.create_view(&Default::default());
        Ok(Self {
            _albedo_tex: albedo_tex,
            albedo_view,
            _normal_tex: normal_tex,
            normal_view,
            _srmf_tex: srmf_tex,
            srmf_view,
        })
    }

    /// Crée un jeu de textures peau synthétiques réalistes (carnation moyenne, micro-relief
    /// tangentiel, SRMF avec `R ≈ 0.5` -> `F0 = 0.04` et rugosité `G ≈ 0.52`).
    pub fn create_synthetic_skin(
        ctx: &RenderContext,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let count = (width * height) as usize;
        let mut albedo = Vec::with_capacity(count * 4);
        let mut normal = Vec::with_capacity(count * 4);
        let mut srmf = Vec::with_capacity(count * 4);
        for y in 0..height {
            for x in 0..width {
                let u = x as f32 / width as f32;
                let v = y as f32 / height as f32;
                let subtle = ((u * 40.0).sin() * (v * 40.0).cos()) * 0.015;
                let r = ((0.76 + subtle).clamp(0.0, 1.0) * 255.0).round() as u8;
                let g = ((0.58 + subtle * 0.8).clamp(0.0, 1.0) * 255.0).round() as u8;
                let b = ((0.48 + subtle * 0.6).clamp(0.0, 1.0) * 255.0).round() as u8;
                albedo.extend_from_slice(&[r, g, b, 255]);

                let nx = (0.5 + 0.05 * (u * 80.0).sin()) * 255.0;
                let ny = (0.5 + 0.05 * (v * 80.0).cos()) * 255.0;
                normal.extend_from_slice(&[nx.round() as u8, ny.round() as u8, 254, 255]);

                // R=128 (~0.502 -> F0=0.040), G=133 (~0.52 rugosité), B=230 (cavity), A=180 (fuzz)
                srmf.extend_from_slice(&[128, 133, 230, 180]);
            }
        }
        Self::from_rgba8(ctx, width, height, &albedo, &normal, &srmf)
    }
}

/// Opérateur de tonemapping du shader Peau PBR.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToneMappingMode {
    Neutral,
    AgX,
}

/// Paramètres de caméra, d'éclairage studio 3 points et de rendu peau PBR.
#[derive(Clone, Copy, Debug)]
pub struct SkinRenderParams {
    pub view_proj: [[f32; 4]; 4],
    pub model: [[f32; 4]; 4],
    pub camera_pos: [f32; 3],
    pub exposure: f32,
    pub key_dir: [f32; 3],
    pub key_intensity: f32,
    pub key_color: [f32; 3],
    pub fill_dir: [f32; 3],
    pub fill_intensity: f32,
    pub fill_color: [f32; 3],
    pub rim_dir: [f32; 3],
    pub rim_intensity: f32,
    pub rim_color: [f32; 3],
    pub ambient_sky: [f32; 3],
    pub ambient_ground: [f32; 3],
    pub detail_strength: f32,
    pub sss_strength: f32,
    pub makeup_weight: f32,
    pub tonemap: ToneMappingMode,
    pub uv1_flip_v: bool,
    pub clear_color: [f64; 4],
}

impl SkinRenderParams {
    /// Configuration portrait studio par défaut (caméra frontale +Z, éclairage 3 points équilibré).
    #[must_use]
    pub fn studio_portrait(aspect: f32, tonemap: ToneMappingMode) -> Self {
        let camera_pos = [0.0, 0.0, 3.0];
        let proj = perspective_rh(38.0_f32.to_radians(), aspect.max(0.1), 0.1, 20.0);
        let view = look_at_rh(camera_pos, [0.0, 0.0, 0.0], [0.0, 1.0, 0.0]);
        Self {
            view_proj: mat4_mul(proj, view),
            model: mat4_identity(),
            camera_pos,
            exposure: 1.05,
            key_dir: [0.45, 0.55, 0.70],
            key_intensity: 2.35,
            key_color: [1.0, 0.97, 0.94],
            fill_dir: [-0.65, 0.15, 0.74],
            fill_intensity: 0.95,
            fill_color: [0.92, 0.96, 1.0],
            rim_dir: [-0.25, 0.65, -0.72],
            rim_intensity: 1.15,
            rim_color: [1.0, 0.95, 0.90],
            ambient_sky: [0.32, 0.31, 0.30],
            ambient_ground: [0.16, 0.14, 0.13],
            detail_strength: 1.0,
            sss_strength: 1.0,
            makeup_weight: 1.0,
            tonemap,
            uv1_flip_v: false,
            clear_color: [0.08, 0.08, 0.09, 1.0],
        }
    }

    fn encode_uniform_bytes(&self) -> Vec<u8> {
        // 2 * mat4 (128 o) + 11 * vec4 (176 o) = 304 octets
        let mut out = Vec::with_capacity(304);
        for col in self.view_proj {
            for v in col {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        for col in self.model {
            for v in col {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        let vecs: [[f32; 4]; 11] = [
            [
                self.camera_pos[0],
                self.camera_pos[1],
                self.camera_pos[2],
                self.exposure,
            ],
            [
                self.key_dir[0],
                self.key_dir[1],
                self.key_dir[2],
                self.key_intensity,
            ],
            [self.key_color[0], self.key_color[1], self.key_color[2], 0.0],
            [
                self.fill_dir[0],
                self.fill_dir[1],
                self.fill_dir[2],
                self.fill_intensity,
            ],
            [
                self.fill_color[0],
                self.fill_color[1],
                self.fill_color[2],
                0.0,
            ],
            [
                self.rim_dir[0],
                self.rim_dir[1],
                self.rim_dir[2],
                self.rim_intensity,
            ],
            [self.rim_color[0], self.rim_color[1], self.rim_color[2], 0.0],
            [
                self.ambient_sky[0],
                self.ambient_sky[1],
                self.ambient_sky[2],
                0.0,
            ],
            [
                self.ambient_ground[0],
                self.ambient_ground[1],
                self.ambient_ground[2],
                0.0,
            ],
            [
                self.detail_strength,
                self.sss_strength,
                self.makeup_weight,
                match self.tonemap {
                    ToneMappingMode::Neutral => 0.0,
                    ToneMappingMode::AgX => 1.0,
                },
            ],
            [if self.uv1_flip_v { 1.0 } else { 0.0 }, 0.0, 0.0, 0.0],
        ];
        for v in vecs {
            for c in v {
                out.extend_from_slice(&c.to_le_bytes());
            }
        }
        out
    }
}

/// Pipeline de rendu Peau PBR WGSL.
pub struct SkinPipeline {
    bind_group_layout: BindGroupLayout,
    pipeline: RenderPipeline,
    sampler: Sampler,
    uniform_buffer: Buffer,
}

impl SkinPipeline {
    /// Compile le pipeline Peau PBR en réutilisant `ctx.pipeline_cache()` si disponible.
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-skin-pbr-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/skin_pbr.wgsl").into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-skin-pbr-bgl"),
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
                sampled_texture_2d(4),
                sampled_texture_2d(5),
                sampled_texture_2d(6),
                sampled_texture_2d(7),
            ],
        });

        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-skin-pbr-layout"),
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
            VertexAttribute {
                format: VertexFormat::Float32x2,
                offset: 48,
                shader_location: 4,
            },
        ];

        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("makeup-skin-pbr-pipeline"),
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: SkinVertex::STRIDE,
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
            label: Some("makeup-skin-linear-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });

        let uniform_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-skin-pbr-uniform"),
            size: 304,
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

    /// Encode la passe de rendu Peau PBR dans le viewport actif de `target` (sans réallocation).
    #[allow(clippy::too_many_arguments)]
    pub fn encode_render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &SkinMesh,
        skin: &SkinTextures,
        atlas: &GpuPaintAtlas,
        params: &SkinRenderParams,
        encoder: &mut CommandEncoder,
    ) {
        ctx.queue
            .write_buffer(&self.uniform_buffer, 0, &params.encode_uniform_bytes());

        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-skin-pbr-bg"),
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
                    resource: BindingResource::TextureView(&skin.albedo_view),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: BindingResource::TextureView(&skin.normal_view),
                },
                BindGroupEntry {
                    binding: 4,
                    resource: BindingResource::TextureView(&skin.srmf_view),
                },
                BindGroupEntry {
                    binding: 5,
                    resource: BindingResource::TextureView(atlas.color_view()),
                },
                BindGroupEntry {
                    binding: 6,
                    resource: BindingResource::TextureView(atlas.transmit_view()),
                },
                BindGroupEntry {
                    binding: 7,
                    resource: BindingResource::TextureView(atlas.surface_view()),
                },
            ],
        });

        let (vp_w, vp_h) = target.active_dimensions();
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("makeup-skin-pbr-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: target.color_view(),
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Clear(Color {
                        r: params.clear_color[0],
                        g: params.clear_color[1],
                        b: params.clear_color[2],
                        a: params.clear_color[3],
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

    /// Soumet immédiatement un rendu Peau PBR hors-écran vers `target`.
    pub fn render(
        &self,
        ctx: &RenderContext,
        target: &DynamicRenderTarget,
        mesh: &SkinMesh,
        skin: &SkinTextures,
        atlas: &GpuPaintAtlas,
        params: &SkinRenderParams,
    ) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_render(ctx, target, mesh, skin, atlas, params, &mut encoder);
        ctx.queue.submit([encoder.finish()]);
    }
}

fn sampled_texture_2d(binding: u32) -> BindGroupLayoutEntry {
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

fn upload_rgba8_texture(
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

/// Projection perspective main droite vers plage de profondeur WebGPU `[0, 1]`.
fn perspective_rh(fov_y_rad: f32, aspect: f32, z_near: f32, z_far: f32) -> [[f32; 4]; 4] {
    let f = 1.0 / (fov_y_rad * 0.5).tan();
    let nf = 1.0 / (z_near - z_far);
    [
        [f / aspect, 0.0, 0.0, 0.0],
        [0.0, f, 0.0, 0.0],
        [0.0, 0.0, z_far * nf, -1.0],
        [0.0, 0.0, z_far * z_near * nf, 0.0],
    ]
}

fn look_at_rh(eye: [f32; 3], target: [f32; 3], up: [f32; 3]) -> [[f32; 4]; 4] {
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

fn dot3(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = dot3(v, v).sqrt().max(1e-12);
    [v[0] / len, v[1] / len, v[2] / len]
}
