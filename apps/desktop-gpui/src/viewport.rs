//! Pont de rendu `wgpu` Metal multi-pipelines (`crates/makeup-render` + `crates/makeup-core`)
//! vers `gpui_kit::RenderImage` BGRA pour le viewport plein écran GPUI (Lot 39b).
//!
//! Assemble les 5 pipelines matériaux Lot 38b (`SkinPipeline`, `EyePipeline`, `EyelashPipeline`,
//! `HairPipeline` MSAA 4× alpha-to-coverage, `JewelryPipeline`) partageant la même
//! `StudioCameraUniform`, composés sur GPU avec test de profondeur cohérent dans la cible
//! pré-allouée `DynamicRenderTarget` (`allocation_count == 1`).

use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Instant;

use gpui_kit::RenderImage;
use makeup_core::{
    domain::{Parameters, Product},
    flow::{Coefficients, Patch},
    paint_engine::{PigmentModel, region_code},
};
use makeup_render::{
    BrushStampParams, COLOR_TARGET_FORMAT, ComposeLayerDesc, ComposeOptions, DEPTH_TARGET_FORMAT,
    DynamicRenderTarget, EyeMesh, EyePipeline, EyeTextures, EyeUniform, EyelashMesh,
    EyelashPipeline, EyelashTextures, EyelashUniform, GlassPipeline, GlassUniform, GpuPaintAtlas,
    HairMesh, HairPipeline, HairTextures, HairUniform, JewelryMesh, JewelryPipeline,
    JewelryUniform, MsaaRenderTarget, PaintPipeline, RenderContext, SkinMesh, SkinPipeline,
    SkinRenderParams, SkinTextures, StrandHairMesh, StrandHairPipeline, StrandHairUniform,
    StudioCameraUniform,
};
use serde_json::json;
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
    avatar_loader::{
        AvatarRaycastHit, AvatarSource, LoadedAvatarScene, SkinRaycastMesh,
        load_default_avatar_scene,
    },
    layout::render_extent,
    state::{
        BrushTool, HairRenderMode, LightingPreset, PaintStampRecord, RenderSettings, StudioState,
    },
    theme::LiquidGlassPalette,
};

/// Taille de la grille GPU de peinture (256² pour une réponse interactive immédiate).
const PAINT_ATLAS_SIDE: u32 = 256;
/// Taille maximale pré-allouée des cibles hors-écran (zéro réallocation sur redimensionnement).
pub const MAX_VIEWPORT_SIDE: u32 = 1024;

