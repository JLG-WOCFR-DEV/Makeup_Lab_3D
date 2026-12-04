//! Pipeline Compute WGSL de peinture (`deposit`, `erase`, `flow`, `compose_km`, `reduce_totals`).
//!
//! Tous les champs matière (`P/B/V/W`) et scalaires vivent dans des Storage Buffers GPU.
//! Aucune relecture complète de l'atlas n'est effectuée pendant la peinture ; les totaux
//! sont réduits sur GPU dans un petit tampon de partiels (`reduce_totals`).

use makeup_core::{
    domain::Product,
    flow::{Coefficients, Patch},
    paint_engine::{
        FilmProfile, KmCoefficients, MaterialTotals, PigmentModel, film_profile, km_coefficients,
    },
};
use wgpu::{
    BindGroupDescriptor, BindGroupEntry, BindGroupLayout, BindGroupLayoutDescriptor,
    BindGroupLayoutEntry, BindingResource, BindingType, Buffer, BufferBindingType,
    BufferDescriptor, BufferUsages, CommandEncoder, ComputePipeline, ComputePipelineDescriptor,
    Extent3d, PipelineLayoutDescriptor, ShaderModuleDescriptor, ShaderSource, ShaderStages,
    StorageTextureAccess, Texture, TextureDescriptor, TextureDimension, TextureFormat,
    TextureUsages, TextureView, TextureViewDimension,
};

use crate::context::{RenderContext, f32_slice_to_bytes, u32_slice_to_bytes};

const CELLS_PER_BLOCK: u32 = 512;
const WORKGROUP_2D: u32 = 8;

/// Descripteur d'empreinte pinceau envoyé aux compute shaders `deposit` et `erase`.
#[derive(Clone, Copy, Debug)]
pub struct BrushStampParams {
    pub layer_index: u32,
    pub region_code: u8,
    pub seed: u32,
    pub uv: [f32; 2],
    pub radius_uv: f32,
    pub pressure: f32,
    pub stamp_scale: f32,
    pub is_powder: bool,
    pub grain_offset: f32,
    pub grain_amplitude: f32,
    pub material_mode: bool,
    pub profile: FilmProfile,
}

impl BrushStampParams {
    /// Construit les paramètres d'empreinte à partir d'un `Product` `makeup-core`.
    #[must_use]
    #[allow(clippy::too_many_arguments)]
    pub fn from_product(
        product: &Product,
        layer_index: u32,
        region_code: u8,
        uv: [f32; 2],
        radius_uv: f32,
        pressure: f32,
        stamp_scale: f32,
        seed: u32,
        has_transfer: bool,
        material_mode: bool,
    ) -> Self {
        let is_powder = product.family == "powder";
        let g = product.parameters.grain as f32;
        let (grain_offset, grain_amplitude) = if has_transfer {
            (1.0 - g, 2.0 * g)
        } else {
            (0.65, 0.7)
        };
        Self {
            layer_index,
            region_code,
            seed,
            uv,
            radius_uv,
            pressure,
            stamp_scale,
            is_powder,
            grain_offset,
            grain_amplitude,
            material_mode,
            profile: film_profile(product),
        }
    }
}

/// Description d'un calque pour la passe compute `compose_km`.
#[derive(Clone, Copy, Debug)]
pub struct ComposeLayerDesc {
    pub layer_index: u32,
    pub region_code: u8,
    pub visible: bool,
    pub is_powder: bool,
    pub is_gloss: bool,
    pub opacity: f32,
    pub base_roughness: f32,
    pub specular: f32,
    pub tint: [f32; 3],
    pub profile: FilmProfile,
    pub optics: KmCoefficients,
}

