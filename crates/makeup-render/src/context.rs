//! Contexte `wgpu` headless (Metal natif & WebGPU `wasm32`), cible hors-écran à viewport
//! dynamique sans réallocation et prise en charge du cache binaire de pipelines.

use wgpu::{
    Adapter, AdapterInfo, Backends, Buffer, BufferDescriptor, BufferUsages,
    COPY_BYTES_PER_ROW_ALIGNMENT, Device, DeviceDescriptor, Extent3d, Features, Instance,
    InstanceDescriptor, Limits, MapMode, PipelineCache, PowerPreference, Queue,
    RequestAdapterOptions, TexelCopyBufferInfo, TexelCopyBufferLayout, Texture, TextureDescriptor,
    TextureDimension, TextureFormat, TextureUsages, TextureView,
};

#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;
#[cfg(not(target_arch = "wasm32"))]
use wgpu::PollType;

/// Format de couleur utilisé par les cibles hors-écran RGBA8.
pub const COLOR_TARGET_FORMAT: TextureFormat = TextureFormat::Rgba8Unorm;

/// Format du tampon de profondeur des passes de rendu 3D.
pub const DEPTH_TARGET_FORMAT: TextureFormat = TextureFormat::Depth32Float;

/// Nombre d'échantillons MSAA par défaut pour l'alpha-to-coverage (cheveux, cils).
pub const MSAA_SAMPLE_COUNT: u32 = 4;

/// Contexte GPU partagé entre les pipelines compute de peinture et le rendu Peau PBR.
pub struct RenderContext {
    pub instance: Instance,
    pub adapter: Adapter,
    pub device: Device,
    pub queue: Queue,
    pub adapter_info: AdapterInfo,
    supports_pipeline_cache: bool,
    pipeline_cache: Option<PipelineCache>,
}

impl RenderContext {
    /// Initialise un contexte `wgpu` sans fenêtre (Metal sur macOS, WebGPU sur `wasm32`).
    pub async fn new_headless() -> Result<Self, String> {
        let backends = if cfg!(target_arch = "wasm32") {
            Backends::BROWSER_WEBGPU
        } else {
            Backends::METAL | Backends::VULKAN | Backends::DX12
        };
        let instance = Instance::new(InstanceDescriptor {
            backends,
            ..InstanceDescriptor::new_without_display_handle()
        });
        let adapter = instance
            .request_adapter(&RequestAdapterOptions {
                power_preference: PowerPreference::HighPerformance,
                compatible_surface: None,
                force_fallback_adapter: false,
                ..Default::default()
            })
            .await
            .map_err(|e| format!("Adaptateur GPU introuvable : {e}"))?;
        let adapter_info = adapter.get_info();
        let adapter_features = adapter.features();
        let supports_pipeline_cache = adapter_features.contains(Features::PIPELINE_CACHE);

        let mut required_features = Features::empty();
        if supports_pipeline_cache {
            required_features |= Features::PIPELINE_CACHE;
        }
        let required_limits = Limits::default().using_resolution(adapter.limits());

        let (device, queue) = adapter
            .request_device(&DeviceDescriptor {
                label: Some("makeup-render-device"),
                required_features,
                required_limits,
                ..Default::default()
            })
            .await
            .map_err(|e| format!("Création du périphérique GPU impossible : {e}"))?;

        Ok(Self {
            instance,
            adapter,
            device,
            queue,
            adapter_info,
            supports_pipeline_cache,
            pipeline_cache: None,
        })
    }