/// Shader WGSL de passe profondeur opaque (`R32Float` stockant `clip_pos.z`).
const DEPTH_OPAQUE_WGSL: &str = r#"
struct DepthUniform {
    view_proj: mat4x4<f32>,
    model: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u: DepthUniform;

struct VsIn {
    @location(0) position: vec3<f32>,
};

@vertex
fn vs_main(v: VsIn) -> @builtin(position) vec4<f32> {
    return u.view_proj * (u.model * vec4<f32>(v.position, 1.0));
}

@fragment
fn fs_main(@builtin(position) pos: vec4<f32>) -> @location(0) f32 {
    return pos.z;
}
"#;

/// Shader WGSL de passe profondeur découpée par masque alpha/couverture (cheveux & cils).
const DEPTH_CUTOUT_WGSL: &str = r#"
struct DepthCutoutUniform {
    view_proj: mat4x4<f32>,
    model: mat4x4<f32>,
    // x = channel (0.0 -> R couverture cheveux, 1.0 -> A couverture cils), y = cutoff
    params: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u: DepthCutoutUniform;
@group(0) @binding(1) var mask_sampler: sampler;
@group(0) @binding(2) var mask_tex: texture_2d<f32>;

struct VsIn {
    @location(0) position: vec3<f32>,
    @location(1) uv: vec2<f32>,
};

struct VsOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(v: VsIn) -> VsOut {
    var out: VsOut;
    out.clip_pos = u.view_proj * (u.model * vec4<f32>(v.position, 1.0));
    out.uv = v.uv;
    return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) f32 {
    let t = textureSample(mask_tex, mask_sampler, in.uv);
    let cov = select(t.r, t.a, u.params.x > 0.5);
    if cov < u.params.y {
        discard;
    }
    return in.clip_pos.z;
}
"#;

/// Shader WGSL de composition finale des 5 passes matériaux avec test de profondeur cohérent.
const SCENE_COMPOSITE_WGSL: &str = r#"
struct CompositeUniform {
    clear_color: vec4<f32>,
    // (show_hair, show_eyelashes, show_jewelry, 0.0)
    flags: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u: CompositeUniform;
@group(0) @binding(1) var skin_color: texture_2d<f32>;
@group(0) @binding(2) var skin_depth: texture_2d<f32>;
@group(0) @binding(3) var eye_color: texture_2d<f32>;
@group(0) @binding(4) var eye_depth: texture_2d<f32>;
@group(0) @binding(5) var lash_color: texture_2d<f32>;
@group(0) @binding(6) var lash_depth: texture_2d<f32>;
@group(0) @binding(7) var hair_color: texture_2d<f32>;
@group(0) @binding(8) var hair_depth: texture_2d<f32>;
@group(0) @binding(9) var jewelry_color: texture_2d<f32>;
@group(0) @binding(10) var jewelry_depth: texture_2d<f32>;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4<f32> {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    let p = positions[vid];
    return vec4<f32>(p, 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) frag_pos: vec4<f32>) -> @location(0) vec4<f32> {
    let coord = vec2<i32>(i32(frag_pos.x), i32(frag_pos.y));
    var out_rgb = u.clear_color.rgb;
    var best_d = 1.0;

    // 1. Surfaces opaques : peau PBR, yeux/cornée, bijoux/strass.
    let sc = textureLoad(skin_color, coord, 0);
    let sd = textureLoad(skin_depth, coord, 0).r;
    if sc.a > 0.5 && sd < best_d {
        best_d = sd;
        out_rgb = sc.rgb;
    }

    let ec = textureLoad(eye_color, coord, 0);
    let ed = textureLoad(eye_depth, coord, 0).r;
    if ec.a > 0.5 && ed < best_d {
        best_d = ed;
        out_rgb = ec.rgb;
    }

    if u.flags.z > 0.5 {
        let jc = textureLoad(jewelry_color, coord, 0);
        let jd = textureLoad(jewelry_depth, coord, 0).r;
        if jc.a > 0.5 && jd < best_d {
            best_d = jd;
            out_rgb = jc.rgb;
        }
    }

    // 2. Passes fines alpha-test / MSAA 4x alpha-to-coverage : cils et cheveux Kajiya-Kay.
    let show_hair = u.flags.x > 0.5;
    let show_lash = u.flags.y > 0.5;
    let hc = textureLoad(hair_color, coord, 0);
    let hd = textureLoad(hair_depth, coord, 0).r;
    let lc = textureLoad(lash_color, coord, 0);
    let ld = textureLoad(lash_depth, coord, 0).r;

    let hair_vis = show_hair && hc.a > 0.008 && hd <= best_d + 0.0008;
    let lash_vis = show_lash && lc.a > 0.05 && ld <= best_d + 0.0008;

    if hair_vis && lash_vis {
        // Trie les deux couches fines de la plus lointaine vers la plus proche.
        if hd >= ld {
            let a_h = clamp(hc.a, 0.0, 1.0);
            out_rgb = clamp(hc.rgb + out_rgb * (1.0 - a_h), vec3<f32>(0.0), vec3<f32>(1.0));
            out_rgb = mix(out_rgb, lc.rgb, clamp(lc.a, 0.0, 1.0));
        } else {
            out_rgb = mix(out_rgb, lc.rgb, clamp(lc.a, 0.0, 1.0));
            let a_h = clamp(hc.a, 0.0, 1.0);
            out_rgb = clamp(hc.rgb + out_rgb * (1.0 - a_h), vec3<f32>(0.0), vec3<f32>(1.0));
        }
    } else if lash_vis {
        out_rgb = mix(out_rgb, lc.rgb, clamp(lc.a, 0.0, 1.0));
    } else if hair_vis {
        let a_h = clamp(hc.a, 0.0, 1.0);
        out_rgb = clamp(hc.rgb + out_rgb * (1.0 - a_h), vec3<f32>(0.0), vec3<f32>(1.0));
    }

    return vec4<f32>(out_rgb, 1.0);
}
"#;

/// Résultat d'une passe de rendu Metal hors-écran multi-pipelines.
#[derive(Clone, Debug)]
pub struct RenderedFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
    pub render_ms: f64,
    pub adapter_name: String,
    pub backend_label: String,
    pub supports_pipeline_cache: bool,
    pub allocation_count: u32,
    pub paint_material_total: f64,
    pub active_pipelines: u32,
    pub avatar_label: String,
    pub skin_vertices: usize,
    pub skin_triangles: usize,
    pub total_triangles: usize,
    /// Durée GPU de la passe `studio-glass-v1` (0 si le verre est désactivé).
    pub glass_ms: f64,
    /// Nombre de formes de verre composées.
    pub glass_shapes: u32,
}

/// Convertit un tampon RGBA8 (`makeup-render`) en `gpui_kit::RenderImage` BGRA.
pub fn rgba_to_render_image(
    width: u32,
    height: u32,
    rgba: &[u8],
) -> Result<Arc<RenderImage>, String> {
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or("Débordement dimensions d'image")?;
    if rgba.len() != expected {
        return Err(format!(
            "Tampon RGBA invalide : {} octets reçus pour {width}×{height}",
            rgba.len()
        ));
    }
    let mut bgra = rgba.to_vec();
    // Le contrat GPUI `RenderImage` attend l'ordre BGRA.
    for pixel in bgra.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
    }
    let bitmap = image::RgbaImage::from_raw(width, height, bgra)
        .ok_or("Construction image::RgbaImage impossible")?;
    Ok(Arc::new(RenderImage::new(vec![image::Frame::new(bitmap)])))
}

struct DepthMeshBuffers {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
}

struct DepthCutoutMeshBuffers {
    vertex_buffer: Buffer,
    index_buffer: Buffer,
    index_count: u32,
    _mask_tex: Texture,
    mask_view: TextureView,
}

struct DepthAndCompositor {
    opaque_pipeline: RenderPipeline,
    opaque_bgl: BindGroupLayout,
    opaque_uniform: Buffer,
    cutout_pipeline: RenderPipeline,
    cutout_bgl: BindGroupLayout,
    cutout_hair_uniform: Buffer,
    cutout_lash_uniform: Buffer,
    cutout_sampler: Sampler,
    composite_pipeline: RenderPipeline,
    composite_bgl: BindGroupLayout,
    composite_uniform: Buffer,
    _scratch_depth_tex: Texture,
    scratch_depth_view: TextureView,
    _skin_depth_tex: Texture,
    skin_depth_view: TextureView,
    _eye_depth_tex: Texture,
    eye_depth_view: TextureView,
    _lash_depth_tex: Texture,
    lash_depth_view: TextureView,
    _hair_depth_tex: Texture,
    hair_depth_view: TextureView,
    _jewelry_depth_tex: Texture,
    jewelry_depth_view: TextureView,
    skin_depth_mesh: DepthMeshBuffers,
    eye_depth_mesh: DepthMeshBuffers,
    jewelry_depth_mesh: DepthMeshBuffers,
    hair_depth_mesh: DepthCutoutMeshBuffers,
    lash_depth_mesh: DepthCutoutMeshBuffers,
}

impl DepthAndCompositor {
    fn new(ctx: &RenderContext, scene: &LoadedAvatarScene) -> Self {
        let device = &ctx.device;
        let opaque_shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("desktop-depth-opaque-wgsl"),
            source: ShaderSource::Wgsl(DEPTH_OPAQUE_WGSL.into()),
        });
        let opaque_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("desktop-depth-opaque-bgl"),
            entries: &[uniform_bgl_entry(0, ShaderStages::VERTEX)],
        });
        let opaque_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("desktop-depth-opaque-layout"),
            bind_group_layouts: &[Some(&opaque_bgl)],
            immediate_size: 0,
        });
        let opaque_attrs = [VertexAttribute {
            format: VertexFormat::Float32x3,
            offset: 0,
            shader_location: 0,
        }];
        let opaque_pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("desktop-depth-opaque-pipeline"),
            layout: Some(&opaque_layout),
            vertex: VertexState {
                module: &opaque_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: 12,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &opaque_attrs,
                })],
            },
            fragment: Some(FragmentState {
                module: &opaque_shader,
                entry_point: Some("fs_main"),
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

        let cutout_shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("desktop-depth-cutout-wgsl"),
            source: ShaderSource::Wgsl(DEPTH_CUTOUT_WGSL.into()),
        });
        let cutout_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("desktop-depth-cutout-bgl"),
            entries: &[
                uniform_bgl_entry(0, ShaderStages::VERTEX_FRAGMENT),
                BindGroupLayoutEntry {
                    binding: 1,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Sampler(SamplerBindingType::Filtering),
                    count: None,
                },
                BindGroupLayoutEntry {
                    binding: 2,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Texture {
                        sample_type: TextureSampleType::Float { filterable: true },
                        view_dimension: TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
            ],
        });
        let cutout_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("desktop-depth-cutout-layout"),
            bind_group_layouts: &[Some(&cutout_bgl)],
            immediate_size: 0,
        });
        let cutout_attrs = [
            VertexAttribute {
                format: VertexFormat::Float32x3,
                offset: 0,
                shader_location: 0,
            },
            VertexAttribute {
                format: VertexFormat::Float32x2,
                offset: 12,
                shader_location: 1,
            },
        ];
        let cutout_pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("desktop-depth-cutout-pipeline"),
            layout: Some(&cutout_layout),
            vertex: VertexState {
                module: &cutout_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: 20,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &cutout_attrs,
                })],
            },
            fragment: Some(FragmentState {
                module: &cutout_shader,
                entry_point: Some("fs_main"),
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

        let composite_shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("desktop-scene-composite-wgsl"),
            source: ShaderSource::Wgsl(SCENE_COMPOSITE_WGSL.into()),
        });
        let composite_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("desktop-scene-composite-bgl"),
            entries: &[
                uniform_bgl_entry(0, ShaderStages::FRAGMENT),
                unfiltered_tex_entry(1),
                unfiltered_tex_entry(2),
                unfiltered_tex_entry(3),
                unfiltered_tex_entry(4),
                unfiltered_tex_entry(5),
                unfiltered_tex_entry(6),
                unfiltered_tex_entry(7),
                unfiltered_tex_entry(8),
                unfiltered_tex_entry(9),
                unfiltered_tex_entry(10),
            ],
        });
        let composite_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("desktop-scene-composite-layout"),
            bind_group_layouts: &[Some(&composite_bgl)],
            immediate_size: 0,
        });
        let composite_pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("desktop-scene-composite-pipeline"),
            layout: Some(&composite_layout),
            vertex: VertexState {
                module: &composite_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(FragmentState {
                module: &composite_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(ColorTargetState {
                    format: COLOR_TARGET_FORMAT,
                    blend: None,
                    write_mask: ColorWrites::ALL,
                })],
            }),
            primitive: PrimitiveState::default(),
            depth_stencil: None,
            multisample: MultisampleState::default(),
            multiview_mask: None,
            cache: ctx.pipeline_cache(),
        });

        let opaque_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("desktop-depth-opaque-u"),
            size: 128,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let cutout_hair_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("desktop-depth-cutout-hair-u"),
            size: 144,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let cutout_lash_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("desktop-depth-cutout-lash-u"),
            size: 144,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let composite_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("desktop-scene-composite-u"),
            size: 32,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let cutout_sampler = device.create_sampler(&SamplerDescriptor {
            label: Some("desktop-depth-cutout-sampler"),
            address_mode_u: AddressMode::ClampToEdge,
            address_mode_v: AddressMode::ClampToEdge,
            address_mode_w: AddressMode::ClampToEdge,
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            mipmap_filter: MipmapFilterMode::Nearest,
            ..Default::default()
        });

        let (scratch_depth_tex, scratch_depth_view) = create_depth_target(device, "scratch-depth");
        let (skin_depth_tex, skin_depth_view) = create_r32_target(device, "skin-depth");
        let (eye_depth_tex, eye_depth_view) = create_r32_target(device, "eye-depth");
        let (lash_depth_tex, lash_depth_view) = create_r32_target(device, "lash-depth");
        let (hair_depth_tex, hair_depth_view) = create_r32_target(device, "hair-depth");
        let (jewelry_depth_tex, jewelry_depth_view) = create_r32_target(device, "jewelry-depth");

        let skin_depth_mesh = upload_pos_mesh(
            ctx,
            "skin-depth",
            scene.skin_vertices.iter().map(|v| v.position),
            &scene.skin_indices,
        );
        let eye_depth_mesh = upload_pos_mesh(
            ctx,
            "eye-depth",
            scene.eye_vertices.iter().map(|v| v.position),
            &scene.eye_indices,
        );
        let jewelry_depth_mesh = upload_pos_mesh(
            ctx,
            "jewelry-depth",
            scene.jewelry_vertices.iter().map(|v| v.position),
            &scene.jewelry_indices,
        );

        let hair_mask_rgba = match &scene.hair_textures {
            Some(ht) => (ht.width, ht.height, ht.attribute_linear.clone()),
            None => synthetic_hair_mask_rgba(128, 128),
        };
        let hair_depth_mesh = upload_pos_uv_mesh(
            ctx,
            "hair-depth",
            scene.hair_vertices.iter().map(|v| (v.position, v.uv)),
            &scene.hair_indices,
            hair_mask_rgba,
        );

        let lash_mask_rgba = match &scene.eyelash_texture {
            Some(lt) => (lt.width, lt.height, lt.data.clone()),
            None => synthetic_lash_mask_rgba(64, 64),
        };
        let lash_depth_mesh = upload_pos_uv_mesh(
            ctx,
            "lash-depth",
            scene.eyelash_vertices.iter().map(|v| (v.position, v.uv)),
            &scene.eyelash_indices,
            lash_mask_rgba,
        );

        Self {
            opaque_pipeline,
            opaque_bgl,
            opaque_uniform,
            cutout_pipeline,
            cutout_bgl,
            cutout_hair_uniform,
            cutout_lash_uniform,
            cutout_sampler,
            composite_pipeline,
            composite_bgl,
            composite_uniform,
            _scratch_depth_tex: scratch_depth_tex,
            scratch_depth_view,
            _skin_depth_tex: skin_depth_tex,
            skin_depth_view,
            _eye_depth_tex: eye_depth_tex,
            eye_depth_view,
            _lash_depth_tex: lash_depth_tex,
            lash_depth_view,
            _hair_depth_tex: hair_depth_tex,
            hair_depth_view,
            _jewelry_depth_tex: jewelry_depth_tex,
            jewelry_depth_view,
            skin_depth_mesh,
            eye_depth_mesh,
            jewelry_depth_mesh,
            hair_depth_mesh,
            lash_depth_mesh,
        }
    }

    fn encode_opaque_depth(
        &self,
        ctx: &RenderContext,
        encoder: &mut CommandEncoder,
        out_view: &TextureView,
        mesh: &DepthMeshBuffers,
        vp_w: u32,
        vp_h: u32,
    ) {
        let bg = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("desktop-depth-opaque-bg"),
            layout: &self.opaque_bgl,
            entries: &[BindGroupEntry {
                binding: 0,
                resource: self.opaque_uniform.as_entire_binding(),
            }],
        });
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("desktop-depth-opaque-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: out_view,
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
                view: &self.scratch_depth_view,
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
        pass.set_pipeline(&self.opaque_pipeline);
        pass.set_bind_group(0, &bg, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }

    #[allow(clippy::too_many_arguments)]
    fn encode_cutout_depth(
        &self,
        ctx: &RenderContext,
        encoder: &mut CommandEncoder,
        out_view: &TextureView,
        mesh: &DepthCutoutMeshBuffers,
        uniform_buf: &Buffer,
        vp_w: u32,
        vp_h: u32,
    ) {
        let bg = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("desktop-depth-cutout-bg"),
            layout: &self.cutout_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: uniform_buf.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::Sampler(&self.cutout_sampler),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: BindingResource::TextureView(&mesh.mask_view),
                },
            ],
        });
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            label: Some("desktop-depth-cutout-pass"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: out_view,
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
                view: &self.scratch_depth_view,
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
        pass.set_pipeline(&self.cutout_pipeline);
        pass.set_bind_group(0, &bg, &[]);
        pass.set_vertex_buffer(0, mesh.vertex_buffer.slice(..));
        pass.set_index_buffer(mesh.index_buffer.slice(..), IndexFormat::Uint32);
        pass.draw_indexed(0..mesh.index_count, 0, 0..1);
    }
}