impl ComposeLayerDesc {
    /// Construit la description GPU d'un calque depuis un `Product` `makeup-core`.
    #[must_use]
    pub fn from_product(
        product: &Product,
        layer_index: u32,
        region_code: u8,
        visible: bool,
        opacity: f32,
    ) -> Self {
        Self {
            layer_index,
            region_code,
            visible,
            is_powder: product.family == "powder",
            is_gloss: product.family == "gloss",
            opacity,
            base_roughness: product.parameters.roughness as f32,
            specular: product.parameters.specular as f32,
            tint: [
                product.parameters.optical_tint_linear[0] as f32,
                product.parameters.optical_tint_linear[1] as f32,
                product.parameters.optical_tint_linear[2] as f32,
            ],
            profile: film_profile(product),
            optics: km_coefficients(product),
        }
    }
}

/// Paramètres globaux de la passe `compose_km`.
#[derive(Clone, Copy, Debug)]
pub struct ComposeOptions {
    pub base_rgb: [f32; 3],
    pub lip_rgb: [f32; 3],
    pub overlay: bool,
    pub model: PigmentModel,
    pub cosmetic_surface: bool,
}

/// Résultat réduit sur GPU par `reduce_totals`.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ReducedTotals {
    pub scalar: f64,
    pub material: MaterialTotals,
    pub readback_bytes: usize,
}

/// État GPU de l'atlas de peinture (buffers de champs + textures RGBA8 composées).
pub struct GpuPaintAtlas {
    width: u32,
    height: u32,
    layer_count: u32,
    cells_per_layer: u32,
    num_reduce_blocks: u32,
    scalar_buffer: Buffer,
    material_buffer: Buffer,
    material_scratch: Buffer,
    mask_buffer: Buffer,
    partials_buffer: Buffer,
    brush_uniform: Buffer,
    flow_uniform: Buffer,
    compose_uniform: Buffer,
    compose_layers_buffer: Buffer,
    compose_layers_capacity: u32,
    color_texture: Texture,
    color_view: TextureView,
    transmit_texture: Texture,
    transmit_view: TextureView,
    surface_texture: Texture,
    surface_view: TextureView,
}