    /// Version synchrone pour les tests et outils natifs.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn new_headless_blocking() -> Result<Self, String> {
        pollster::block_on(Self::new_headless())
    }

    /// Indique si l'adaptateur courant expose `wgpu::Features::PIPELINE_CACHE`.
    ///
    /// Note : avec `wgpu` 30.0.1 sur Metal (Apple Silicon), le pilote publié annonce
    /// actuellement `false` (Lot 36) ; le champ reste prêt dès qu'un backend Vulkan/Metal
    /// expose la capacité.
    #[must_use]
    pub fn supports_pipeline_cache(&self) -> bool {
        self.supports_pipeline_cache
    }

    /// Clé stable de cache binaire dérivée de l'adaptateur (`wgpu::util::pipeline_cache_key`).
    #[must_use]
    pub fn pipeline_cache_key(&self) -> Option<String> {
        wgpu::util::pipeline_cache_key(&self.adapter_info)
    }

    /// Associe un `wgpu::PipelineCache` créé par l'hôte (la création étant `unsafe` dans
    /// `wgpu`, l'injection conserve `#![forbid(unsafe_code)]` dans `makeup-render`).
    pub fn attach_pipeline_cache(&mut self, cache: PipelineCache) {
        self.pipeline_cache = Some(cache);
    }

    /// Retourne le cache de pipelines actif s'il est attaché.
    #[must_use]
    pub fn pipeline_cache(&self) -> Option<&PipelineCache> {
        self.pipeline_cache.as_ref()
    }

    /// Persiste atomiquement les données binaires du `PipelineCache` sur disque (natif).
    /// Retourne `Ok(true)` si des octets ont été écrits, `Ok(false)` si aucun cache n'est actif.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn save_pipeline_cache(&self, path: &Path) -> Result<bool, String> {
        let Some(cache) = &self.pipeline_cache else {
            return Ok(false);
        };
        let Some(data) = cache.get_data() else {
            return Ok(false);
        };
        if let Some(parent) = path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Création du dossier de cache impossible : {e}"))?;
        }
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, &data)
            .map_err(|e| format!("Écriture temporaire du cache impossible : {e}"))?;
        std::fs::rename(&tmp, path)
            .map_err(|e| format!("Renommage atomique du cache impossible : {e}"))?;
        Ok(true)
    }

    /// Lit `size` octets depuis un buffer GPU (`COPY_SRC`) vers la mémoire CPU.
    pub async fn read_buffer_bytes(&self, buffer: &Buffer, size: u64) -> Result<Vec<u8>, String> {
        if size == 0 {
            return Ok(Vec::new());
        }
        let staging = self.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-render-readback-buffer"),
            size,
            usage: BufferUsages::MAP_READ | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(buffer, 0, &staging, 0, size);
        self.queue.submit([encoder.finish()]);

        let (tx, rx) = futures_channel::oneshot::channel();
        staging.map_async(MapMode::Read, .., move |res| {
            let _ = tx.send(res);
        });
        #[cfg(not(target_arch = "wasm32"))]
        self.device
            .poll(PollType::wait_indefinitely())
            .map_err(|e| format!("Attente GPU échouée : {e}"))?;
        rx.await
            .map_err(|e| format!("Canal de lecture GPU rompu : {e}"))?
            .map_err(|e| format!("Mappage buffer GPU refusé : {e}"))?;

        let bytes = staging
            .get_mapped_range(..)
            .map_err(|e| format!("Lecture buffer mappé impossible : {e}"))?
            .to_vec();
        staging.unmap();
        Ok(bytes)
    }

    /// Lit un buffer de `f32` depuis le GPU (utilisé pour les tests de parité et réductions).
    pub async fn read_buffer_f32(&self, buffer: &Buffer, count: usize) -> Result<Vec<f32>, String> {
        let byte_len = (count as u64)
            .checked_mul(4)
            .ok_or("Débordement de taille lors de la lecture f32")?;
        let bytes = self.read_buffer_bytes(buffer, byte_len).await?;
        Ok(bytes_to_f32_vec(&bytes))
    }

    /// Version synchrone de `read_buffer_f32`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_buffer_f32_blocking(
        &self,
        buffer: &Buffer,
        count: usize,
    ) -> Result<Vec<f32>, String> {
        pollster::block_on(self.read_buffer_f32(buffer, count))
    }

    /// Lit un rectangle `(0, 0, width, height)` d'une texture RGBA8 (`COPY_SRC`) en gérant
    /// automatiquement l'alignement `COPY_BYTES_PER_ROW_ALIGNMENT` (256 octets).
    pub async fn read_texture_rgba8(
        &self,
        texture: &Texture,
        width: u32,
        height: u32,
    ) -> Result<Vec<u8>, String> {
        if width == 0 || height == 0 {
            return Ok(Vec::new());
        }
        let unpadded_bytes_per_row = width
            .checked_mul(4)
            .ok_or("Largeur de texture RGBA8 hors limites")?;
        let align = COPY_BYTES_PER_ROW_ALIGNMENT;
        let padded_bytes_per_row = unpadded_bytes_per_row.div_ceil(align) * align;
        let total_size = u64::from(padded_bytes_per_row) * u64::from(height);

        let staging = self.device.create_buffer(&BufferDescriptor {
            label: Some("makeup-render-readback-texture"),
            size: total_size,
            usage: BufferUsages::MAP_READ | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_buffer(
            texture.as_image_copy(),
            TexelCopyBufferInfo {
                buffer: &staging,
                layout: TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded_bytes_per_row),
                    rows_per_image: Some(height),
                },
            },
            Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
        );
        self.queue.submit([encoder.finish()]);

        let (tx, rx) = futures_channel::oneshot::channel();
        staging.map_async(MapMode::Read, .., move |res| {
            let _ = tx.send(res);
        });
        #[cfg(not(target_arch = "wasm32"))]
        self.device
            .poll(PollType::wait_indefinitely())
            .map_err(|e| format!("Attente GPU texture échouée : {e}"))?;
        rx.await
            .map_err(|e| format!("Canal lecture texture rompu : {e}"))?
            .map_err(|e| format!("Mappage lecture texture refusé : {e}"))?;

        let mapped = staging
            .get_mapped_range(..)
            .map_err(|e| format!("Lecture texture mappée impossible : {e}"))?;
        let mut out = Vec::with_capacity((unpadded_bytes_per_row * height) as usize);
        for row in 0..height as usize {
            let start = row * padded_bytes_per_row as usize;
            let end = start + unpadded_bytes_per_row as usize;
            out.extend_from_slice(&mapped[start..end]);
        }
        drop(mapped);
        staging.unmap();
        Ok(out)
    }

    /// Version synchrone de `read_texture_rgba8`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_texture_rgba8_blocking(
        &self,
        texture: &Texture,
        width: u32,
        height: u32,
    ) -> Result<Vec<u8>, String> {
        pollster::block_on(self.read_texture_rgba8(texture, width, height))
    }

    /// Attend la fin de toutes les soumissions GPU en cours (utile pour chronométrer un frame).
    #[cfg(not(target_arch = "wasm32"))]
    pub fn wait_idle_blocking(&self) -> Result<(), String> {
        self.device
            .poll(PollType::wait_indefinitely())
            .map_err(|e| format!("Synchronisation GPU échouée : {e}"))?;
        Ok(())
    }
}