/// Moteur de rendu Metal multi-pipelines embarqué dans le studio Desktop GPUI.
pub struct MakeupViewportRenderer {
    ctx: RenderContext,
    paint: PaintPipeline,
    skin_pipeline: SkinPipeline,
    eye_pipeline: EyePipeline,
    eyelash_pipeline: EyelashPipeline,
    hair_pipeline: HairPipeline,
    strand_hair_pipeline: StrandHairPipeline,
    jewelry_pipeline: JewelryPipeline,
    /// Cible finale composite (toujours `allocation_count == 1`).
    target: DynamicRenderTarget,
    skin_target: DynamicRenderTarget,
    eye_target: DynamicRenderTarget,
    eyelash_target: DynamicRenderTarget,
    hair_target: MsaaRenderTarget,
    jewelry_target: DynamicRenderTarget,
    /// Passe de verre liquide `studio-glass-v1` et sa cible (allouée une fois, comme `target`).
    glass: GlassPipeline,
    glass_target: DynamicRenderTarget,
    glass_uniform: GlassUniform,
    compositor: DepthAndCompositor,
    skin_mesh: SkinMesh,
    skin_textures: SkinTextures,
    eye_mesh: EyeMesh,
    eye_textures: EyeTextures,
    eyelash_mesh: EyelashMesh,
    eyelash_textures: EyelashTextures,
    eyelashes_from_glb: bool,
    hair_mesh: HairMesh,
    hair_textures: HairTextures,
    strand_hair_mesh: StrandHairMesh,
    strand_count: usize,
    strand_triangle_count: usize,
    strand_source_label: String,
    hair_card_triangle_count: usize,
    jewelry_mesh: JewelryMesh,
    raycast_mesh: SkinRaycastMesh,
    avatar_source: AvatarSource,
    skin_vertex_count: usize,
    skin_triangle_count: usize,
    total_triangle_count: usize,
    atlas: GpuPaintAtlas,
    products: Vec<(Product, u8)>,
    mask: Vec<u8>,
    stamp_seed: u32,
    stroke_history: Vec<PaintStampRecord>,
    redo_history: Vec<PaintStampRecord>,
    /// Nombre de rendus 3D complets (preuve : ouvrir un îlot ne rend pas la scène).
    render_count: u64,
}

impl MakeupViewportRenderer {
    /// Initialise Metal (`wgpu 30.0.1`), charge l'avatar MetaHuman local (ou repli procédural),
    /// compile les 5 pipelines matériaux Lot 38b + peinture WGSL et dépose un look d'ouverture.
    pub fn new() -> Result<Self, String> {
        let scene = load_default_avatar_scene()?;
        Self::from_loaded_scene(scene)
    }

    /// Construit le moteur à partir d'une scène avatar déjà chargée (utile pour les tests).
    pub fn from_loaded_scene(scene: LoadedAvatarScene) -> Result<Self, String> {
        let ctx = RenderContext::new_headless_blocking()?;
        let paint = PaintPipeline::new(&ctx);
        let skin_pipeline = SkinPipeline::new(&ctx);
        let eye_pipeline = EyePipeline::new(&ctx);
        let eyelash_pipeline = EyelashPipeline::new(&ctx);
        let hair_pipeline = HairPipeline::new(&ctx);
        let strand_hair_pipeline = StrandHairPipeline::new(&ctx);
        let jewelry_pipeline = JewelryPipeline::new(&ctx);

        let target = DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let skin_target =
            DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let eye_target =
            DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let eyelash_target =
            DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let hair_target = MsaaRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let jewelry_target =
            DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;

        let glass = GlassPipeline::new(&ctx);
        let glass_target =
            DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let compositor = DepthAndCompositor::new(&ctx, &scene);

        let skin_mesh = SkinMesh::new(&ctx, &scene.skin_vertices, &scene.skin_indices)?;
        let skin_textures = match &scene.skin_textures {
            Some(tex) => SkinTextures::from_rgba8(
                &ctx,
                tex.width,
                tex.height,
                &tex.albedo_srgb,
                &tex.normal_linear,
                &tex.srmf_linear,
            )?,
            None => SkinTextures::create_synthetic_skin(&ctx, 256, 256)?,
        };

        let eye_mesh = EyeMesh::new(&ctx, &scene.eye_vertices, &scene.eye_indices)?;
        let eye_textures = match &scene.eye_texture {
            Some(tex) => EyeTextures::from_rgba8_srgb(&ctx, tex.width, tex.height, &tex.data)?,
            None => EyeTextures::create_synthetic_eye(&ctx, 256)?,
        };

        let eyelash_mesh = EyelashMesh::new(&ctx, &scene.eyelash_vertices, &scene.eyelash_indices)?;
        let eyelash_textures = match &scene.eyelash_texture {
            Some(tex) => EyelashTextures::from_rgba8_srgb(&ctx, tex.width, tex.height, &tex.data)?,
            None => EyelashTextures::create_synthetic_lashes(&ctx, 128, 128)?,
        };

        let hair_mesh = HairMesh::new(&ctx, &scene.hair_vertices, &scene.hair_indices)?;
        let hair_card_triangle_count = scene.hair_indices.len() / 3;
        let hair_textures = match &scene.hair_textures {
            Some(tex) => HairTextures::from_rgba8(
                &ctx,
                tex.width,
                tex.height,
                &tex.attribute_linear,
                &tex.tangent_linear,
            )?,
            None => HairTextures::create_synthetic_cards(&ctx, 256, 256)?,
        };
        let strand_hair_mesh = StrandHairMesh::from_groom(&ctx, &scene.strand_groom)?;
        let strand_count = strand_hair_mesh.strand_count() as usize;
        let strand_triangle_count = strand_hair_mesh.triangle_count() as usize;
        let strand_source_label = scene.strand_source_label.clone();

        let jewelry_mesh = JewelryMesh::new(&ctx, &scene.jewelry_vertices, &scene.jewelry_indices)?;

        let mask = build_face_region_mask(PAINT_ATLAS_SIDE as usize);
        let products = demo_products();
        let atlas = GpuPaintAtlas::new(
            &ctx,
            PAINT_ATLAS_SIDE,
            PAINT_ATLAS_SIDE,
            products.len() as u32,
            &mask,
        )?;

        let skin_vertex_count = scene.skin_vertex_count();
        let skin_triangle_count = scene.skin_triangle_count();
        let total_triangle_count = scene.total_triangle_count();

        let mut renderer = Self {
            ctx,
            paint,
            skin_pipeline,
            eye_pipeline,
            eyelash_pipeline,
            hair_pipeline,
            strand_hair_pipeline,
            jewelry_pipeline,
            target,
            skin_target,
            eye_target,
            eyelash_target,
            hair_target,
            jewelry_target,
            glass,
            glass_target,
            glass_uniform: GlassUniform::disabled(MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE),
            compositor,
            skin_mesh,
            skin_textures,
            eye_mesh,
            eye_textures,
            eyelash_mesh,
            eyelash_textures,
            eyelashes_from_glb: scene.eyelashes_from_glb,
            hair_mesh,
            hair_textures,
            strand_hair_mesh,
            strand_count,
            strand_triangle_count,
            strand_source_label,
            hair_card_triangle_count,
            jewelry_mesh,
            raycast_mesh: scene.raycast_mesh,
            avatar_source: scene.source,
            skin_vertex_count,
            skin_triangle_count,
            total_triangle_count,
            atlas,
            products,
            mask,
            stamp_seed: 101,
            stroke_history: Vec::new(),
            redo_history: Vec::new(),
            render_count: 0,
        };
        renderer.seed_initial_makeup()?;
        Ok(renderer)
    }

    #[must_use]
    pub fn adapter_name(&self) -> &str {
        &self.ctx.adapter_info.name
    }

    #[must_use]
    pub fn backend_label(&self) -> String {
        format!("{:?}", self.ctx.adapter_info.backend)
    }

    #[must_use]
    pub fn allocation_count(&self) -> u32 {
        self.target.allocation_count()
    }

    #[must_use]
    pub fn avatar_source(&self) -> &AvatarSource {
        &self.avatar_source
    }

    #[must_use]
    pub fn skin_vertex_count(&self) -> usize {
        self.skin_vertex_count
    }

    #[must_use]
    pub fn skin_triangle_count(&self) -> usize {
        self.skin_triangle_count
    }

    #[must_use]
    pub fn total_triangle_count(&self) -> usize {
        self.total_triangle_count
    }

    #[must_use]
    pub fn strand_count(&self) -> usize {
        self.strand_count
    }

    #[must_use]
    pub fn strand_triangle_count(&self) -> usize {
        self.strand_triangle_count
    }

    #[must_use]
    pub fn strand_source_label(&self) -> &str {
        &self.strand_source_label
    }

    /// Lance un rayon depuis la caméra orbitale à `(ndc_x, ndc_y)` contre le BVH de la tête.
    #[must_use]
    pub fn raycast_ndc(
        &self,
        ndc_x: f32,
        ndc_y: f32,
        settings: &RenderSettings,
    ) -> Option<AvatarRaycastHit> {
        let (w, h) = view_extent(settings);
        let (origin, dir) = settings
            .camera
            .ray_from_ndc(ndc_x, ndc_y, w as f32 / h.max(1) as f32);
        self.raycast_mesh.raycast(origin, dir)
    }

    /// Projette un rayon 3D depuis `(ndc_x, ndc_y)`, convertit l'impact en UV canonique `(u, 1 - v_glTF)`
    /// et applique l'outil pinceau actif (avec symétrie `1 - u`) sur le GPU.
    pub fn paint_at_ndc(
        &mut self,
        ndc_x: f32,
        ndc_y: f32,
        state: &StudioState,
    ) -> Result<Option<AvatarRaycastHit>, String> {
        let Some(hit) = self.raycast_ndc(ndc_x, ndc_y, &state.render) else {
            return Ok(None);
        };
        if !hit.on_face_atlas || !state.brush.tool.paints() {
            return Ok(Some(hit));
        }
        self.apply_brush_at_uv(hit.uv_canonical, state)?;
        Ok(Some(hit))
    }

    /// Réinitialise l'atlas GPU et restaure uniquement le look d'ouverture initial.
    pub fn reset_demo_look(&mut self) -> Result<(), String> {
        self.stroke_history.clear();
        self.redo_history.clear();
        self.rebuild_atlas_from_history()
    }

