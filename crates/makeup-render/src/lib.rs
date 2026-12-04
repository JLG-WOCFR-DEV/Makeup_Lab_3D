//! Moteur 3D `wgpu` + Compute shaders peinture WGSL + Peau PBR (Lot 38a).
//!
//! Strictement sans `unsafe` (`#![forbid(unsafe_code)]`) et sans dépendance DOM :
//! partage les mêmes shaders WGSL sur Metal natif et sur WebGPU (`wasm32-unknown-unknown`).
#![forbid(unsafe_code)]

pub mod context;
pub mod paint_pipeline;
pub mod skin_pipeline;

pub use context::{COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, RenderContext};
pub use paint_pipeline::{
    BrushStampParams, ComposeLayerDesc, ComposeOptions, GpuPaintAtlas, PaintPipeline, ReducedTotals,
};
pub use skin_pipeline::{
    SkinMesh, SkinPipeline, SkinRenderParams, SkinTextures, SkinVertex, ToneMappingMode,
};

#[cfg(all(target_arch = "wasm32", feature = "wasm"))]
mod wasm {
    use wasm_bindgen::prelude::*;

    use crate::{DynamicRenderTarget, GpuPaintAtlas, PaintPipeline, RenderContext, SkinPipeline};

    /// Point d'entrée WASM sans DOM : initialise WebGPU, compile les pipelines peinture + peau
    /// PBR et valide la cible dynamique hors-écran.
    #[wasm_bindgen]
    pub async fn probe_webgpu_pipelines(resolution: u32) -> Result<String, String> {
        let side = resolution.clamp(64, 1024);
        let ctx = RenderContext::new_headless().await?;
        let paint = PaintPipeline::new(&ctx);
        let _skin = SkinPipeline::new(&ctx);
        let mask = vec![1u8; (side * side) as usize];
        let atlas = GpuPaintAtlas::new(&ctx, side, side, 1, &mask)?;
        let mut target = DynamicRenderTarget::new(&ctx.device, side, side)?;
        target.set_viewport(side / 2, side / 2)?;
        let totals = paint.reduce_totals(&ctx, &atlas, 0).await?;
        Ok(format!(
            "backend={:?} cache={} allocs={} readback_bytes={}",
            ctx.adapter_info.backend,
            ctx.supports_pipeline_cache(),
            target.allocation_count(),
            totals.readback_bytes
        ))
    }
}