/// Cible de rendu hors-écran allouée une seule fois à taille maximale (`max_width × max_height`),
/// avec changement de viewport dynamique sans aucune réallocation de texture ni de vue.
pub struct DynamicRenderTarget {
    max_width: u32,
    max_height: u32,
    active_width: u32,
    active_height: u32,
    allocation_count: u32,
    color_texture: Texture,
    color_view: TextureView,
    depth_texture: Texture,
    depth_view: TextureView,
}

impl DynamicRenderTarget {
    /// Alloue une seule fois les textures couleur (RGBA8) et profondeur (`Depth32Float`) à taille max.
    pub fn new(device: &Device, max_width: u32, max_height: u32) -> Result<Self, String> {
        if max_width == 0 || max_height == 0 {
            return Err(
                "Les dimensions maximales de cible doivent être strictement positives".into(),
            );
        }
        let size = Extent3d {
            width: max_width,
            height: max_height,
            depth_or_array_layers: 1,
        };
        let color_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-render-dynamic-color"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: COLOR_TARGET_FORMAT,
            usage: TextureUsages::RENDER_ATTACHMENT
                | TextureUsages::COPY_SRC
                | TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let color_view = color_texture.create_view(&Default::default());

        let depth_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-render-dynamic-depth"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: DEPTH_TARGET_FORMAT,
            usage: TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let depth_view = depth_texture.create_view(&Default::default());

        Ok(Self {
            max_width,
            max_height,
            active_width: max_width,
            active_height: max_height,
            allocation_count: 1,
            color_texture,
            color_view,
            depth_texture,
            depth_view,
        })
    }