    /// Annule le dernier geste utilisateur et rejoue fidèlement l'historique restant sur GPU.
    pub fn undo_last_stroke(&mut self) -> Result<bool, String> {
        let Some(record) = self.stroke_history.pop() else {
            return Ok(false);
        };
        self.redo_history.push(record);
        self.rebuild_atlas_from_history()?;
        Ok(true)
    }

    /// Rétablit la dernière empreinte annulée (rejeu GPU exact de l'enregistrement).
    pub fn redo_last_stroke(&mut self) -> Result<bool, String> {
        let Some(record) = self.redo_history.pop() else {
            return Ok(false);
        };
        self.execute_stamp_record(record)?;
        self.stroke_history.push(record);
        Ok(true)
    }

    /// Nombre de rendus 3D complets depuis la création.
    #[must_use]
    pub fn render_count(&self) -> u64 {
        self.render_count
    }

    #[must_use]
    pub fn can_redo(&self) -> bool {
        !self.redo_history.is_empty()
    }

    fn rebuild_atlas_from_history(&mut self) -> Result<(), String> {
        self.atlas = GpuPaintAtlas::new(
            &self.ctx,
            PAINT_ATLAS_SIDE,
            PAINT_ATLAS_SIDE,
            self.products.len() as u32,
            &self.mask,
        )?;
        self.stamp_seed = 101;
        self.seed_initial_makeup()?;
        let replay = self.stroke_history.clone();
        for rec in replay {
            self.execute_stamp_record(rec)?;
        }
        Ok(())
    }

    /// Applique une empreinte pinceau / estompe / gomme à la coordonnée UV canonique donnée
    /// (avec symétrie optionnelle `1.0 - u`).
    pub fn apply_brush_at_uv(&mut self, uv: [f32; 2], state: &StudioState) -> Result<(), String> {
        self.stamp_seed = self.stamp_seed.wrapping_add(17);
        let record = PaintStampRecord {
            uv: [uv[0].clamp(0.05, 0.95), uv[1].clamp(0.05, 0.95)],
            tool: state.brush.tool,
            radius_uv: state.brush.radius_uv(),
            opacity: state.brush.opacity,
            reserve: state.brush.reserve,
            symmetry: state.brush.symmetry,
            seed: self.stamp_seed,
            product_id: state.active_product_id(),
        };
        self.execute_stamp_record(record)?;
        self.stroke_history.push(record);
        self.redo_history.clear();
        Ok(())
    }

    fn execute_stamp_record(&mut self, rec: PaintStampRecord) -> Result<(), String> {
        let clamped_u = rec.uv[0].clamp(0.05, 0.95);
        let clamped_v = rec.uv[1].clamp(0.05, 0.95);
        let code = region_at_uv(&self.mask, PAINT_ATLAS_SIDE as usize, clamped_u, clamped_v);
        if code == 0 || !rec.tool.paints() {
            return Ok(());
        }

        let pressure = (rec.opacity * rec.reserve).clamp(0.10, 1.0);
        let stamp_scale = match rec.tool {
            BrushTool::Deposit => 0.82,
            BrushTool::Blend => 0.28,
            BrushTool::Erase => 0.72,
            BrushTool::Orbit => return Ok(()),
        };

        let mut points = vec![([clamped_u, clamped_v], code)];
        if rec.symmetry {
            let mirror_u = (1.0 - clamped_u).clamp(0.05, 0.95);
            let mirror_code =
                region_at_uv(&self.mask, PAINT_ATLAS_SIDE as usize, mirror_u, clamped_v);
            if mirror_code != 0 && (mirror_u - clamped_u).abs() > 0.01 {
                points.push(([mirror_u, clamped_v], mirror_code));
            }
        }

        for (pt_idx, (pt, region)) in points.into_iter().enumerate() {
            let matching_layers: Vec<(usize, Product)> = self
                .products
                .iter()
                .enumerate()
                .filter(|(_, (p, r))| *r == region && rec.product_id.is_none_or(|id| p.id == id))
                .map(|(idx, (p, _))| (idx, p.clone()))
                .collect();

            for (layer_idx, product) in matching_layers {
                let seed = rec.seed.wrapping_add((pt_idx as u32 + 1) * 31);
                let params = BrushStampParams::from_product(
                    &product,
                    layer_idx as u32,
                    region,
                    pt,
                    rec.radius_uv,
                    pressure,
                    stamp_scale,
                    seed,
                    true,
                    true,
                );
                match rec.tool {
                    BrushTool::Deposit => {
                        self.paint.deposit(&self.ctx, &self.atlas, &params)?;
                    }
                    BrushTool::Erase => {
                        self.paint.erase(&self.ctx, &self.atlas, &params)?;
                    }
                    BrushTool::Orbit => {}
                    BrushTool::Blend => {
                        self.paint.deposit(&self.ctx, &self.atlas, &params)?;
                        let side = PAINT_ATLAS_SIDE as usize;
                        let cx = (pt[0] * side as f32) as usize;
                        let cy = ((1.0 - pt[1]) * side as f32) as usize;
                        let r_px = ((rec.radius_uv * side as f32).ceil() as usize).max(4);
                        let patch = Patch {
                            width: side,
                            height: side,
                            left: cx.saturating_sub(r_px),
                            top: cy.saturating_sub(r_px),
                            right: (cx + r_px).min(side - 1),
                            bottom: (cy + r_px).min(side - 1),
                            region,
                        };
                        let coeff = Coefficients {
                            k: 0.14,
                            decay: 0.99,
                            initial_vehicle: 0.25,
                        };
                        self.paint.advance_flow(
                            &self.ctx,
                            &self.atlas,
                            layer_idx as u32,
                            patch,
                            coeff,
                            2,
                        )?;
                    }
                }
            }
        }
        Ok(())
    }

