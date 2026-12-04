//! Pont de rendu `wgpu` Metal hors-écran (`crates/makeup-render` + `crates/makeup-core`)
//! vers `gpui_kit::RenderImage` BGRA pour le viewport plein écran GPUI.

use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Instant;

use gpui_kit::RenderImage;
use makeup_core::{
    domain::{Parameters, Product},
    paint_engine::{PigmentModel, region_code},
};
use makeup_render::{
    BrushStampParams, ComposeLayerDesc, ComposeOptions, DynamicRenderTarget, GpuPaintAtlas,
    PaintPipeline, RenderContext, SkinMesh, SkinPipeline, SkinRenderParams, SkinTextures,
};
use serde_json::json;

use crate::{
    state::{BrushTool, LightingPreset, RenderSettings, StudioState},
    theme::LiquidGlassPalette,
};

/// Taille de la grille GPU de peinture (256² pour une réponse interactive immédiate).
const PAINT_ATLAS_SIDE: u32 = 256;
/// Taille maximale pré-allouée de `DynamicRenderTarget` (zéro réallocation sur redimensionnement).
const MAX_VIEWPORT_SIDE: u32 = 1024;

/// Résultat d'une passe de rendu Metal hors-écran.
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
    for pixel in bgra.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }
    let bitmap = image::RgbaImage::from_raw(width, height, bgra)
        .ok_or("Construction image::RgbaImage impossible")?;
    Ok(Arc::new(RenderImage::new(vec![image::Frame::new(bitmap)])))
}

/// Moteur de rendu Metal embarqué dans le studio Desktop GPUI.
pub struct MakeupViewportRenderer {
    ctx: RenderContext,
    paint: PaintPipeline,
    skin_pipeline: SkinPipeline,
    target: DynamicRenderTarget,
    mesh: SkinMesh,
    skin_textures: SkinTextures,
    atlas: GpuPaintAtlas,
    products: Vec<(Product, u8)>,
    mask: Vec<u8>,
    stamp_seed: u32,
}