impl GpuPaintAtlas {
    /// Alloue les buffers de champs (`scalar`, `material`, `scratch`, `mask`, `partials`) et les
    /// trois textures RGBA8 composées (`color`, `transmit`, `surface`) sur le GPU.
    pub fn new(
        ctx: &RenderContext,
        width: u32,
        height: u32,
        layer_count: u32,
        mask: &[u8],
    ) -> Result<Self, String> {
        if width == 0 || height == 0 || layer_count == 0 {
            return Err("Dimensions d'atlas peinture invalides".into());
        }
        let cells_per_layer = width
            .checked_mul(height)
            .ok_or("Débordement dimensions d'atlas")?;
        if mask.len() != cells_per_layer as usize {
            return Err(format!(
                "Taille de masque {} incompatible avec {width}×{height}",
                mask.len()
            ));
        }
        let total_cells = cells_per_layer
            .checked_mul(layer_count)
            .ok_or("Débordement nombre total de cellules")?;
        let scalar_bytes = u64::from(total_cells) * 4;
        let material_bytes = u64::from(total_cells) * 16;
        let mask_bytes = u64::from(cells_per_layer) * 4;

        let num_reduce_blocks = cells_per_layer.div_ceil(CELLS_PER_BLOCK);
        let partials_bytes = u64::from(num_reduce_blocks) * 32;

        let device = &ctx.device;
        let scalar_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-scalar"),
            size: scalar_bytes,
            usage: BufferUsages::STORAGE | BufferUsages::COPY_DST | BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let material_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-material"),
            size: material_bytes,
            usage: BufferUsages::STORAGE | BufferUsages::COPY_DST | BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let material_scratch = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-material-scratch"),
            size: material_bytes,
            usage: BufferUsages::STORAGE | BufferUsages::COPY_DST | BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let mask_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-mask"),
            size: mask_bytes,
            usage: BufferUsages::STORAGE | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mask_u32: Vec<u32> = mask.iter().map(|&b| u32::from(b)).collect();
        ctx.queue
            .write_buffer(&mask_buffer, 0, &u32_slice_to_bytes(&mask_u32));

        let partials_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-reduce-partials"),
            size: partials_bytes.max(32),
            usage: BufferUsages::STORAGE | BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });

        let brush_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-brush-uniform"),
            size: 96,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let flow_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-flow-uniform"),
            size: 48,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let compose_uniform = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-compose-uniform"),
            size: 48,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let compose_layers_capacity = layer_count.max(1);
        let compose_layers_buffer = device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-compose-layers"),
            size: u64::from(compose_layers_capacity) * 96,
            usage: BufferUsages::STORAGE | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let tex_extent = Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        };
        let tex_usage = TextureUsages::STORAGE_BINDING
            | TextureUsages::TEXTURE_BINDING
            | TextureUsages::COPY_SRC;

        let color_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-paint-composed-color"),
            size: tex_extent,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::Rgba8Unorm,
            usage: tex_usage,
            view_formats: &[],
        });
        let color_view = color_texture.create_view(&Default::default());

        let transmit_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-paint-composed-transmit"),
            size: tex_extent,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::Rgba8Unorm,
            usage: tex_usage,
            view_formats: &[],
        });
        let transmit_view = transmit_texture.create_view(&Default::default());

        let surface_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-paint-composed-surface"),
            size: tex_extent,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::Rgba8Unorm,
            usage: tex_usage,
            view_formats: &[],
        });
        let surface_view = surface_texture.create_view(&Default::default());

        Ok(Self {
            width,
            height,
            layer_count,
            cells_per_layer,
            num_reduce_blocks,
            scalar_buffer,
            material_buffer,
            material_scratch,
            mask_buffer,
            partials_buffer,
            brush_uniform,
            flow_uniform,
            compose_uniform,
            compose_layers_buffer,
            compose_layers_capacity,
            color_texture,
            color_view,
            transmit_texture,
            transmit_view,
            surface_texture,
            surface_view,
        })
    }

    #[must_use]
    pub fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    #[must_use]
    pub fn layer_count(&self) -> u32 {
        self.layer_count
    }

    #[must_use]
    pub fn cells_per_layer(&self) -> u32 {
        self.cells_per_layer
    }

    /// Charge des données scalaires initiales dans le calque `layer_index`.
    pub fn upload_scalar(
        &self,
        ctx: &RenderContext,
        layer_index: u32,
        data: &[f32],
    ) -> Result<(), String> {
        if layer_index >= self.layer_count || data.len() != self.cells_per_layer as usize {
            return Err("Dimensions upload_scalar incompatibles".into());
        }
        let offset = u64::from(layer_index) * u64::from(self.cells_per_layer) * 4;
        ctx.queue
            .write_buffer(&self.scalar_buffer, offset, &f32_slice_to_bytes(data));
        Ok(())
    }

    /// Charge des données matière `P/B/V/W` (4 floats par cellule) dans le calque `layer_index`.
    pub fn upload_material(
        &self,
        ctx: &RenderContext,
        layer_index: u32,
        data: &[f32],
    ) -> Result<(), String> {
        if layer_index >= self.layer_count || data.len() != (self.cells_per_layer as usize) * 4 {
            return Err("Dimensions upload_material incompatibles".into());
        }
        let offset = u64::from(layer_index) * u64::from(self.cells_per_layer) * 16;
        ctx.queue
            .write_buffer(&self.material_buffer, offset, &f32_slice_to_bytes(data));
        Ok(())
    }

    /// Relit les champs matière `P/B/V/W` d'un calque (pour les tests de parité uniquement).
    pub async fn read_material(
        &self,
        ctx: &RenderContext,
        layer_index: u32,
    ) -> Result<Vec<f32>, String> {
        if layer_index >= self.layer_count {
            return Err("Indice de calque hors limites".into());
        }
        let all = ctx
            .read_buffer_f32(
                &self.material_buffer,
                (self.cells_per_layer * self.layer_count * 4) as usize,
            )
            .await?;
        let start = (layer_index * self.cells_per_layer * 4) as usize;
        let end = start + (self.cells_per_layer * 4) as usize;
        Ok(all[start..end].to_vec())
    }

    /// Version synchrone de `read_material` (tests natifs).
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_material_blocking(
        &self,
        ctx: &RenderContext,
        layer_index: u32,
    ) -> Result<Vec<f32>, String> {
        pollster::block_on(self.read_material(ctx, layer_index))
    }

    /// Relit la texture couleur RGBA8 composée par `compose_km`.
    pub async fn read_composed_color(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8(&self.color_texture, self.width, self.height)
            .await
    }

    /// Version synchrone de `read_composed_color`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_composed_color_blocking(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8_blocking(&self.color_texture, self.width, self.height)
    }

    /// Relit la texture transmittance RGBA8 composée par `compose_km`.
    pub async fn read_composed_transmit(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8(&self.transmit_texture, self.width, self.height)
            .await
    }

    /// Version synchrone de `read_composed_transmit`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_composed_transmit_blocking(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8_blocking(&self.transmit_texture, self.width, self.height)
    }

    /// Relit la texture surface RGBA8 composée par `compose_km`.
    pub async fn read_composed_surface(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8(&self.surface_texture, self.width, self.height)
            .await
    }

    /// Version synchrone de `read_composed_surface`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_composed_surface_blocking(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8_blocking(&self.surface_texture, self.width, self.height)
    }

    #[must_use]
    pub fn color_view(&self) -> &TextureView {
        &self.color_view
    }

    #[must_use]
    pub fn transmit_view(&self) -> &TextureView {
        &self.transmit_view
    }

    #[must_use]
    pub fn surface_view(&self) -> &TextureView {
        &self.surface_view
    }

    /// Taille en octets du buffer de partiels lu lors de `reduce_totals`.
    #[must_use]
    pub fn reduce_readback_bytes(&self) -> usize {
        (self.num_reduce_blocks as usize) * 32
    }
}