    /// Compose le film Kubelka-Munk et rend la scène complète (5 pipelines matériaux + composition
    /// profondeur GPU) hors-écran à la résolution active, sans aucune réallocation.
    pub fn render_frame(&mut self, settings: &RenderSettings) -> Result<RenderedFrame, String> {
        // Plein écran à îlots : même rapport que la fenêtre, dans les cibles pré-allouées
        // (simple changement de viewport, aucune réallocation).
        let (vw, vh) = view_extent(settings);
        self.render_count += 1;
        self.target.set_viewport(vw, vh)?;
        self.skin_target.set_viewport(vw, vh)?;
        self.eye_target.set_viewport(vw, vh)?;
        self.eyelash_target.set_viewport(vw, vh)?;
        self.hair_target.set_viewport(vw, vh)?;
        self.jewelry_target.set_viewport(vw, vh)?;
        self.glass_target.set_viewport(vw, vh)?;

        let compose_layers = self.build_compose_layers(settings);
        let compose_options = ComposeOptions {
            base_rgb: [0.76, 0.58, 0.48],
            lip_rgb: [0.64, 0.33, 0.32],
            overlay: true,
            model: PigmentModel::PigmentKmV1,
            cosmetic_surface: true,
        };

        let camera_uniform = build_studio_camera_uniform(settings, vw as f32 / vh as f32);
        let skin_params = build_skin_render_params(settings, &camera_uniform);
        let eye_uniform = build_eye_uniform(
            settings,
            &camera_uniform,
            self.eye_textures.mean_iris_luminance(),
        );
        let lash_uniform =
            build_eyelash_uniform(settings, &camera_uniform, self.eyelashes_from_glb);
        let hair_uniform = build_hair_uniform(settings, &camera_uniform);
        let strand_hair_uniform = StrandHairUniform::from_hair_uniform(hair_uniform, vw, vh);
        let jewelry_uniform = build_jewelry_uniform(settings, &camera_uniform);

        let clear_transparent = [0.0_f64, 0.0, 0.0, 0.0];
        let palette = LiquidGlassPalette::for_mode(settings.surface_mode);
        let clear_bg = palette.viewport_clear_color();

        // Mise à jour des uniformes du compositeur profondeur.
        self.ctx.queue.write_buffer(
            &self.compositor.opaque_uniform,
            0,
            &encode_two_mat4(camera_uniform.view_proj, camera_uniform.model),
        );
        self.ctx.queue.write_buffer(
            &self.compositor.cutout_hair_uniform,
            0,
            &encode_cutout_uniform(camera_uniform.view_proj, camera_uniform.model, 0.0, 0.03),
        );
        self.ctx.queue.write_buffer(
            &self.compositor.cutout_lash_uniform,
            0,
            &encode_cutout_uniform(camera_uniform.view_proj, camera_uniform.model, 1.0, 0.10),
        );
        self.ctx.queue.write_buffer(
            &self.compositor.composite_uniform,
            0,
            &encode_composite_uniform(
                [
                    clear_bg[0] as f32,
                    clear_bg[1] as f32,
                    clear_bg[2] as f32,
                    1.0,
                ],
                [
                    if settings.show_hair { 1.0 } else { 0.0 },
                    if settings.show_eyelashes { 1.0 } else { 0.0 },
                    if settings.show_jewelry { 1.0 } else { 0.0 },
                    0.0,
                ],
            ),
        );

        let mut active_pipelines = 2u32; // Skin + Eyes toujours actifs
        if settings.show_eyelashes {
            active_pipelines += 1;
        }
        if settings.show_hair {
            active_pipelines += 1;
        }
        if settings.show_jewelry {
            active_pipelines += 1;
        }

        let start = Instant::now();
        self.paint
            .compose_km(&self.ctx, &self.atlas, &compose_layers, &compose_options)?;

        let mut encoder = self.ctx.device.create_command_encoder(&Default::default());

        // Passe 1 : Peau PBR + profondeur peau
        self.skin_pipeline.encode_render(
            &self.ctx,
            &self.skin_target,
            &self.skin_mesh,
            &self.skin_textures,
            &self.atlas,
            &skin_params,
            &mut encoder,
        );
        self.compositor.encode_opaque_depth(
            &self.ctx,
            &mut encoder,
            &self.compositor.skin_depth_view,
            &self.compositor.skin_depth_mesh,
            vw,
            vh,
        );

        // Passe 2 : Yeux & Cornée (hétérochromie + ménisque lacrymal) + profondeur yeux
        self.eye_pipeline.encode_render(
            &self.ctx,
            &self.eye_target,
            &self.eye_mesh,
            &self.eye_textures,
            &eye_uniform,
            clear_transparent,
            &mut encoder,
        );
        self.compositor.encode_opaque_depth(
            &self.ctx,
            &mut encoder,
            &self.compositor.eye_depth_view,
            &self.compositor.eye_depth_mesh,
            vw,
            vh,
        );

        // Passe 3 : Cils (optionnel) + profondeur cils
        if settings.show_eyelashes {
            self.eyelash_pipeline.encode_render(
                &self.ctx,
                &self.eyelash_target,
                &self.eyelash_mesh,
                &self.eyelash_textures,
                &lash_uniform,
                clear_transparent,
                &mut encoder,
            );
            self.compositor.encode_cutout_depth(
                &self.ctx,
                &mut encoder,
                &self.compositor.lash_depth_view,
                &self.compositor.lash_depth_mesh,
                &self.compositor.cutout_lash_uniform,
                vw,
                vh,
            );
        }

        // Passe 4 : Cheveux (Hair Cards Epic OU vraies mèches 3D SAFE-Hair) MSAA 4× A2C + profondeur
        if settings.show_hair {
            match settings.hair_mode {
                HairRenderMode::Cards => {
                    self.hair_pipeline.encode_render_msaa(
                        &self.ctx,
                        &self.hair_target,
                        &self.hair_mesh,
                        &self.hair_textures,
                        &hair_uniform,
                        clear_transparent,
                        &mut encoder,
                    );
                    self.compositor.encode_cutout_depth(
                        &self.ctx,
                        &mut encoder,
                        &self.compositor.hair_depth_view,
                        &self.compositor.hair_depth_mesh,
                        &self.compositor.cutout_hair_uniform,
                        vw,
                        vh,
                    );
                }
                HairRenderMode::Strands => {
                    self.strand_hair_pipeline.encode_render_msaa(
                        &self.ctx,
                        &self.hair_target,
                        &self.strand_hair_mesh,
                        &strand_hair_uniform,
                        clear_transparent,
                        &mut encoder,
                    );
                    self.strand_hair_pipeline.encode_render_depth_r32(
                        &self.ctx,
                        &self.compositor.hair_depth_view,
                        &self.compositor.scratch_depth_view,
                        &self.strand_hair_mesh,
                        &strand_hair_uniform,
                        vw,
                        vh,
                        &mut encoder,
                    );
                }
            }
        }

        // Passe 5 : Bijoux / Strass PBR (optionnel) + profondeur bijoux
        if settings.show_jewelry {
            self.jewelry_pipeline.encode_render(
                &self.ctx,
                &self.jewelry_target,
                &self.jewelry_mesh,
                &jewelry_uniform,
                clear_transparent,
                &mut encoder,
            );
            self.compositor.encode_opaque_depth(
                &self.ctx,
                &mut encoder,
                &self.compositor.jewelry_depth_view,
                &self.compositor.jewelry_depth_mesh,
                vw,
                vh,
            );
        }

        // Passe 6 : Composition finale GPU avec profondeur cohérente dans `self.target`
        let composite_bg = self.ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("desktop-scene-composite-bg"),
            layout: &self.compositor.composite_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: self.compositor.composite_uniform.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::TextureView(self.skin_target.color_view()),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: BindingResource::TextureView(&self.compositor.skin_depth_view),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: BindingResource::TextureView(self.eye_target.color_view()),
                },
                BindGroupEntry {
                    binding: 4,
                    resource: BindingResource::TextureView(&self.compositor.eye_depth_view),
                },
                BindGroupEntry {
                    binding: 5,
                    resource: BindingResource::TextureView(self.eyelash_target.color_view()),
                },
                BindGroupEntry {
                    binding: 6,
                    resource: BindingResource::TextureView(&self.compositor.lash_depth_view),
                },
                BindGroupEntry {
                    binding: 7,
                    resource: BindingResource::TextureView(self.hair_target.resolve_view()),
                },
                BindGroupEntry {
                    binding: 8,
                    resource: BindingResource::TextureView(&self.compositor.hair_depth_view),
                },
                BindGroupEntry {
                    binding: 9,
                    resource: BindingResource::TextureView(self.jewelry_target.color_view()),
                },
                BindGroupEntry {
                    binding: 10,
                    resource: BindingResource::TextureView(&self.compositor.jewelry_depth_view),
                },
            ],
        });
        {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                label: Some("desktop-scene-composite-pass"),
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: self.target.color_view(),
                    resolve_target: None,
                    depth_slice: None,
                    ops: Operations {
                        load: LoadOp::Clear(Color {
                            r: clear_bg[0],
                            g: clear_bg[1],
                            b: clear_bg[2],
                            a: 1.0,
                        }),
                        store: StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_viewport(0.0, 0.0, vw as f32, vh as f32, 0.0, 1.0);
            pass.set_scissor_rect(0, 0, vw, vh);
            pass.set_pipeline(&self.compositor.composite_pipeline);
            pass.set_bind_group(0, &composite_bg, &[]);
            pass.draw(0..3, 0..1);
        }

        self.ctx.queue.submit([encoder.finish()]);
        self.ctx.wait_idle_blocking()?;
        let render_ms = start.elapsed().as_secs_f64() * 1000.0;

        let (glass_ms, glass_shapes) = self.encode_glass_pass()?;
        let rgba = self.read_presented_rgba()?;
        let totals = self
            .paint
            .reduce_totals_blocking(&self.ctx, &self.atlas, 0)?;
        let paint_material_total = totals.scalar
            + totals.material.pigment
            + totals.material.binder
            + totals.material.vehicle;

        let rendered_triangles = match settings.hair_mode {
            HairRenderMode::Cards => self.total_triangle_count,
            HairRenderMode::Strands => self
                .total_triangle_count
                .saturating_sub(self.hair_card_triangle_count)
                .saturating_add(self.strand_triangle_count),
        };

        Ok(RenderedFrame {
            width: vw,
            height: vh,
            rgba,
            render_ms,
            adapter_name: self.ctx.adapter_info.name.clone(),
            backend_label: format!("{:?}", self.ctx.adapter_info.backend),
            supports_pipeline_cache: self.ctx.supports_pipeline_cache(),
            allocation_count: self.target.allocation_count(),
            paint_material_total,
            active_pipelines,
            avatar_label: self.avatar_source.short_label(),
            skin_vertices: self.skin_vertex_count,
            skin_triangles: self.skin_triangle_count,
            total_triangles: rendered_triangles,
            glass_ms,
            glass_shapes,
        })
    }

    /// Remplace les formes du verre liquide (pixels de la cible active). Sans effet sur la
    /// scène 3D : seule la passe de verre et la relecture sont rejouées par [`Self::recompose_glass`].
    pub fn set_glass(&mut self, uniform: GlassUniform) {
        self.glass_uniform = uniform;
    }

    #[must_use]
    pub fn glass_uniform(&self) -> &GlassUniform {
        &self.glass_uniform
    }

    fn glass_active(&self) -> bool {
        self.glass_uniform.enabled() && self.glass_uniform.shape_count() > 0
    }

    fn encode_glass_pass(&mut self) -> Result<(f64, u32), String> {
        if !self.glass_active() {
            return Ok((0.0, 0));
        }
        let start = Instant::now();
        let mut encoder = self.ctx.device.create_command_encoder(&Default::default());
        self.glass.encode(
            &self.ctx,
            &mut encoder,
            self.target.color_view(),
            &self.glass_target,
            &self.glass_uniform,
        );
        self.ctx.queue.submit([encoder.finish()]);
        self.ctx.wait_idle_blocking()?;
        Ok((
            start.elapsed().as_secs_f64() * 1000.0,
            self.glass_uniform.shape_count() as u32,
        ))
    }

    fn read_presented_rgba(&self) -> Result<Vec<u8>, String> {
        if self.glass_active() {
            self.glass_target.read_active_rgba8_blocking(&self.ctx)
        } else {
            self.target.read_active_rgba8_blocking(&self.ctx)
        }
    }

    /// Relit la scène 3D déjà composée sans la rendre de nouveau (ouverture d'un îlot,
    /// ressort de la capsule) : seule la passe de verre est rejouée. Met à jour `frame`.
    pub fn recompose_glass(&mut self, frame: &mut RenderedFrame) -> Result<(), String> {
        let (glass_ms, glass_shapes) = self.encode_glass_pass()?;
        frame.rgba = self.read_presented_rgba()?;
        frame.glass_ms = glass_ms;
        frame.glass_shapes = glass_shapes;
        Ok(())
    }

    /// Image de la scène sans verre (pour les preuves d'identité hors îlots).
    pub fn read_scene_rgba(&self) -> Result<Vec<u8>, String> {
        self.target.read_active_rgba8_blocking(&self.ctx)
    }

    fn seed_initial_makeup(&mut self) -> Result<(), String> {
        // Touches d'ouverture calées sur les coordonnées UV1 canoniques réelles d'Ada :
        // blush symétrique sur les pommettes + fard paupières doux + rouge satiné + gloss lèvres.
        let seeds: [(u32, [f32; 2], f32, f32, f32, u32); 7] = [
            (0, [0.72, 0.46], 0.11, 0.72, 0.72, 11),
            (1, [0.28, 0.46], 0.11, 0.72, 0.72, 23),
            (2, [0.50, 0.305], 0.09, 0.86, 0.80, 31),
            (3, [0.50, 0.250], 0.09, 0.86, 0.80, 37),
            (4, [0.50, 0.250], 0.08, 0.68, 0.70, 43),
            (5, [0.65, 0.645], 0.075, 0.62, 0.68, 53),
            (6, [0.35, 0.645], 0.075, 0.62, 0.68, 59),
        ];
        for (layer_idx, uv, radius_uv, pressure, stamp_scale, seed) in seeds {
            let (product, code) = &self.products[layer_idx as usize];
            let stamp = BrushStampParams::from_product(
                product,
                layer_idx,
                *code,
                uv,
                radius_uv,
                pressure,
                stamp_scale,
                seed,
                true,
                true,
            );
            self.paint.deposit(&self.ctx, &self.atlas, &stamp)?;
        }
        Ok(())
    }

    fn build_compose_layers(&self, settings: &RenderSettings) -> Vec<ComposeLayerDesc> {
        let gloss_opacity = if settings.lip_folds {
            (0.55 + settings.sebum_level * 0.35).clamp(0.2, 1.0)
        } else {
            0.22
        };
        let opacities = [0.85, 0.85, 0.92, 0.92, gloss_opacity, 0.78, 0.78];
        self.products
            .iter()
            .enumerate()
            .map(|(idx, (product, code))| {
                ComposeLayerDesc::from_product(product, idx as u32, *code, true, opacities[idx])
            })
            .collect()
    }
}