    /// Redimensionne le viewport actif dans la cible pré-allouée sans réallouer aucune texture GPU.
    pub fn set_viewport(&mut self, width: u32, height: u32) -> Result<(), String> {
        if width == 0 || height == 0 || width > self.max_width || height > self.max_height {
            return Err(format!(
                "Viewport {width}×{height} hors limites de la cible {}×{}",
                self.max_width, self.max_height
            ));
        }
        self.active_width = width;
        self.active_height = height;
        Ok(())
    }

    #[must_use]
    pub fn max_dimensions(&self) -> (u32, u32) {
        (self.max_width, self.max_height)
    }

    #[must_use]
    pub fn active_dimensions(&self) -> (u32, u32) {
        (self.active_width, self.active_height)
    }

    /// Toujours égal à `1` après construction : prouve l'absence de réallocation sur redimensionnement.
    #[must_use]
    pub fn allocation_count(&self) -> u32 {
        self.allocation_count
    }

    #[must_use]
    pub fn color_texture(&self) -> &Texture {
        &self.color_texture
    }

    #[must_use]
    pub fn color_view(&self) -> &TextureView {
        &self.color_view
    }

    #[must_use]
    pub fn depth_texture(&self) -> &Texture {
        &self.depth_texture
    }

    #[must_use]
    pub fn depth_view(&self) -> &TextureView {
        &self.depth_view
    }

    /// Relit la sous-région active `(0, 0, active_width, active_height)` au format RGBA8.
    pub async fn read_active_rgba8(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8(&self.color_texture, self.active_width, self.active_height)
            .await
    }

    /// Version synchrone de `read_active_rgba8`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_active_rgba8_blocking(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8_blocking(&self.color_texture, self.active_width, self.active_height)
    }
}

/// Cible de rendu hors-écran MSAA 4× (couleur + profondeur) résolue vers une texture RGBA8 1×
/// lisible par le CPU, pré-allouée une seule fois à taille max (viewport dynamique sans réallocation).
/// Indispensable pour tester et exécuter **alpha-to-coverage** sans fenêtre (cheveux et cils).
pub struct MsaaRenderTarget {
    max_width: u32,
    max_height: u32,
    active_width: u32,
    active_height: u32,
    sample_count: u32,
    allocation_count: u32,
    msaa_color_texture: Texture,
    msaa_color_view: TextureView,
    resolve_texture: Texture,
    resolve_view: TextureView,
    msaa_depth_texture: Texture,
    msaa_depth_view: TextureView,
}