/// Ensemble des 5 pipelines compute WGSL de peinture.
pub struct PaintPipeline {
    brush_bgl: BindGroupLayout,
    flow_bgl: BindGroupLayout,
    compose_bgl: BindGroupLayout,
    reduce_bgl: BindGroupLayout,
    deposit_pipeline: ComputePipeline,
    erase_pipeline: ComputePipeline,
    flow_pipeline: ComputePipeline,
    compose_pipeline: ComputePipeline,
    reduce_pipeline: ComputePipeline,
}

impl PaintPipeline {
    /// Compile les 5 compute pipelines WGSL en réutilisant `ctx.pipeline_cache()` si disponible.
    pub fn new(ctx: &RenderContext) -> Self {
        let device = &ctx.device;
        let cache = ctx.pipeline_cache();
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("makeup-paint-compute-wgsl"),
            source: ShaderSource::Wgsl(include_str!("shaders/paint_compute.wgsl").into()),
        });

        let brush_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-paint-brush-bgl"),
            entries: &[
                storage_entry(0, false),
                storage_entry(1, false),
                storage_entry(2, true),
                uniform_entry(3),
            ],
        });
        let brush_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-paint-brush-layout"),
            bind_group_layouts: &[Some(&brush_bgl)],
            immediate_size: 0,
        });
        let deposit_pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: Some("makeup-paint-deposit"),
            layout: Some(&brush_layout),
            module: &shader,
            entry_point: Some("deposit"),
            compilation_options: Default::default(),
            cache,
        });
        let erase_pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: Some("makeup-paint-erase"),
            layout: Some(&brush_layout),
            module: &shader,
            entry_point: Some("erase"),
            compilation_options: Default::default(),
            cache,
        });

        let flow_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-paint-flow-bgl"),
            entries: &[
                storage_entry(0, true),
                storage_entry(1, false),
                storage_entry(2, true),
                uniform_entry(3),
            ],
        });
        let flow_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-paint-flow-layout"),
            bind_group_layouts: &[Some(&flow_bgl)],
            immediate_size: 0,
        });
        let flow_pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: Some("makeup-paint-flow"),
            layout: Some(&flow_layout),
            module: &shader,
            entry_point: Some("flow"),
            compilation_options: Default::default(),
            cache,
        });

        let compose_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-paint-compose-bgl"),
            entries: &[
                storage_entry(0, true),
                storage_entry(1, true),
                storage_entry(2, true),
                storage_entry(3, true),
                uniform_entry(4),
                storage_texture_rgba8_write(5),
                storage_texture_rgba8_write(6),
                storage_texture_rgba8_write(7),
            ],
        });
        let compose_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-paint-compose-layout"),
            bind_group_layouts: &[Some(&compose_bgl)],
            immediate_size: 0,
        });
        let compose_pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: Some("makeup-paint-compose-km"),
            layout: Some(&compose_layout),
            module: &shader,
            entry_point: Some("compose_km"),
            compilation_options: Default::default(),
            cache,
        });

        let reduce_bgl = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("makeup-paint-reduce-bgl"),
            entries: &[
                storage_entry(0, true),
                storage_entry(1, true),
                storage_entry(2, false),
                uniform_entry(3),
            ],
        });
        let reduce_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("makeup-paint-reduce-layout"),
            bind_group_layouts: &[Some(&reduce_bgl)],
            immediate_size: 0,
        });
        let reduce_pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: Some("makeup-paint-reduce-totals"),
            layout: Some(&reduce_layout),
            module: &shader,
            entry_point: Some("reduce_totals"),
            compilation_options: Default::default(),
            cache,
        });

        Self {
            brush_bgl,
            flow_bgl,
            compose_bgl,
            reduce_bgl,
            deposit_pipeline,
            erase_pipeline,
            flow_pipeline,
            compose_pipeline,
            reduce_pipeline,
        }
    }

    /// Exécute une empreinte `deposit` sur le GPU (avec fenêtre englobante serrée).
    pub fn deposit(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        params: &BrushStampParams,
    ) -> Result<(), String> {
        self.dispatch_brush(ctx, atlas, params, false)
    }

    /// Exécute une empreinte `erase` sur le GPU (effacement progressif conservatif).
    pub fn erase(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        params: &BrushStampParams,
    ) -> Result<(), String> {
        self.dispatch_brush(ctx, atlas, params, true)
    }

    fn dispatch_brush(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        params: &BrushStampParams,
        is_erase: bool,
    ) -> Result<(), String> {
        if params.layer_index >= atlas.layer_count {
            return Err("Indice de calque hors limites".into());
        }
        let width = atlas.width;
        let height = atlas.height;
        let resolution = width as f32;
        let cx = params.uv[0] * resolution;
        let cy = (1.0 - params.uv[1]) * height as f32;
        let radius_px = params.radius_uv * resolution;
        if radius_px <= 0.0 {
            return Ok(());
        }
        let x0 = (cx - radius_px).floor().max(0.0) as u32;
        let x1_f = (cx + radius_px).ceil().min((width - 1) as f32);
        let y0 = (cy - radius_px).floor().max(0.0) as u32;
        let y1_f = (cy + radius_px).ceil().min((height - 1) as f32);
        if x1_f < x0 as f32 || y1_f < y0 as f32 {
            return Ok(());
        }
        let crop_w = x1_f as u32 - x0 + 1;
        let crop_h = y1_f as u32 - y0 + 1;

        let mut bytes = Vec::with_capacity(96);
        for v in [
            width,
            height,
            u32::from(params.region_code),
            params.seed,
            x0,
            y0,
            crop_w,
            crop_h,
        ] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        for v in [
            cx,
            cy,
            radius_px,
            params.pressure,
            params.stamp_scale,
            params.grain_offset,
            params.grain_amplitude,
            if params.is_powder { 1.0_f32 } else { 0.0_f32 },
            params.profile.pigment as f32,
            params.profile.binder as f32,
            params.profile.vehicle as f32,
            if params.material_mode {
                1.0_f32
            } else {
                0.0_f32
            },
        ] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        let cell_offset = params.layer_index * atlas.cells_per_layer;
        for v in [cell_offset, 0u32, 0u32, 0u32] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        ctx.queue.write_buffer(&atlas.brush_uniform, 0, &bytes);

        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-paint-brush-bg"),
            layout: &self.brush_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: atlas.scalar_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: atlas.material_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: atlas.mask_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: atlas.brush_uniform.as_entire_binding(),
                },
            ],
        });

        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(if is_erase {
                &self.erase_pipeline
            } else {
                &self.deposit_pipeline
            });
            pass.set_bind_group(0, &bind_group, &[]);
            pass.dispatch_workgroups(
                crop_w.div_ceil(WORKGROUP_2D),
                crop_h.div_ceil(WORKGROUP_2D),
                1,
            );
        }
        ctx.queue.submit([encoder.finish()]);
        Ok(())
    }

    /// Exécute `steps` pas de transport conservatif `surface-flow-v1` sur le calque `layer_index`
    /// par ping-pong GPU (`material_buffer` ↔ `material_scratch`) avec copie directe si impair.
    pub fn advance_flow(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        layer_index: u32,
        patch: Patch,
        coeff: Coefficients,
        steps: usize,
    ) -> Result<(), String> {
        if layer_index >= atlas.layer_count {
            return Err("Indice de calque hors limites".into());
        }
        if patch.width != atlas.width as usize || patch.height != atlas.height as usize {
            return Err("Dimensions du patch flow incompatibles avec l'atlas".into());
        }
        if steps == 0 || (coeff.k == 0.0 && coeff.decay == 1.0) {
            return Ok(());
        }

        let cell_offset = layer_index * atlas.cells_per_layer;
        let mut bytes = Vec::with_capacity(48);
        for v in [
            atlas.width,
            atlas.height,
            u32::from(patch.region),
            cell_offset,
            patch.left as u32,
            patch.top as u32,
            patch.right as u32,
            patch.bottom as u32,
        ] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        for v in [
            coeff.k as f32,
            coeff.decay as f32,
            coeff.initial_vehicle as f32,
            0.0_f32,
        ] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        ctx.queue.write_buffer(&atlas.flow_uniform, 0, &bytes);

        let bg_a_to_b = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-paint-flow-a-to-b"),
            layout: &self.flow_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: atlas.material_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: atlas.material_scratch.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: atlas.mask_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: atlas.flow_uniform.as_entire_binding(),
                },
            ],
        });
        let bg_b_to_a = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-paint-flow-b-to-a"),
            layout: &self.flow_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: atlas.material_scratch.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: atlas.material_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: atlas.mask_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: atlas.flow_uniform.as_entire_binding(),
                },
            ],
        });

        let wg_x = atlas.width.div_ceil(WORKGROUP_2D);
        let wg_y = atlas.height.div_ceil(WORKGROUP_2D);

        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        for step in 0..steps {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&self.flow_pipeline);
            pass.set_bind_group(
                0,
                if step % 2 == 0 {
                    &bg_a_to_b
                } else {
                    &bg_b_to_a
                },
                &[],
            );
            pass.dispatch_workgroups(wg_x, wg_y, 1);
        }
        if steps % 2 == 1 {
            let layer_bytes = u64::from(atlas.cells_per_layer) * 16;
            let byte_offset = u64::from(cell_offset) * 16;
            encoder.copy_buffer_to_buffer(
                &atlas.material_scratch,
                byte_offset,
                &atlas.material_buffer,
                byte_offset,
                layer_bytes,
            );
        }
        ctx.queue.submit([encoder.finish()]);
        Ok(())
    }

    /// Encode la passe `compose_km` sur un `CommandEncoder` (utile pour enchaîner sans attente
    /// avec la passe de rendu `SkinPipeline`).
    pub fn encode_compose_km(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        layers: &[ComposeLayerDesc],
        options: &ComposeOptions,
        encoder: &mut CommandEncoder,
    ) -> Result<(), String> {
        if layers.len() > atlas.compose_layers_capacity as usize {
            return Err("Nombre de calques supérieur à la capacité de l'atlas".into());
        }

        let mut flags = 0u32;
        if options.overlay {
            flags |= 1;
        }
        if options.model == PigmentModel::PigmentKmV1 {
            flags |= 2;
        }
        if options.cosmetic_surface {
            flags |= 4;
        }
        let mut uniform_bytes = Vec::with_capacity(48);
        for v in [atlas.width, atlas.height, layers.len() as u32, flags] {
            uniform_bytes.extend_from_slice(&v.to_le_bytes());
        }
        for v in [
            options.base_rgb[0],
            options.base_rgb[1],
            options.base_rgb[2],
            0.0_f32,
            options.lip_rgb[0],
            options.lip_rgb[1],
            options.lip_rgb[2],
            0.0_f32,
        ] {
            uniform_bytes.extend_from_slice(&v.to_le_bytes());
        }
        ctx.queue
            .write_buffer(&atlas.compose_uniform, 0, &uniform_bytes);

        if !layers.is_empty() {
            let mut layer_bytes = Vec::with_capacity(layers.len() * 96);
            for l in layers {
                if l.layer_index >= atlas.layer_count {
                    return Err("Indice de calque invalide dans compose_km".into());
                }
                let mut lflags = 0u32;
                if l.visible {
                    lflags |= 1;
                }
                if l.is_powder {
                    lflags |= 2;
                }
                if l.is_gloss {
                    lflags |= 4;
                }
                let offset = l.layer_index * atlas.cells_per_layer;
                for v in [offset, u32::from(l.region_code), lflags, 0u32] {
                    layer_bytes.extend_from_slice(&v.to_le_bytes());
                }
                for v in [
                    l.opacity,
                    l.profile.absorption as f32,
                    l.profile.vehicle as f32,
                    l.profile.dry_roughness as f32,
                    l.base_roughness,
                    l.specular,
                    0.0_f32,
                    0.0_f32,
                    l.tint[0],
                    l.tint[1],
                    l.tint[2],
                    0.0_f32,
                    l.optics.absorption[0] as f32,
                    l.optics.absorption[1] as f32,
                    l.optics.absorption[2] as f32,
                    0.0_f32,
                    l.optics.scattering[0] as f32,
                    l.optics.scattering[1] as f32,
                    l.optics.scattering[2] as f32,
                    0.0_f32,
                ] {
                    layer_bytes.extend_from_slice(&v.to_le_bytes());
                }
            }
            ctx.queue
                .write_buffer(&atlas.compose_layers_buffer, 0, &layer_bytes);
        }

        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-paint-compose-bg"),
            layout: &self.compose_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: atlas.scalar_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: atlas.material_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: atlas.mask_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: atlas.compose_layers_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 4,
                    resource: atlas.compose_uniform.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 5,
                    resource: BindingResource::TextureView(&atlas.color_view),
                },
                BindGroupEntry {
                    binding: 6,
                    resource: BindingResource::TextureView(&atlas.transmit_view),
                },
                BindGroupEntry {
                    binding: 7,
                    resource: BindingResource::TextureView(&atlas.surface_view),
                },
            ],
        });

        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&self.compose_pipeline);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.dispatch_workgroups(
            atlas.width.div_ceil(WORKGROUP_2D),
            atlas.height.div_ceil(WORKGROUP_2D),
            1,
        );
        Ok(())
    }

    /// Exécute la composition optique `compose_km` sur le GPU.
    pub fn compose_km(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        layers: &[ComposeLayerDesc],
        options: &ComposeOptions,
    ) -> Result<(), String> {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        self.encode_compose_km(ctx, atlas, layers, options, &mut encoder)?;
        ctx.queue.submit([encoder.finish()]);
        Ok(())
    }

    /// Exécute la réduction GPU `reduce_totals` pour un calque et ne relit que le petit buffer
    /// de partiels (32 octets par bloc de 512 cellules, zéro relecture de l'atlas complet).
    pub async fn reduce_totals(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        layer_index: u32,
    ) -> Result<ReducedTotals, String> {
        if layer_index >= atlas.layer_count {
            return Err("Indice de calque hors limites".into());
        }
        let reduce_uniform = ctx.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-paint-reduce-uniform"),
            size: 16,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let cell_offset = layer_index * atlas.cells_per_layer;
        let params = [
            atlas.cells_per_layer,
            atlas.num_reduce_blocks,
            cell_offset,
            0u32,
        ];
        ctx.queue
            .write_buffer(&reduce_uniform, 0, &u32_slice_to_bytes(&params));

        let bind_group = ctx.device.create_bind_group(&BindGroupDescriptor {
            label: Some("makeup-paint-reduce-bg"),
            layout: &self.reduce_bgl,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: atlas.scalar_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: atlas.material_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 2,
                    resource: atlas.partials_buffer.as_entire_binding(),
                },
                BindGroupEntry {
                    binding: 3,
                    resource: reduce_uniform.as_entire_binding(),
                },
            ],
        });

        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&self.reduce_pipeline);
            pass.set_bind_group(0, &bind_group, &[]);
            pass.dispatch_workgroups(atlas.num_reduce_blocks, 1, 1);
        }
        ctx.queue.submit([encoder.finish()]);

        let float_count = (atlas.num_reduce_blocks as usize) * 8;
        let partials = ctx
            .read_buffer_f32(&atlas.partials_buffer, float_count)
            .await?;

        let area = f64::from(atlas.width) * f64::from(atlas.height);
        let mut scalar = 0.0_f64;
        let mut material = MaterialTotals::default();
        for block in 0..atlas.num_reduce_blocks as usize {
            let base = block * 8;
            let s = f64::from(partials[base]);
            let p = f64::from(partials[base + 1]);
            let b = f64::from(partials[base + 2]);
            let v = f64::from(partials[base + 3]);
            let rel = f64::from(partials[base + 4]);
            let min_val = f64::from(partials[base + 5]);
            if !(s + p + b + v + rel).is_finite() || min_val < -1e-8 {
                return Err("Champ matière invalide détecté dans reduce_totals".into());
            }
            scalar += s / area;
            material.pigment += p / area;
            material.binder += b / area;
            material.vehicle += v / area;
            material.released += rel / area;
        }
        material.released = material.released.max(0.0);
        Ok(ReducedTotals {
            scalar,
            material,
            readback_bytes: atlas.reduce_readback_bytes(),
        })
    }

    /// Version synchrone de `reduce_totals` pour les tests et outils natifs.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn reduce_totals_blocking(
        &self,
        ctx: &RenderContext,
        atlas: &GpuPaintAtlas,
        layer_index: u32,
    ) -> Result<ReducedTotals, String> {
        pollster::block_on(self.reduce_totals(ctx, atlas, layer_index))
    }
}

fn storage_entry(binding: u32, read_only: bool) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility: ShaderStages::COMPUTE,
        ty: BindingType::Buffer {
            ty: BufferBindingType::Storage { read_only },
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn uniform_entry(binding: u32) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility: ShaderStages::COMPUTE,
        ty: BindingType::Buffer {
            ty: BufferBindingType::Uniform,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn storage_texture_rgba8_write(binding: u32) -> BindGroupLayoutEntry {
    BindGroupLayoutEntry {
        binding,
        visibility: ShaderStages::COMPUTE,
        ty: BindingType::StorageTexture {
            access: StorageTextureAccess::WriteOnly,
            format: TextureFormat::Rgba8Unorm,
            view_dimension: TextureViewDimension::D2,
        },
        count: None,
    }
}