/// Dimensions actives de la vue 3D pour des réglages donnés (rapport de la fenêtre, côté
/// court = résolution de rendu, long côté borné à la cible pré-allouée).
#[must_use]
pub fn view_extent(settings: &RenderSettings) -> (u32, u32) {
    let short = settings.render_resolution.clamp(256, MAX_VIEWPORT_SIDE);
    render_extent(settings.view_aspect, short, MAX_VIEWPORT_SIDE)
}

/// Construit le bloc `StudioCameraUniform` partagé entre les 5 pipelines matériaux.
#[must_use]
pub fn build_studio_camera_uniform(settings: &RenderSettings, aspect: f32) -> StudioCameraUniform {
    let eye = settings.camera.eye_position();
    let mut cam = StudioCameraUniform::with_camera(
        eye,
        settings.camera.target,
        settings.camera.fov_y_deg,
        aspect,
    );
    match settings.lighting {
        LightingPreset::StudioNeutral => {
            cam.camera_exposure[3] = 1.06;
            cam.key_dir = [0.45, 0.55, 0.70, 2.35];
            cam.key_color = [1.0, 0.97, 0.94, 0.0];
            cam.fill_dir = [-0.65, 0.15, 0.74, 0.95];
            cam.fill_color = [0.92, 0.96, 1.0, 0.0];
            cam.rim_dir = [-0.25, 0.65, -0.72, 1.20];
        }
        LightingPreset::Daylight5600K => {
            cam.camera_exposure[3] = 1.12;
            cam.key_dir = [0.30, 0.68, 0.67, 2.55];
            cam.key_color = [0.97, 0.99, 1.0, 0.0];
            cam.fill_dir = [-0.65, 0.15, 0.74, 1.15];
            cam.fill_color = [0.86, 0.93, 1.0, 0.0];
            cam.rim_dir = [-0.25, 0.65, -0.72, 1.25];
        }
        LightingPreset::DressingRoom3200K => {
            cam.camera_exposure[3] = 1.08;
            cam.key_dir = [0.10, 0.25, 0.96, 2.40];
            cam.key_color = [1.0, 0.87, 0.74, 0.0];
            cam.fill_dir = [-0.65, 0.15, 0.74, 1.25];
            cam.fill_color = [1.0, 0.90, 0.80, 0.0];
            cam.rim_dir = [-0.25, 0.65, -0.72, 1.20];
        }
        LightingPreset::EditorialHighKey => {
            cam.camera_exposure[3] = 1.22;
            cam.key_dir = [-0.25, 0.45, 0.86, 2.75];
            cam.key_color = [1.0, 0.99, 0.98, 0.0];
            cam.fill_dir = [-0.65, 0.15, 0.74, 1.45];
            cam.fill_color = [0.96, 0.97, 1.0, 0.0];
            cam.rim_dir = [-0.25, 0.65, -0.72, 1.55];
        }
    }
    cam.rim_dir[3] += settings.sebum_level * 0.45;
    if settings.dressing_mirror {
        cam.fill_dir[3] = (cam.fill_dir[3] + 0.45).min(2.2);
        cam.camera_exposure[3] += 0.08;
    }
    cam
}

/// Construit les `SkinRenderParams` synchronisés avec `StudioCameraUniform` et les réglages UI.
#[must_use]
pub fn build_skin_render_params(
    settings: &RenderSettings,
    camera: &StudioCameraUniform,
) -> SkinRenderParams {
    SkinRenderParams {
        view_proj: camera.view_proj,
        model: camera.model,
        camera_pos: [
            camera.camera_exposure[0],
            camera.camera_exposure[1],
            camera.camera_exposure[2],
        ],
        exposure: camera.camera_exposure[3],
        key_dir: [camera.key_dir[0], camera.key_dir[1], camera.key_dir[2]],
        key_intensity: camera.key_dir[3],
        key_color: [
            camera.key_color[0],
            camera.key_color[1],
            camera.key_color[2],
        ],
        fill_dir: [camera.fill_dir[0], camera.fill_dir[1], camera.fill_dir[2]],
        fill_intensity: camera.fill_dir[3],
        fill_color: [
            camera.fill_color[0],
            camera.fill_color[1],
            camera.fill_color[2],
        ],
        rim_dir: [camera.rim_dir[0], camera.rim_dir[1], camera.rim_dir[2]],
        rim_intensity: camera.rim_dir[3],
        rim_color: [
            camera.rim_color[0],
            camera.rim_color[1],
            camera.rim_color[2],
        ],
        ambient_sky: [
            camera.ambient_sky[0],
            camera.ambient_sky[1],
            camera.ambient_sky[2],
        ],
        ambient_ground: [
            camera.ambient_ground[0],
            camera.ambient_ground[1],
            camera.ambient_ground[2],
        ],
        detail_strength: if settings.skin_details { 1.0 } else { 0.0 },
        sss_strength: (0.75 + settings.sebum_level * 0.55).clamp(0.4, 1.35),
        makeup_weight: 1.0,
        tonemap: settings.tone_mapping.to_render_mode(),
        // `SkinVertex.uv1` stocke l'UV canonique `(u, 1 - v_glTF)` -> `uv1_flip_v = true`
        // pour aligner le sampling WGSL avec `PaintPipeline` (`cy = (1 - v_canon) * height`).
        uv1_flip_v: true,
        clear_color: [0.0, 0.0, 0.0, 0.0],
    }
}

fn build_eye_uniform(
    settings: &RenderSettings,
    camera: &StudioCameraUniform,
    mean_iris_luminance: f32,
) -> EyeUniform {
    let mut u = EyeUniform::studio_default(
        1.0,
        settings.left_eye_color.to_preset(),
        settings.right_eye_color.to_preset(),
        mean_iris_luminance,
        settings.tone_mapping.to_render_mode(),
    );
    u.camera = *camera;
    u.set_meniscus_strength(0.48);
    u
}

fn build_eyelash_uniform(
    settings: &RenderSettings,
    camera: &StudioCameraUniform,
    eyelashes_from_glb: bool,
) -> EyelashUniform {
    let mut u = EyelashUniform::studio_default(
        1.0,
        makeup_render::EyelashColorPreset::Black,
        makeup_render::EyelashColorPreset::Brown,
        0.85,
        settings.tone_mapping.to_render_mode(),
    );
    u.camera = *camera;
    if eyelashes_from_glb {
        // Les cils GLB MetaHuman sont déjà courbés en 3D sur les paupières.
        u.set_curl(0.0);
    }
    u
}

fn build_hair_uniform(settings: &RenderSettings, camera: &StudioCameraUniform) -> HairUniform {
    let mut u = HairUniform::studio_default(
        1.0,
        settings.hair_tint.to_preset(),
        settings.tone_mapping.to_render_mode(),
    );
    u.camera = *camera;
    u.set_alpha_to_coverage(true);
    u
}

fn build_jewelry_uniform(
    settings: &RenderSettings,
    camera: &StudioCameraUniform,
) -> JewelryUniform {
    let tm = settings.tone_mapping.to_render_mode();
    let mut u = if let Some(gem) = settings.jewelry_mode.as_gem() {
        JewelryUniform::gem(1.0, gem, tm)
    } else {
        let metal = settings
            .jewelry_mode
            .as_metal()
            .unwrap_or(makeup_render::JewelryMetalPreset::Gold);
        JewelryUniform::metal(1.0, metal, tm)
    };
    u.camera = *camera;
    u
}

fn demo_products() -> Vec<(Product, u8)> {
    let mut blush_attrs = BTreeMap::new();
    blush_attrs.insert("label".to_owned(), json!("Blush Poudre Rosé"));
    let blush = Product {
        id: "desktop-blush-rose".to_owned(),
        family: "powder".to_owned(),
        allowed_regions: vec!["leftCheek".to_owned(), "rightCheek".to_owned()],
        parameters: Parameters {
            viscosity: 0.12,
            adhesion: 0.68,
            grain: 0.22,
            pigment_strength: 0.80,
            spread: 0.65,
            wetness: 0.0,
            roughness: 0.72,
            specular: 0.18,
            optical_tint_linear: [0.84, 0.28, 0.36],
            seed: 19,
        },
        attributes: blush_attrs,
    };

    let mut lip_attrs = BTreeMap::new();
    lip_attrs.insert("label".to_owned(), json!("Rouge Satiné Studio"));
    let lip = Product {
        id: "desktop-lip-satin".to_owned(),
        family: "cream".to_owned(),
        allowed_regions: vec!["upperLip".to_owned(), "lowerLip".to_owned()],
        parameters: Parameters {
            viscosity: 0.35,
            adhesion: 0.78,
            grain: 0.0,
            pigment_strength: 0.88,
            spread: 0.64,
            wetness: 0.74,
            roughness: 0.32,
            specular: 0.68,
            optical_tint_linear: [0.76, 0.12, 0.20],
            seed: 41,
        },
        attributes: lip_attrs,
    };

    let mut gloss_attrs = BTreeMap::new();
    gloss_attrs.insert("label".to_owned(), json!("Gloss Miroir"));
    let gloss = Product {
        id: "desktop-lip-gloss".to_owned(),
        family: "gloss".to_owned(),
        allowed_regions: vec!["upperLip".to_owned(), "lowerLip".to_owned()],
        parameters: Parameters {
            viscosity: 0.20,
            adhesion: 0.60,
            grain: 0.0,
            pigment_strength: 0.0,
            spread: 0.85,
            wetness: 0.94,
            roughness: 0.10,
            specular: 0.96,
            optical_tint_linear: [1.0, 1.0, 1.0],
            seed: 7,
        },
        attributes: gloss_attrs,
    };

    let mut shadow_attrs = BTreeMap::new();
    shadow_attrs.insert("label".to_owned(), json!("Fard Bronze Rosé"));
    let shadow = Product {
        id: "desktop-eyeshadow-bronze".to_owned(),
        family: "powder".to_owned(),
        allowed_regions: vec!["leftEyelid".to_owned(), "rightEyelid".to_owned()],
        parameters: Parameters {
            viscosity: 0.10,
            adhesion: 0.72,
            grain: 0.18,
            pigment_strength: 0.84,
            spread: 0.58,
            wetness: 0.0,
            roughness: 0.44,
            specular: 0.42,
            optical_tint_linear: [0.58, 0.30, 0.26],
            seed: 67,
        },
        attributes: shadow_attrs,
    };

    vec![
        (blush.clone(), region_code("leftCheek")),
        (blush, region_code("rightCheek")),
        (lip.clone(), region_code("upperLip")),
        (lip, region_code("lowerLip")),
        (gloss, region_code("lowerLip")),
        (shadow.clone(), region_code("leftEyelid")),
        (shadow, region_code("rightEyelid")),
    ]
}