impl MsaaRenderTarget {
    /// Alloue une cible MSAA 4× (couleur + profondeur) et sa texture de résolution 1× RGBA8.
    pub fn new(device: &Device, max_width: u32, max_height: u32) -> Result<Self, String> {
        if max_width == 0 || max_height == 0 {
            return Err("Les dimensions maximales MSAA doivent être strictement positives".into());
        }
        let sample_count = MSAA_SAMPLE_COUNT;
        let size = Extent3d {
            width: max_width,
            height: max_height,
            depth_or_array_layers: 1,
        };
        let msaa_color_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-render-msaa4-color"),
            size,
            mip_level_count: 1,
            sample_count,
            dimension: TextureDimension::D2,
            format: COLOR_TARGET_FORMAT,
            usage: TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let msaa_color_view = msaa_color_texture.create_view(&Default::default());

        let resolve_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-render-msaa4-resolve"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: COLOR_TARGET_FORMAT,
            usage: TextureUsages::RENDER_ATTACHMENT
                | TextureUsages::COPY_SRC
                | TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let resolve_view = resolve_texture.create_view(&Default::default());

        let msaa_depth_texture = device.create_texture(&TextureDescriptor {
            label: Some("makeup-render-msaa4-depth"),
            size,
            mip_level_count: 1,
            sample_count,
            dimension: TextureDimension::D2,
            format: DEPTH_TARGET_FORMAT,
            usage: TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let msaa_depth_view = msaa_depth_texture.create_view(&Default::default());

        Ok(Self {
            max_width,
            max_height,
            active_width: max_width,
            active_height: max_height,
            sample_count,
            allocation_count: 1,
            msaa_color_texture,
            msaa_color_view,
            resolve_texture,
            resolve_view,
            msaa_depth_texture,
            msaa_depth_view,
        })
    }

    /// Redimensionne le viewport actif dans la cible MSAA pré-allouée sans réallocation.
    pub fn set_viewport(&mut self, width: u32, height: u32) -> Result<(), String> {
        if width == 0 || height == 0 || width > self.max_width || height > self.max_height {
            return Err(format!(
                "Viewport MSAA {width}×{height} hors limites de la cible {}×{}",
                self.max_width, self.max_height
            ));
        }
        self.active_width = width;
        self.active_height = height;
        Ok(())
    }

    #[must_use]
    pub fn max_dimensions(&self) -> (u32, u32) {
        (self.max_width, self.max_height)
    }

    #[must_use]
    pub fn active_dimensions(&self) -> (u32, u32) {
        (self.active_width, self.active_height)
    }

    #[must_use]
    pub fn sample_count(&self) -> u32 {
        self.sample_count
    }

    #[must_use]
    pub fn allocation_count(&self) -> u32 {
        self.allocation_count
    }

    #[must_use]
    pub fn msaa_color_texture(&self) -> &Texture {
        &self.msaa_color_texture
    }

    #[must_use]
    pub fn msaa_color_view(&self) -> &TextureView {
        &self.msaa_color_view
    }

    #[must_use]
    pub fn resolve_texture(&self) -> &Texture {
        &self.resolve_texture
    }

    #[must_use]
    pub fn resolve_view(&self) -> &TextureView {
        &self.resolve_view
    }

    #[must_use]
    pub fn msaa_depth_texture(&self) -> &Texture {
        &self.msaa_depth_texture
    }

    #[must_use]
    pub fn msaa_depth_view(&self) -> &TextureView {
        &self.msaa_depth_view
    }

    /// Relit la sous-région active `(0, 0, active_width, active_height)` résolue en RGBA8.
    pub async fn read_active_rgba8(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8(&self.resolve_texture, self.active_width, self.active_height)
            .await
    }

    /// Version synchrone de `read_active_rgba8`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read_active_rgba8_blocking(&self, ctx: &RenderContext) -> Result<Vec<u8>, String> {
        ctx.read_texture_rgba8_blocking(
            &self.resolve_texture,
            self.active_width,
            self.active_height,
        )
    }
}

/// Convertit un slice de `f32` en octets little-endian sans aucun `unsafe`.
#[must_use]
pub(crate) fn f32_slice_to_bytes(values: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(values.len() * 4);
    for &v in values {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// Convertit un slice de `u32` en octets little-endian sans aucun `unsafe`.
#[must_use]
pub(crate) fn u32_slice_to_bytes(values: &[u32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(values.len() * 4);
    for &v in values {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// Convertit des octets little-endian en `Vec<f32>` sans aucun `unsafe`.
#[must_use]
pub(crate) fn bytes_to_f32_vec(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}
