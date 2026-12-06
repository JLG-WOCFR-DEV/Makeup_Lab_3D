//! Moteur 3D `wgpu` + Compute shaders peinture WGSL + Pipelines matériaux PBR (Lots 38a & 38b)
//! + verre liquide `studio-glass-v1` (Lot 40d).
//!
//! Strictement sans `unsafe` (`#![forbid(unsafe_code)]`) et sans dépendance DOM :
//! partage les mêmes shaders WGSL sur Metal natif et sur WebGPU (`wasm32-unknown-unknown`).
#![forbid(unsafe_code)]

pub mod common;
pub mod context;
pub mod eye_pipeline;
pub mod eyelash_pipeline;
pub mod glass;
pub mod hair_pipeline;
pub mod jewelry_pipeline;
pub mod paint_pipeline;
pub mod skin_pipeline;
pub mod strand_hair;
pub mod strand_pipeline;

pub use common::StudioCameraUniform;
pub use context::{
    COLOR_TARGET_FORMAT, DEPTH_TARGET_FORMAT, DynamicRenderTarget, MSAA_SAMPLE_COUNT,
    MsaaRenderTarget, RenderContext,
};
pub use eye_pipeline::{
    EyeColorPreset, EyeMesh, EyePipeline, EyeTextures, EyeUniform, EyeVertex,
    measure_iris_luminance,
};
pub use eyelash_pipeline::{
    EyelashColorPreset, EyelashMesh, EyelashPipeline, EyelashTextures, EyelashUniform,
    EyelashVertex,
};
pub use glass::{
    GLASS_WGSL, GlassOptics, GlassPipeline, GlassShape, GlassShapeKind, GlassShapeUniform,
    GlassSpring, GlassUniform, MAX_GLASS_SHAPES, STUDIO_GLASS_MODEL, SpringAxis,
};
pub use hair_pipeline::{
    HairMesh, HairPipeline, HairTextures, HairTintPreset, HairUniform, HairVertex,
};
pub use jewelry_pipeline::{
    JewelryGemPreset, JewelryMaterialMode, JewelryMesh, JewelryMetalPreset, JewelryPipeline,
    JewelryUniform, JewelryVertex,
};
pub use paint_pipeline::{
    BrushStampParams, ComposeLayerDesc, ComposeOptions, GpuPaintAtlas, PaintPipeline, ReducedTotals,
};
pub use skin_pipeline::{
    SkinMesh, SkinPipeline, SkinRenderParams, SkinTextures, SkinVertex, ToneMappingMode,
};
pub use strand_hair::{
    HAIR_FLAG_COLOR, HAIR_FLAG_POINTS, HAIR_FLAG_SEGMENTS, HAIR_FLAG_THICKNESS,
    HAIR_FLAG_TRANSPARENCY, HAIR_HEADER_SIZE, HAIR_MAGIC, HairHeader, StrandGroom, StrandSlice,
};
pub use strand_pipeline::{
    StrandHairMesh, StrandHairPipeline, StrandHairUniform, StrandHairVertex,
    build_strand_ribbon_geometry,
};

#[cfg(all(target_arch = "wasm32", feature = "wasm"))]
mod wasm {
    use wasm_bindgen::prelude::*;

    use crate::{
        DynamicRenderTarget, EyePipeline, EyelashPipeline, GpuPaintAtlas, HairPipeline,
        JewelryPipeline, MsaaRenderTarget, PaintPipeline, RenderContext, SkinPipeline,
        StrandHairPipeline,
    };

    /// Point d'entrée WASM sans DOM : initialise WebGPU, compile les pipelines peinture, peau PBR
    /// et matériaux (cheveux cartes + mèches 3D, yeux/cornée, cils, strass/bijoux) et valide les
    /// cibles 1× et MSAA 4×.
    #[wasm_bindgen]
    pub async fn probe_webgpu_pipelines(resolution: u32) -> Result<String, String> {
        let side = resolution.clamp(64, 1024);
        let ctx = RenderContext::new_headless().await?;
        let paint = PaintPipeline::new(&ctx);
        let _skin = SkinPipeline::new(&ctx);
        let _hair = HairPipeline::new(&ctx);
        let _strands = StrandHairPipeline::new(&ctx);
        let _eye = EyePipeline::new(&ctx);
        let _lash = EyelashPipeline::new(&ctx);
        let _jewelry = JewelryPipeline::new(&ctx);
        let mask = vec![1u8; (side * side) as usize];
        let atlas = GpuPaintAtlas::new(&ctx, side, side, 1, &mask)?;
        let mut target = DynamicRenderTarget::new(&ctx.device, side, side)?;
        target.set_viewport(side / 2, side / 2)?;
        let mut msaa = MsaaRenderTarget::new(&ctx.device, side, side)?;
        msaa.set_viewport(side / 2, side / 2)?;
        let totals = paint.reduce_totals(&ctx, &atlas, 0).await?;
        Ok(format!(
            "backend={:?} cache={} allocs={}/{} msaa={}x readback_bytes={}",
            ctx.adapter_info.backend,
            ctx.supports_pipeline_cache(),
            target.allocation_count(),
            msaa.allocation_count(),
            msaa.sample_count(),
            totals.readback_bytes
        ))
    }
}