fn build_face_region_mask(size: usize) -> Vec<u8> {
    let c_left = region_code("leftCheek");
    let c_right = region_code("rightCheek");
    let c_upper = region_code("upperLip");
    let c_lower = region_code("lowerLip");
    let c_left_lid = region_code("leftEyelid");
    let c_right_lid = region_code("rightEyelid");
    let mut mask = vec![0u8; size * size];
    for y in 0..size {
        for x in 0..size {
            let u = (x as f64 + 0.5) / size as f64;
            let v = 1.0 - (y as f64 + 0.5) / size as f64;
            let code = if (0.04..0.96).contains(&u) && (0.04..0.96).contains(&v) {
                if (0.35..0.65).contains(&u) && (0.20..0.35).contains(&v) {
                    if v >= 0.275 { c_upper } else { c_lower }
                } else if (0.54..0.80).contains(&u) && (0.58..0.72).contains(&v) {
                    c_left_lid
                } else if (0.20..0.46).contains(&u) && (0.58..0.72).contains(&v) {
                    c_right_lid
                } else if u >= 0.50 {
                    c_left
                } else {
                    c_right
                }
            } else {
                0
            };
            mask[y * size + x] = code;
        }
    }
    mask
}

fn region_at_uv(mask: &[u8], side: usize, u: f32, v: f32) -> u8 {
    let x = ((u.clamp(0.0, 0.9999)) * side as f32) as usize;
    let y = (((1.0 - v).clamp(0.0, 0.9999)) * side as f32) as usize;
    mask[y.min(side - 1) * side + x.min(side - 1)]
}

fn uniform_bgl_entry(binding: u32, visibility: ShaderStages) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility,
        ty: BindingType::Buffer {
            ty: BufferBindingType::Uniform,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn unfiltered_tex_entry(binding: u32) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility: ShaderStages::FRAGMENT,
        ty: BindingType::Texture {
            sample_type: TextureSampleType::Float { filterable: false },
            view_dimension: TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    }
}