impl MakeupViewportRenderer {
    /// Initialise Metal (`wgpu 30.0.1`), compile les shaders peinture/peau PBR et applique
    /// un look de démonstration Kubelka-Munk initial sur le dôme facial.
    pub fn new() -> Result<Self, String> {
        let ctx = RenderContext::new_headless_blocking()?;
        let paint = PaintPipeline::new(&ctx);
        let skin_pipeline = SkinPipeline::new(&ctx);
        let target = DynamicRenderTarget::new(&ctx.device, MAX_VIEWPORT_SIDE, MAX_VIEWPORT_SIDE)?;
        let mesh = SkinMesh::create_face_dome(&ctx, 64, 64, 0.92)?;
        let skin_textures = SkinTextures::create_synthetic_skin(&ctx, 256, 256)?;
        let mask = build_face_region_mask(PAINT_ATLAS_SIDE as usize);
        let products = demo_products();
        let atlas = GpuPaintAtlas::new(
            &ctx,
            PAINT_ATLAS_SIDE,
            PAINT_ATLAS_SIDE,
            products.len() as u32,
            &mask,
        )?;

        let mut renderer = Self {
            ctx,
            paint,
            skin_pipeline,
            target,
            mesh,
            skin_textures,
            atlas,
            products,
            mask,
            stamp_seed: 101,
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

    /// Réinitialise l'atlas GPU et redépose les deux touches maquillage d'ouverture (joues + lèvres).
    pub fn reset_demo_look(&mut self) -> Result<(), String> {
        self.atlas = GpuPaintAtlas::new(
            &self.ctx,
            PAINT_ATLAS_SIDE,
            PAINT_ATLAS_SIDE,
            self.products.len() as u32,
            &self.mask,
        )?;
        self.stamp_seed = 101;
        self.seed_initial_makeup()
    }

    /// Applique une empreinte pinceau / gomme à la coordonnée UV donnée (avec symétrie optionnelle).
    pub fn apply_brush_at_uv(&mut self, uv: [f32; 2], state: &StudioState) -> Result<(), String> {
        let clamped_u = uv[0].clamp(0.06, 0.94);
        let clamped_v = uv[1].clamp(0.06, 0.94);
        let code = region_at_uv(&self.mask, PAINT_ATLAS_SIDE as usize, clamped_u, clamped_v);
        if code == 0 {
            return Ok(());
        }

        let radius_uv = state.brush.radius_uv();
        let pressure = (state.brush.opacity * state.brush.reserve).clamp(0.08, 1.0);
        let is_erase = state.brush.tool == BrushTool::Erase;
        let stamp_scale = match state.brush.tool {
            BrushTool::Deposit => 0.72,
            BrushTool::Blend => 0.32,
            BrushTool::Erase => 0.65,
        };

        let mut points = vec![([clamped_u, clamped_v], code)];
        if state.brush.symmetry {
            let mirror_u = (1.0 - clamped_u).clamp(0.06, 0.94);
            let mirror_code =
                region_at_uv(&self.mask, PAINT_ATLAS_SIDE as usize, mirror_u, clamped_v);
            if mirror_code != 0 && (mirror_u - clamped_u).abs() > 0.01 {
                points.push(([mirror_u, clamped_v], mirror_code));
            }
        }

        for (pt, region) in points {
            let Some((layer_idx, (product, _))) = self
                .products
                .iter()
                .enumerate()
                .find(|(_, (_, r))| *r == region)
            else {
                continue;
            };
            self.stamp_seed = self.stamp_seed.wrapping_add(17);
            let params = BrushStampParams::from_product(
                product,
                layer_idx as u32,
                region,
                pt,
                radius_uv,
                pressure,
                stamp_scale,
                self.stamp_seed,
                true,
                true,
            );
            if is_erase {
                self.paint.erase(&self.ctx, &self.atlas, &params)?;
            } else {
                self.paint.deposit(&self.ctx, &self.atlas, &params)?;
            }
        }
        Ok(())
    }

    /// Compose le film Kubelka-Munk et rend le dôme facial PBR hors-écran à la résolution active.
    pub fn render_frame(&mut self, settings: &RenderSettings) -> Result<RenderedFrame, String> {
        let side = settings.render_resolution.clamp(256, MAX_VIEWPORT_SIDE);
        self.target.set_viewport(side, side)?;

        let compose_layers = self.build_compose_layers(settings);
        let compose_options = ComposeOptions {
            base_rgb: [0.76, 0.58, 0.48],
            lip_rgb: [0.64, 0.33, 0.32],
            overlay: true,
            model: PigmentModel::PigmentKmV1,
            cosmetic_surface: true,
        };

        let skin_params = build_skin_render_params(settings, 1.0);

        let start = Instant::now();
        self.paint
            .compose_km(&self.ctx, &self.atlas, &compose_layers, &compose_options)?;
        self.skin_pipeline.render(
            &self.ctx,
            &self.target,
            &self.mesh,
            &self.skin_textures,
            &self.atlas,
            &skin_params,
        );
        self.ctx.wait_idle_blocking()?;
        let render_ms = start.elapsed().as_secs_f64() * 1000.0;

        let rgba = self.target.read_active_rgba8_blocking(&self.ctx)?;
        let totals = self
            .paint
            .reduce_totals_blocking(&self.ctx, &self.atlas, 0)?;
        let paint_material_total = totals.scalar
            + totals.material.pigment
            + totals.material.binder
            + totals.material.vehicle;

        Ok(RenderedFrame {
            width: side,
            height: side,
            rgba,
            render_ms,
            adapter_name: self.ctx.adapter_info.name.clone(),
            backend_label: format!("{:?}", self.ctx.adapter_info.backend),
            supports_pipeline_cache: self.ctx.supports_pipeline_cache(),
            allocation_count: self.target.allocation_count(),
            paint_material_total,
        })
    }

    fn seed_initial_makeup(&mut self) -> Result<(), String> {
        // Touches d'ouverture : blush symétrique sur les deux joues + rouge satiné lèvres + gloss.
        let seeds: [(u32, [f32; 2], f32, f32, f32, u32); 5] = [
            (0, [0.33, 0.56], 0.14, 0.78, 0.75, 11),
            (1, [0.67, 0.56], 0.14, 0.78, 0.75, 23),
            (2, [0.50, 0.30], 0.10, 0.85, 0.80, 31),
            (3, [0.50, 0.25], 0.10, 0.85, 0.80, 37),
            (4, [0.50, 0.25], 0.09, 0.65, 0.70, 43),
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
        let opacities = [0.88, 0.88, 0.92, 0.92, gloss_opacity];
        self.products
            .iter()
            .enumerate()
            .map(|(idx, (product, code))| {
                ComposeLayerDesc::from_product(product, idx as u32, *code, true, opacities[idx])
            })
            .collect()
    }
}

/// Construit les `SkinRenderParams` synchronisés avec les réglages UI du studio.
#[must_use]
pub fn build_skin_render_params(settings: &RenderSettings, aspect: f32) -> SkinRenderParams {
    let mut params =
        SkinRenderParams::studio_portrait(aspect, settings.tone_mapping.to_render_mode());
    let palette = LiquidGlassPalette::for_mode(settings.surface_mode);
    params.clear_color = palette.viewport_clear_color();
    params.detail_strength = if settings.skin_details { 1.0 } else { 0.0 };
    params.sss_strength = (0.75 + settings.sebum_level * 0.55).clamp(0.4, 1.35);
    params.makeup_weight = 1.0;

    match settings.lighting {
        LightingPreset::StudioNeutral => {
            params.exposure = 1.05;
            params.key_dir = [0.45, 0.55, 0.70];
            params.key_intensity = 2.35;
            params.key_color = [1.0, 0.97, 0.94];
            params.fill_intensity = 0.95;
            params.fill_color = [0.92, 0.96, 1.0];
        }
        LightingPreset::Daylight5600K => {
            params.exposure = 1.12;
            params.key_dir = [0.30, 0.68, 0.67];
            params.key_intensity = 2.55;
            params.key_color = [0.97, 0.99, 1.0];
            params.fill_intensity = 1.15;
            params.fill_color = [0.86, 0.93, 1.0];
        }
        LightingPreset::DressingRoom3200K => {
            params.exposure = 1.08;
            params.key_dir = [0.10, 0.25, 0.96];
            params.key_intensity = 2.40;
            params.key_color = [1.0, 0.87, 0.74];
            params.fill_intensity = 1.25;
            params.fill_color = [1.0, 0.90, 0.80];
        }
        LightingPreset::EditorialHighKey => {
            params.exposure = 1.22;
            params.key_dir = [-0.25, 0.45, 0.86];
            params.key_intensity = 2.75;
            params.key_color = [1.0, 0.99, 0.98];
            params.fill_intensity = 1.45;
            params.fill_color = [0.96, 0.97, 1.0];
            params.rim_intensity = 1.55;
        }
    }

    // L'éclat du sébum renforce légèrement la lumière de contour et le brillant frontal.
    params.rim_intensity += settings.sebum_level * 0.45;

    // Mode « Miroir de loge » : éclairage frontal plus homogène façon ampoules de loge.
    if settings.dressing_mirror {
        params.fill_intensity = (params.fill_intensity + 0.45).min(2.2);
        params.exposure += 0.08;
    }

    params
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
            pigment_strength: 0.78,
            spread: 0.65,
            wetness: 0.0,
            roughness: 0.72,
            specular: 0.18,
            optical_tint_linear: [0.84, 0.30, 0.36],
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

    vec![
        (blush.clone(), region_code("leftCheek")),
        (blush, region_code("rightCheek")),
        (lip.clone(), region_code("upperLip")),
        (lip, region_code("lowerLip")),
        (gloss, region_code("lowerLip")),
    ]
}

fn build_face_region_mask(size: usize) -> Vec<u8> {
    let c_left = region_code("leftCheek");
    let c_right = region_code("rightCheek");
    let c_upper = region_code("upperLip");
    let c_lower = region_code("lowerLip");
    let mut mask = vec![0u8; size * size];
    for y in 0..size {
        for x in 0..size {
            let u = (x as f64 + 0.5) / size as f64;
            let v = 1.0 - (y as f64 + 0.5) / size as f64;
            let code = if (0.04..0.96).contains(&u) && (0.04..0.96).contains(&v) {
                if (0.34..0.66).contains(&u) && (0.20..0.34).contains(&v) {
                    if v >= 0.27 { c_upper } else { c_lower }
                } else if u < 0.50 {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::ToneMappingChoice;

    #[test]
    fn metal_offscreen_render_and_bgra_conversion_work_without_reallocation() {
        let mut renderer =
            MakeupViewportRenderer::new().expect("initialisation Metal makeup-render");
        let mut settings = RenderSettings {
            render_resolution: 512,
            ..Default::default()
        };

        let frame_512 = renderer
            .render_frame(&settings)
            .expect("rendu Metal 512x512");
        assert_eq!(frame_512.width, 512);
        assert_eq!(frame_512.height, 512);
        assert_eq!(frame_512.rgba.len(), 512 * 512 * 4);
        assert_eq!(frame_512.allocation_count, 1);
        assert!(
            frame_512.paint_material_total > 0.0,
            "matière déposée attendue > 0, mesurée : {}",
            frame_512.paint_material_total
        );

        // Vérifie la présence du dôme facial peau (pixels chauds R > G > B au-dessus du fond #06080c).
        let warm_skin_pixels = frame_512
            .rgba
            .chunks_exact(4)
            .filter(|px| px[0] > 70 && px[0] > px[1] && px[1] > px[2])
            .count();
        assert!(
            warm_skin_pixels > 50_000,
            "dôme peau attendu (>50k px), mesuré : {warm_skin_pixels}"
        );

        // Bascule de résolution et de tonemapping sans aucune réallocation de DynamicRenderTarget.
        settings.render_resolution = 768;
        settings.tone_mapping = ToneMappingChoice::Neutral;
        settings.lighting = LightingPreset::DressingRoom3200K;
        let frame_768 = renderer
            .render_frame(&settings)
            .expect("rendu Metal 768x768");
        assert_eq!(frame_768.width, 768);
        assert_eq!(frame_768.height, 768);
        assert_eq!(frame_768.allocation_count, 1);

        // Conversion RGBA -> RenderImage BGRA.
        let image = rgba_to_render_image(frame_512.width, frame_512.height, &frame_512.rgba)
            .expect("conversion RenderImage BGRA");
        assert_eq!(image.size(0).width.0, 512);
        assert_eq!(image.size(0).height.0, 512);
    }
}