fn create_r32_target(device: &wgpu::Device, label: &str) -> (Texture, TextureView) {
    let tex = device.create_texture(&TextureDescriptor {
        label: Some(label),
        size: Extent3d {
            width: MAX_VIEWPORT_SIDE,
            height: MAX_VIEWPORT_SIDE,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: TextureFormat::R32Float,
        usage: TextureUsages::RENDER_ATTACHMENT | TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    });
    let view = tex.create_view(&Default::default());
    (tex, view)
}

fn create_depth_target(device: &wgpu::Device, label: &str) -> (Texture, TextureView) {
    let tex = device.create_texture(&TextureDescriptor {
        label: Some(label),
        size: Extent3d {
            width: MAX_VIEWPORT_SIDE,
            height: MAX_VIEWPORT_SIDE,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: DEPTH_TARGET_FORMAT,
        usage: TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    let view = tex.create_view(&Default::default());
    (tex, view)
}

fn upload_pos_mesh(
    ctx: &RenderContext,
    label: &str,
    positions: impl Iterator<Item = [f32; 3]>,
    indices: &[u32],
) -> DepthMeshBuffers {
    let mut vbytes = Vec::new();
    for p in positions {
        for c in p {
            vbytes.extend_from_slice(&c.to_le_bytes());
        }
    }
    let mut ibytes = Vec::with_capacity(indices.len() * 4);
    for &idx in indices {
        ibytes.extend_from_slice(&idx.to_le_bytes());
    }
    let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
        label: Some(label),
        size: vbytes.len().max(12) as u64,
        usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    ctx.queue.write_buffer(&vertex_buffer, 0, &vbytes);
    let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
        label: Some(label),
        size: ibytes.len().max(4) as u64,
        usage: BufferUsages::INDEX | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    ctx.queue.write_buffer(&index_buffer, 0, &ibytes);
    DepthMeshBuffers {
        vertex_buffer,
        index_buffer,
        index_count: indices.len() as u32,
    }
}

fn upload_pos_uv_mesh(
    ctx: &RenderContext,
    label: &str,
    verts: impl Iterator<Item = ([f32; 3], [f32; 2])>,
    indices: &[u32],
    mask_rgba: (u32, u32, Vec<u8>),
) -> DepthCutoutMeshBuffers {
    let mut vbytes = Vec::new();
    for (p, uv) in verts {
        for c in p {
            vbytes.extend_from_slice(&c.to_le_bytes());
        }
        for c in uv {
            vbytes.extend_from_slice(&c.to_le_bytes());
        }
    }
    let mut ibytes = Vec::with_capacity(indices.len() * 4);
    for &idx in indices {
        ibytes.extend_from_slice(&idx.to_le_bytes());
    }
    let vertex_buffer = ctx.device.create_buffer(&BufferDescriptor {
        label: Some(label),
        size: vbytes.len().max(20) as u64,
        usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    ctx.queue.write_buffer(&vertex_buffer, 0, &vbytes);
    let index_buffer = ctx.device.create_buffer(&BufferDescriptor {
        label: Some(label),
        size: ibytes.len().max(4) as u64,
        usage: BufferUsages::INDEX | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    ctx.queue.write_buffer(&index_buffer, 0, &ibytes);

    let (w, h, data) = mask_rgba;
    let size = Extent3d {
        width: w,
        height: h,
        depth_or_array_layers: 1,
    };
    let mask_tex = ctx.device.create_texture(&TextureDescriptor {
        label: Some(label),
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: TextureFormat::Rgba8Unorm,
        usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        view_formats: &[],
    });
    ctx.queue.write_texture(
        TexelCopyTextureInfo {
            texture: &mask_tex,
            mip_level: 0,
            origin: Origin3d::ZERO,
            aspect: TextureAspect::All,
        },
        &data,
        TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(w * 4),
            rows_per_image: Some(h),
        },
        size,
    );
    let mask_view = mask_tex.create_view(&Default::default());

    DepthCutoutMeshBuffers {
        vertex_buffer,
        index_buffer,
        index_count: indices.len() as u32,
        _mask_tex: mask_tex,
        mask_view,
    }
}

fn synthetic_hair_mask_rgba(width: u32, height: u32) -> (u32, u32, Vec<u8>) {
    let mut data = Vec::with_capacity((width * height * 4) as usize);
    for y in 0..height {
        let v = (y as f32 + 0.5) / height as f32;
        for x in 0..width {
            let u = (x as f32 + 0.5) / width as f32;
            let local_u = (u * 10.0).fract() - 0.5;
            let half_w = 0.40 * (1.0 - 0.42 * v * v);
            let dist = local_u.abs();
            let cov = if dist <= half_w * 0.55 {
                1.0
            } else if dist <= half_w {
                ((half_w - dist) / (half_w * 0.45).max(1e-4)).clamp(0.0, 1.0)
            } else {
                0.0
            };
            data.extend_from_slice(&[(cov * 255.0).round() as u8, 255, 128, 255]);
        }
    }
    (width, height, data)
}

fn synthetic_lash_mask_rgba(width: u32, height: u32) -> (u32, u32, Vec<u8>) {
    let mut data = Vec::with_capacity((width * height * 4) as usize);
    for y in 0..height {
        let v = (y as f32 + 0.5) / height as f32;
        for x in 0..width {
            let u = (x as f32 + 0.5) / width as f32;
            let dist = (u - 0.5).abs() * 2.0;
            let profile_w = (1.0 - 0.70 * v * v).max(0.18);
            let alpha = if dist <= profile_w * 0.55 {
                1.0
            } else if dist <= profile_w {
                ((profile_w - dist) / (profile_w * 0.45).max(1e-4)).clamp(0.0, 1.0)
            } else {
                0.0
            };
            data.extend_from_slice(&[40, 32, 28, (alpha * 255.0).round() as u8]);
        }
    }
    (width, height, data)
}

fn encode_two_mat4(a: [[f32; 4]; 4], b: [[f32; 4]; 4]) -> Vec<u8> {
    let mut out = Vec::with_capacity(128);
    for mat in [a, b] {
        for col in mat {
            for v in col {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
    }
    out
}

fn encode_cutout_uniform(
    view_proj: [[f32; 4]; 4],
    model: [[f32; 4]; 4],
    channel: f32,
    cutoff: f32,
) -> Vec<u8> {
    let mut out = encode_two_mat4(view_proj, model);
    for v in [channel, cutoff, 0.0_f32, 0.0_f32] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

fn encode_composite_uniform(clear_color: [f32; 4], flags: [f32; 4]) -> Vec<u8> {
    let mut out = Vec::with_capacity(32);
    for v in clear_color {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in flags {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::{EyeColorChoice, JewelryChoice, ToneMappingChoice};

    #[test]
    fn metal_5_pipelines_metahuman_render_paint_and_orbit_modify_pixels() {
        let mut renderer =
            MakeupViewportRenderer::new().expect("initialisation Metal 5 pipelines MetaHuman");
        assert!(
            renderer.avatar_source().is_metahuman(),
            "le vrai avatar MetaHuman doit être chargé"
        );
        assert!(renderer.skin_vertex_count() >= 20_000);
        assert!(renderer.skin_triangle_count() >= 40_000);

        let mut state = StudioState::default();
        state.render.render_resolution = 512;

        let baseline = renderer
            .render_frame(&state.render)
            .expect("rendu Metal 512x512 5 pipelines");
        assert_eq!(baseline.width, 512);
        assert_eq!(baseline.height, 512);
        assert_eq!(baseline.allocation_count, 1);
        assert_eq!(baseline.active_pipelines, 5);
        assert!(baseline.paint_material_total > 0.0);

        let warm_skin_pixels = baseline
            .rgba
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|px| px[0] > 55 && px[0] > px[1] && px[1] > px[2])
            .count();
        assert!(
            warm_skin_pixels > 15_000,
            "tête MetaHuman peau attendue (>15k px), mesuré : {warm_skin_pixels}"
        );

        // 1. Peinture 3D par raycast BVH sur le visage -> doit modifier les pixels rendus.
        state.brush.tool = BrushTool::Deposit;
        state.brush.radius_px = 56.0;
        state.brush.opacity = 1.0;
        state.brush.symmetry = true;
        let hit = renderer
            .paint_at_ndc(0.14, 0.0, &state)
            .expect("dépôt pinceau BVH")
            .expect("impact BVH attendu sur la joue");
        assert!(hit.on_face_atlas);
        let after_paint = renderer
            .render_frame(&state.render)
            .expect("rendu après peinture 3D");
        assert!(
            after_paint.paint_material_total > baseline.paint_material_total,
            "la matière déposée doit augmenter ({} -> {})",
            baseline.paint_material_total,
            after_paint.paint_material_total
        );
        let paint_diff = count_changed_rgba(&baseline.rgba, &after_paint.rgba, 2);
        assert!(
            paint_diff > 100,
            "le dépôt pinceau 3D doit modifier visiblement les pixels rendus : {paint_diff}"
        );

        // 2. Annulation du dernier geste -> revient exactement au bilan précédent.
        assert!(renderer.undo_last_stroke().expect("undo GPU"));
        let after_undo = renderer
            .render_frame(&state.render)
            .expect("rendu après undo");
        assert!(
            (after_undo.paint_material_total - baseline.paint_material_total).abs() < 1e-3,
            "undo doit restaurer le total matière initial"
        );

        // 3. Hétérochromie + changement de mode bijou + orbite caméra + resize 768 sans réallocation.
        state.render.heterochromia = true;
        state.render.left_eye_color = EyeColorChoice::Blue;
        state.render.right_eye_color = EyeColorChoice::Green;
        state.render.jewelry_mode = JewelryChoice::Diamond;
        state.render.camera.orbit(45.0, -10.0);
        let after_orbit = renderer
            .render_frame(&state.render)
            .expect("rendu après orbite + matériaux");
        let orbit_diff = count_changed_rgba(&baseline.rgba, &after_orbit.rgba, 6);
        assert!(
            orbit_diff > 5_000,
            "la rotation orbitale doit transformer la vue : {orbit_diff} px modifiés"
        );

        state.render.render_resolution = 768;
        state.render.tone_mapping = ToneMappingChoice::Neutral;
        let frame_768 = renderer
            .render_frame(&state.render)
            .expect("rendu 768x768 sans réallocation");
        assert_eq!(frame_768.width, 768);
        assert_eq!(frame_768.allocation_count, 1);

        let image = rgba_to_render_image(baseline.width, baseline.height, &baseline.rgba)
            .expect("conversion RenderImage BGRA");
        assert_eq!(image.size(0).width.0, 512);

        println!(
            "viewport_5pipelines_ok avatar={} skin_px={} paint_diff_px={} orbit_diff_px={} gpu_512_ms={:.3} allocs={}",
            baseline.avatar_label,
            warm_skin_pixels,
            paint_diff,
            orbit_diff,
            baseline.render_ms,
            frame_768.allocation_count
        );
    }

    #[test]
    fn fullscreen_view_and_glass_keep_scene_bit_exact_outside_islands() {
        use crate::layout::{LayoutInputs, compute_islands, glass_uniform_for};
        use makeup_render::GlassSpring;

        let mut renderer =
            MakeupViewportRenderer::new().expect("initialisation Metal 5 pipelines MetaHuman");
        let mut state = StudioState::default();
        state.render.view_aspect = 1280.0 / 800.0;
        let (w, h) = view_extent(&state.render);
        assert_eq!((w, h), (819, 512));

        let mut inputs = LayoutInputs {
            window_w: 1280.0,
            window_h: 800.0,
            mirror: false,
            options_open: false,
            step_menu_open: false,
            context_menu: None,
        };
        let spring = GlassSpring::default();
        let islands = compute_islands(&inputs);
        renderer.set_glass(glass_uniform_for(
            &islands, 1280.0, 800.0, w, h, &spring, false,
        ));
        let mut frame = renderer
            .render_frame(&state.render)
            .expect("rendu plein écran");
        assert_eq!((frame.width, frame.height), (819, 512));
        assert_eq!(frame.allocation_count, 1);
        assert_eq!(frame.glass_shapes as usize, islands.len());
        let renders = renderer.render_count();

        let check = |renderer: &MakeupViewportRenderer, frame: &RenderedFrame| {
            let scene = renderer.read_scene_rgba().expect("scène sans verre");
            let u = renderer.glass_uniform();
            let (mut outside_diff, mut inside_changed, mut inside) = (0usize, 0usize, 0usize);
            for (i, (a, b)) in scene
                .as_chunks::<4>()
                .0
                .iter()
                .zip(frame.rgba.as_chunks::<4>().0.iter())
                .enumerate()
            {
                let (x, y) = (i as u32 % frame.width, i as u32 / frame.width);
                if u.footprint_contains(x, y) {
                    inside += 1;
                    inside_changed += usize::from(a != b);
                } else {
                    outside_diff += usize::from(a != b);
                }
            }
            (outside_diff, inside_changed, inside)
        };
        let (outside_diff, inside_changed, inside) = check(&renderer, &frame);
        assert_eq!(outside_diff, 0, "vue 3D hors îlots modifiée par le verre");
        assert!(inside_changed * 2 > inside, "{inside_changed}/{inside}");

        // Ouvrir le tiroir et la liste d'étapes : passe de verre seule, aucun rendu 3D.
        inputs.options_open = true;
        inputs.step_menu_open = true;
        let islands = compute_islands(&inputs);
        renderer.set_glass(glass_uniform_for(
            &islands, 1280.0, 800.0, w, h, &spring, false,
        ));
        let before = frame.rgba.clone();
        renderer.recompose_glass(&mut frame).expect("verre seul");
        assert_eq!(
            renderer.render_count(),
            renders,
            "ouvrir un îlot ne rend pas la scène"
        );
        assert_eq!(frame.glass_shapes as usize, islands.len());
        assert!(count_changed_rgba(&before, &frame.rgba, 2) > 10_000);
        let (outside_diff, _, _) = check(&renderer, &frame);
        assert_eq!(outside_diff, 0);
        let glass_ms = frame.glass_ms;

        // Repli opaque : verre désactivé, image = scène au bit près.
        renderer.set_glass(GlassUniform::disabled(w, h));
        renderer.recompose_glass(&mut frame).expect("repli opaque");
        let scene = renderer.read_scene_rgba().expect("scène");
        assert!(scene == frame.rgba);
        assert_eq!(frame.glass_shapes, 0);
        println!(
            "viewport_plein_ecran_verre_ok vue={w}x{h} formes={} verre_ms={:.3} pixels_empreinte={inside} modifiés={inside_changed}",
            islands.len(),
            glass_ms
        );
    }

    #[test]
    fn metal_strands_safehair_differs_from_cards_on_metahuman_ada() {
        use crate::state::HairTintChoice;

        let mut renderer =
            MakeupViewportRenderer::new().expect("initialisation Metal MetaHuman + SAFE-Hair");
        assert!(renderer.avatar_source().is_metahuman());
        assert!(renderer.strand_count() >= 4_000);

        let mut settings = RenderSettings {
            render_resolution: 512,
            show_hair: false,
            ..RenderSettings::default()
        };
        let frame_no_hair = renderer
            .render_frame(&settings)
            .expect("rendu Ada sans cheveux");

        settings.show_hair = true;
        settings.hair_mode = HairRenderMode::Cards;
        let frame_cards = renderer
            .render_frame(&settings)
            .expect("rendu Ada Hair Cards (Epic)");

        settings.hair_mode = HairRenderMode::Strands;
        settings.hair_tint = HairTintChoice::Brown;
        let frame_strands_brown = renderer
            .render_frame(&settings)
            .expect("rendu Ada Mèches 3D (SAFE-Hair) Brun");

        settings.hair_tint = HairTintChoice::Blond;
        let frame_strands_blond = renderer
            .render_frame(&settings)
            .expect("rendu Ada Mèches 3D (SAFE-Hair) Blond");

        let strands_vs_no_hair =
            count_changed_rgba(&frame_no_hair.rgba, &frame_strands_brown.rgba, 6);
        let cards_vs_strands = count_changed_rgba(&frame_cards.rgba, &frame_strands_brown.rgba, 6);
        let brown_vs_blond =
            count_changed_rgba(&frame_strands_brown.rgba, &frame_strands_blond.rgba, 6);
        let warm_skin_pixels = frame_strands_brown
            .rgba
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|px| px[0] > 55 && px[0] > px[1] && px[1] > px[2])
            .count();

        assert!(
            strands_vs_no_hair > 12_000,
            "les mèches 3D SAFE-Hair doivent être nettement rendues sur Ada : {strands_vs_no_hair} px"
        );
        assert!(
            cards_vs_strands > 10_000,
            "Cards vs Strands doivent différer visuellement sur Ada : {cards_vs_strands} px"
        );
        assert!(
            brown_vs_blond > 10_000,
            "la mélanine Brun vs Blond doit modifier les mèches 3D : {brown_vs_blond} px"
        );
        assert!(
            warm_skin_pixels > 15_000,
            "le visage MetaHuman doit rester visible derrière/devant les mèches : {warm_skin_pixels} px"
        );
        assert_eq!(frame_strands_brown.allocation_count, 1);

        println!(
            "viewport_safehair_strands_ok source=\"{}\" strands={} tris={} strands_vs_no_hair={} cards_vs_strands={} brown_vs_blond={} skin_px={} gpu_ms={:.3}",
            renderer.strand_source_label(),
            renderer.strand_count(),
            renderer.strand_triangle_count(),
            strands_vs_no_hair,
            cards_vs_strands,
            brown_vs_blond,
            warm_skin_pixels,
            frame_strands_brown.render_ms
        );
    }

    fn count_changed_rgba(a: &[u8], b: &[u8], threshold: u8) -> usize {
        a.as_chunks::<4>()
            .0
            .iter()
            .zip(b.as_chunks::<4>().0.iter())
            .filter(|(p, q)| {
                p[0].abs_diff(q[0]) > threshold
                    || p[1].abs_diff(q[1]) > threshold
                    || p[2].abs_diff(q[2]) > threshold
            })
            .count()
    }
}
