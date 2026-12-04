//! Tests d'intégration sur vrai GPU Metal (Mac M4) — Lot 38a `crates/makeup-render`.
//!
//! Valide :
//! 1. Parité `flow` WGSL vs `makeup_core::flow::advance` CPU sur 256² et 1024² (≤ 1,2e-6) ;
//! 2. Parité `compose_km` WGSL vs `makeup_core::paint_engine::PaintAtlas::compose` CPU (≤ 1/255, objectif 0/255) ;
//! 3. Parité `deposit` / `erase` + conservation de masse + `reduce_totals` GPU vs CPU (≤ 1e-4) ;
//! 4. Rendu Peau PBR hors-écran à viewport dynamique 512² et 1024² sans réallocation,
//!    différence avant/après maquillage et mesure du temps d'image GPU Metal.
#![forbid(unsafe_code)]

use std::collections::BTreeMap;
use std::time::Instant;

use makeup_core::{
    domain::{MakeupLook, Parameters, Product},
    flow::{self, Patch},
    paint_engine::{
        FiniteBrushPlan, LayerGrid, PaintAtlas, PigmentModel, brush_transfer::SurfaceGridRef,
        film_profile, region_code, stroke_stamps,
    },
};
use makeup_render::{
    BrushStampParams, ComposeLayerDesc, ComposeOptions, DynamicRenderTarget, GpuPaintAtlas,
    PaintPipeline, RenderContext, SkinMesh, SkinPipeline, SkinRenderParams, SkinTextures,
    ToneMappingMode,
};
use serde_json::json;

fn cream_product(id: &str, tint: [f64; 3], region: &str) -> Product {
    let mut attributes = BTreeMap::new();
    attributes.insert("label".to_owned(), json!(id));
    Product {
        id: id.to_owned(),
        family: "cream".to_owned(),
        allowed_regions: vec![region.to_owned()],
        parameters: Parameters {
            viscosity: 0.35,
            adhesion: 0.72,
            grain: 0.0,
            pigment_strength: 0.85,
            spread: 0.68,
            wetness: 0.78,
            roughness: 0.34,
            specular: 0.65,
            optical_tint_linear: tint,
            seed: 41,
        },
        attributes,
    }
}

fn powder_product(id: &str, tint: [f64; 3], region: &str) -> Product {
    let mut attributes = BTreeMap::new();
    attributes.insert("label".to_owned(), json!(id));
    Product {
        id: id.to_owned(),
        family: "powder".to_owned(),
        allowed_regions: vec![region.to_owned()],
        parameters: Parameters {
            viscosity: 0.1,
            adhesion: 0.65,
            grain: 0.25,
            pigment_strength: 0.72,
            spread: 0.62,
            wetness: 0.0,
            roughness: 0.74,
            specular: 0.18,
            optical_tint_linear: tint,
            seed: 19,
        },
        attributes,
    }
}

fn gloss_product(id: &str, region: &str) -> Product {
    let mut attributes = BTreeMap::new();
    attributes.insert("label".to_owned(), json!(id));
    Product {
        id: id.to_owned(),
        family: "gloss".to_owned(),
        allowed_regions: vec![region.to_owned()],
        parameters: Parameters {
            viscosity: 0.22,
            adhesion: 0.6,
            grain: 0.0,
            pigment_strength: 0.0,
            spread: 0.85,
            wetness: 0.92,
            roughness: 0.11,
            specular: 0.95,
            optical_tint_linear: [1.0, 1.0, 1.0],
            seed: 7,
        },
        attributes,
    }
}

/// Construit un masque multi-régions aligné sur `makeup_core::paint_engine::region_code`
/// (leftCheek, rightCheek, upperLip, lowerLip, hors-zone=0).
fn build_region_mask(size: usize) -> Vec<u8> {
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
                if (0.32..0.68).contains(&u) && (0.20..0.34).contains(&v) {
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

/// Remplit un champ matière `P/B/V/W` déterministe sur une région avec forts gradients,
/// coins de masque et zones sèches/humides mélangées.
fn seed_flow_field(size: usize, mask: &[u8], region: u8, product: &Product) -> Vec<f32> {
    let prof = film_profile(product);
    let mut data = vec![0.0_f32; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            let cell = y * size + x;
            if mask[cell] != region {
                continue;
            }
            let u = (x as f64 + 0.5) / size as f64;
            let v = (y as f64 + 0.5) / size as f64;
            let d1 = ((u - 0.50).powi(2) + (v - 0.70).powi(2)).sqrt();
            let d2 = ((u - 0.36).powi(2) + (v - 0.72).powi(2)).sqrt();
            let mound = (1.0 - (d1 / 0.14).min(1.0)).powi(2) * 1.4
                + (1.0 - (d2 / 0.08).min(1.0)).powi(2) * 0.9;
            // Ajouter des bosses près du bord de la région pour tester les frontières.
            let edge_boost = if x == size / 3 || y == size * 7 / 10 {
                0.55
            } else {
                0.0
            };
            let amount = mound + edge_boost;
            if amount > 0.0 {
                let p = (amount * prof.pigment) as f32;
                let b = (amount * prof.binder) as f32;
                let veh = (amount * prof.vehicle) as f32;
                let at = cell * 4;
                data[at] = p;
                data[at + 1] = b;
                data[at + 2] = veh;
                data[at + 3] = veh;
            }
        }
    }
    data
}

fn run_flow_parity_case(
    ctx: &RenderContext,
    paint: &PaintPipeline,
    size: usize,
    steps: usize,
) -> (f32, f64) {
    let mask = build_region_mask(size);
    let region = 3u8; // upperLip
    let product = cream_product("lip-flow", [0.62, 0.12, 0.18], "upperLip");
    let coeff = flow::coefficients(&product, size);
    let patch = Patch {
        width: size,
        height: size,
        left: 0,
        top: 0,
        right: size,
        bottom: size,
        region,
    };

    let initial = seed_flow_field(size, &mask, region, &product);
    let mut cpu_data = initial.clone();
    let mut cpu_scratch = vec![0.0_f32; cpu_data.len()];
    flow::advance(&mut cpu_data, &mut cpu_scratch, &mask, patch, coeff, steps)
        .expect("flow CPU réussi");

    let atlas = GpuPaintAtlas::new(ctx, size as u32, size as u32, 1, &mask).expect("atlas GPU");
    atlas
        .upload_material(ctx, 0, &initial)
        .expect("upload_material");

    let t0 = Instant::now();
    paint
        .advance_flow(ctx, &atlas, 0, patch, coeff, steps)
        .expect("flow GPU réussi");
    ctx.wait_idle_blocking().expect("wait GPU");
    let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;

    let gpu_data = atlas
        .read_material_blocking(ctx, 0)
        .expect("read_material GPU");
    assert_eq!(cpu_data.len(), gpu_data.len());

    let mut max_diff = 0.0_f32;
    for (c, g) in cpu_data.iter().zip(&gpu_data) {
        assert!(g.is_finite(), "NaN/Inf détecté dans flow GPU");
        let diff = (c - g).abs();
        if diff > max_diff {
            max_diff = diff;
        }
    }
    (max_diff, elapsed_ms)
}

#[test]
fn parity_flow_wgsl_vs_makeup_core_256_and_1024() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    println!(
        "[Metal] adaptateur={} backend={:?} pipeline_cache={} key={:?}",
        ctx.adapter_info.name,
        ctx.adapter_info.backend,
        ctx.supports_pipeline_cache(),
        ctx.pipeline_cache_key()
    );
    let paint = PaintPipeline::new(&ctx);

    let (max_256, ms_256) = run_flow_parity_case(&ctx, &paint, 256, 12);
    let (max_1024, ms_1024) = run_flow_parity_case(&ctx, &paint, 1024, 8);
    println!(
        "[Parité flow] 256² (12 pas): max_diff={max_256:.3e} ({ms_256:.2} ms) | 1024² (8 pas): max_diff={max_1024:.3e} ({ms_1024:.2} ms)"
    );

    assert!(
        max_256 <= 1.2e-6,
        "Écart flow 256² trop élevé : {max_256:.3e} > 1.2e-6"
    );
    assert!(
        max_1024 <= 1.2e-6,
        "Écart flow 1024² trop élevé : {max_1024:.3e} > 1.2e-6"
    );
}

fn build_test_look(size: u32) -> MakeupLook {
    let blush = powder_product("blush-rose", [0.68, 0.24, 0.30], "leftCheek");
    let lip = cream_product("lip-carmin", [0.58, 0.08, 0.14], "upperLip");
    let gloss = gloss_product("lip-gloss", "upperLip");
    let look_json = json!({
        "id": "look-lot38a-parity",
        "title": "Parité Lot 38a",
        "createdAt": "2026-12-04T12:00:00.000Z",
        "schemaVersion": "0.4.0",
        "atlas": {
            "id": "mediapipe-canonical-468",
            "atlasVersion": "1.0.0",
            "topologyVersion": "468-v1",
            "width": size,
            "height": size,
            "regionMaskVersion": "p0-polygons-v1",
            "handedness": "subject"
        },
        "products": [blush, lip, gloss],
        "layers": [
            {
                "id": "layer-blush",
                "productId": "blush-rose",
                "label": "Blush joue gauche",
                "region": "leftCheek",
                "order": 0,
                "visible": true,
                "opacity": 0.90
            },
            {
                "id": "layer-lip",
                "productId": "lip-carmin",
                "label": "Rouge lèvre supérieure",
                "region": "upperLip",
                "order": 1,
                "visible": true,
                "opacity": 0.95
            },
            {
                "id": "layer-gloss",
                "productId": "lip-gloss",
                "label": "Gloss lèvre supérieure",
                "region": "upperLip",
                "order": 2,
                "visible": true,
                "opacity": 0.85
            }
        ],
        "strokes": [
            {
                "id": "s-blush",
                "layerId": "layer-blush",
                "mode": "deposit",
                "applicator": "soft-brush",
                "radiusUV": 0.11,
                "load": 0.85,
                "seed": 19,
                "material": { "model": "surface-film-v1" },
                "transfer": { "model": "finite-brush-v1", "flow": 0.7 },
                "samples": [
                    { "uv": { "u": 0.30, "v": 0.62 }, "pressure": 0.80, "angleRad": 0.0, "tMs": 0.0, "simulationTick": 0 },
                    { "uv": { "u": 0.38, "v": 0.64 }, "pressure": 0.85, "angleRad": 0.0, "tMs": 60.0, "simulationTick": 0 }
                ]
            },
            {
                "id": "s-lip",
                "layerId": "layer-lip",
                "mode": "deposit",
                "applicator": "soft-brush",
                "radiusUV": 0.08,
                "load": 0.95,
                "seed": 41,
                "material": { "model": "surface-film-v1" },
                "transfer": { "model": "finite-brush-v1", "flow": 0.7 },
                "samples": [
                    { "uv": { "u": 0.44, "v": 0.30 }, "pressure": 0.90, "angleRad": 0.0, "tMs": 100.0, "simulationTick": 0 },
                    { "uv": { "u": 0.56, "v": 0.30 }, "pressure": 0.90, "angleRad": 0.0, "tMs": 160.0, "simulationTick": 0 }
                ]
            },
            {
                "id": "s-gloss",
                "layerId": "layer-gloss",
                "mode": "deposit",
                "applicator": "soft-brush",
                "radiusUV": 0.07,
                "load": 0.75,
                "seed": 7,
                "material": { "model": "surface-film-v1" },
                "transfer": { "model": "finite-brush-v1", "flow": 0.7 },
                "samples": [
                    { "uv": { "u": 0.46, "v": 0.30 }, "pressure": 0.75, "angleRad": 0.0, "tMs": 200.0, "simulationTick": 0 },
                    { "uv": { "u": 0.54, "v": 0.30 }, "pressure": 0.75, "angleRad": 0.0, "tMs": 240.0, "simulationTick": 0 }
                ]
            }
        ],
        "checkpoints": [],
        "brushReserves": {
            "blush-rose": 0.65,
            "lip-carmin": 0.65,
            "lip-gloss": 0.65
        },
        "simulation": {
            "model": "surface-flow-v1",
            "tick": 0,
            "flowEvents": [{ "tick": 0, "enabled": false }]
        }
    });
    MakeupLook::parse(&look_json.to_string()).expect("look de test valide")
}

fn max_u8_diff(a: &[u8], b: &[u8]) -> (u8, usize) {
    assert_eq!(a.len(), b.len());
    let mut max_d = 0u8;
    let mut diff_count = 0usize;
    for (&x, &y) in a.iter().zip(b) {
        let d = x.abs_diff(y);
        if d > 0 {
            diff_count += 1;
        }
        if d > max_d {
            max_d = d;
        }
    }
    (max_d, diff_count)
}

#[test]
fn parity_compose_km_wgsl_vs_makeup_core_cpu() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let paint = PaintPipeline::new(&ctx);

    let size = 256usize;
    let mask = build_region_mask(size);
    let look = build_test_look(1024);

    // 1. Rejeu CPU de référence sur PaintAtlas (makeup-core).
    let mut cpu_atlas = PaintAtlas::new(size, mask.clone(), Vec::new()).expect("PaintAtlas CPU");
    cpu_atlas.replay(&look).expect("replay CPU");

    // 2. Téléversement des champs exacts CPU dans l'atlas GPU (3 calques) pour isoler compose_km.
    let gpu_atlas =
        GpuPaintAtlas::new(&ctx, size as u32, size as u32, 3, &mask).expect("atlas GPU");
    let mut compose_descs = Vec::new();
    for (idx, layer) in look.layers.iter().enumerate() {
        let product = look
            .products
            .iter()
            .find(|p| p.id == layer.product_id)
            .expect("produit");
        if let Some(f) = cpu_atlas.field(&layer.id) {
            gpu_atlas
                .upload_scalar(&ctx, idx as u32, f)
                .expect("upload_scalar");
        }
        if let Some(m) = cpu_atlas.material_field(&layer.id) {
            gpu_atlas
                .upload_material(&ctx, idx as u32, m)
                .expect("upload_material");
        }
        compose_descs.push(ComposeLayerDesc::from_product(
            product,
            idx as u32,
            region_code(&layer.region),
            layer.visible,
            layer.opacity as f32,
        ));
    }

    let base = [0.52, 0.34, 0.26];
    let lip = [0.48, 0.22, 0.22];

    // 2a. Mode overlay = true (`pigment-km-v1`).
    let cpu_overlay = cpu_atlas.compose(&look, base, lip, true, PigmentModel::PigmentKmV1);
    let opts_overlay = ComposeOptions {
        base_rgb: [base[0] as f32, base[1] as f32, base[2] as f32],
        lip_rgb: [lip[0] as f32, lip[1] as f32, lip[2] as f32],
        overlay: true,
        model: PigmentModel::PigmentKmV1,
        cosmetic_surface: false,
    };
    paint
        .compose_km(&ctx, &gpu_atlas, &compose_descs, &opts_overlay)
        .expect("compose_km overlay GPU");
    let gpu_color = gpu_atlas
        .read_composed_color_blocking(&ctx)
        .expect("read color");
    let gpu_transmit = gpu_atlas
        .read_composed_transmit_blocking(&ctx)
        .expect("read transmit");
    let gpu_surface = gpu_atlas
        .read_composed_surface_blocking(&ctx)
        .expect("read surface");

    let (d_col_ov, n_col_ov) = max_u8_diff(&cpu_overlay.color, &gpu_color);
    let (d_tr_ov, n_tr_ov) = max_u8_diff(&cpu_overlay.transmit, &gpu_transmit);
    let (d_sf_ov, n_sf_ov) = max_u8_diff(&cpu_overlay.surface, &gpu_surface);

    // 2b. Mode baked = false (`km_over` direct sur carnation).
    let cpu_baked = cpu_atlas.compose(&look, base, lip, false, PigmentModel::PigmentKmV1);
    let opts_baked = ComposeOptions {
        overlay: false,
        ..opts_overlay
    };
    paint
        .compose_km(&ctx, &gpu_atlas, &compose_descs, &opts_baked)
        .expect("compose_km baked GPU");
    let gpu_baked_color = gpu_atlas
        .read_composed_color_blocking(&ctx)
        .expect("read baked color");
    let (d_col_bk, n_col_bk) = max_u8_diff(&cpu_baked.color, &gpu_baked_color);

    println!(
        "[Parité compose_km] overlay color={d_col_ov}/255 ({n_col_ov} canaux) transmit={d_tr_ov}/255 ({n_tr_ov}) surface={d_sf_ov}/255 ({n_sf_ov}) | baked color={d_col_bk}/255 ({n_col_bk})"
    );

    assert!(d_col_ov <= 1, "Écart compose_km overlay color > 1/255");
    assert!(d_tr_ov <= 1, "Écart compose_km overlay transmit > 1/255");
    assert!(d_sf_ov <= 1, "Écart compose_km overlay surface > 1/255");
    assert!(d_col_bk <= 1, "Écart compose_km baked color > 1/255");
}

#[test]
fn parity_deposit_erase_mass_conservation_and_reduce_totals() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let paint = PaintPipeline::new(&ctx);

    let size = 256usize;
    let mask = build_region_mask(size);
    let product = cream_product("lip-mass", [0.60, 0.10, 0.16], "upperLip");
    let region = region_code("upperLip");

    // 1. Construction d'un look dépôt + effacement rejoué par makeup-core CPU.
    let look_json = json!({
        "id": "look-mass-parity",
        "title": "Conservation masse",
        "createdAt": "2026-12-04T12:00:00.000Z",
        "schemaVersion": "0.4.0",
        "atlas": {
            "id": "mediapipe-canonical-468",
            "atlasVersion": "1.0.0",
            "topologyVersion": "468-v1",
            "width": 1024,
            "height": 1024,
            "regionMaskVersion": "p0-polygons-v1",
            "handedness": "subject"
        },
        "products": [product],
        "layers": [{
            "id": "layer-lip",
            "productId": "lip-mass",
            "label": "Lèvre supérieure",
            "region": "upperLip",
            "order": 0,
            "visible": true,
            "opacity": 1.0
        }],
        "strokes": [
            {
                "id": "s-dep",
                "layerId": "layer-lip",
                "mode": "deposit",
                "applicator": "soft-brush",
                "radiusUV": 0.08,
                "load": 0.9,
                "seed": 41,
                "material": { "model": "surface-film-v1" },
                "transfer": { "model": "finite-brush-v1", "flow": 0.7 },
                "samples": [
                    { "uv": { "u": 0.42, "v": 0.30 }, "pressure": 0.85, "angleRad": 0.0, "tMs": 0.0, "simulationTick": 0 },
                    { "uv": { "u": 0.58, "v": 0.30 }, "pressure": 0.85, "angleRad": 0.0, "tMs": 50.0, "simulationTick": 0 }
                ]
            },
            {
                "id": "s-era",
                "layerId": "layer-lip",
                "mode": "erase",
                "applicator": "soft-brush",
                "radiusUV": 0.05,
                "load": 0.5,
                "seed": 41,
                "material": { "model": "surface-film-v1" },
                "samples": [
                    { "uv": { "u": 0.50, "v": 0.30 }, "pressure": 0.65, "angleRad": 0.0, "tMs": 80.0, "simulationTick": 0 }
                ]
            }
        ],
        "checkpoints": [],
        "brushReserves": {
            "lip-mass": 0.65
        },
        "simulation": {
            "model": "surface-flow-v1",
            "tick": 0,
            "flowEvents": [{ "tick": 0, "enabled": false }]
        }
    });
    let look = MakeupLook::parse(&look_json.to_string()).expect("look masse valide");
    let mut cpu_atlas = PaintAtlas::new(size, mask.clone(), Vec::new()).expect("atlas CPU");
    cpu_atlas.replay(&look).expect("replay CPU");
    let cpu_totals = cpu_atlas.material_totals();

    // 2. Rejeu équivalent sur GPU via `FiniteBrushPlan` + `deposit` -> `reduce_totals` -> `erase` -> `flow`.
    let gpu_atlas =
        GpuPaintAtlas::new(&ctx, size as u32, size as u32, 1, &mask).expect("atlas GPU");
    let dep_stroke = &look.strokes[0];
    let dep_stamps = stroke_stamps(&dep_stroke.samples, dep_stroke.radius_uv, None);
    let grid = LayerGrid::uniform(size, mask.clone());
    let mut plan = FiniteBrushPlan::new(dep_stroke, &look.products[0]).expect("plan finite-brush");
    let surf = [SurfaceGridRef {
        region,
        grid: &grid,
        subzones: None,
    }];
    let planned = plan
        .append(&surf, &dep_stamps, 0, dep_stamps.len())
        .expect("planification empreintes");
    for entry in &planned {
        let params = BrushStampParams::from_product(
            &look.products[0],
            0,
            region,
            [entry.stamp.uv.u as f32, entry.stamp.uv.v as f32],
            dep_stroke.radius_uv as f32,
            entry.stamp.pressure as f32,
            entry.scale as f32,
            dep_stroke.seed,
            true,
            true,
        );
        paint
            .deposit(&ctx, &gpu_atlas, &params)
            .expect("deposit GPU");
    }
    let after_deposit = paint
        .reduce_totals_blocking(&ctx, &gpu_atlas, 0)
        .expect("reduce après deposit");
    let deposited_budget = after_deposit.material.pigment
        + after_deposit.material.binder
        + after_deposit.material.vehicle
        + after_deposit.material.released;
    assert!(deposited_budget > 1e-4, "Aucun dépôt mesuré");

    // 2a. Effacement GPU (avant flow) -> comparer directement avec `cpu_totals` (qui n'a pas fait flow).
    let era_stroke = &look.strokes[1];
    let era_stamps = stroke_stamps(&era_stroke.samples, era_stroke.radius_uv, None);
    for stamp in &era_stamps {
        let params = BrushStampParams::from_product(
            &look.products[0],
            0,
            region,
            [stamp.uv.u as f32, stamp.uv.v as f32],
            era_stroke.radius_uv as f32,
            stamp.pressure as f32,
            era_stroke.load as f32,
            era_stroke.seed,
            false,
            true,
        );
        paint.erase(&ctx, &gpu_atlas, &params).expect("erase GPU");
    }
    let after_erase = paint
        .reduce_totals_blocking(&ctx, &gpu_atlas, 0)
        .expect("reduce après erase");

    let diff_p = (after_erase.material.pigment - cpu_totals.pigment).abs();
    let diff_b = (after_erase.material.binder - cpu_totals.binder).abs();
    let diff_v = (after_erase.material.vehicle - cpu_totals.vehicle).abs();
    let diff_r = (after_erase.material.released - cpu_totals.released).abs();
    let max_total_diff = diff_p.max(diff_b).max(diff_v).max(diff_r);

    // 2b. Exécuter 10 pas de `flow` (étalement + séchage) et vérifier la conservation stricte du bilan global.
    let coeff = flow::coefficients(&look.products[0], size);
    let patch = Patch {
        width: size,
        height: size,
        left: 0,
        top: 0,
        right: size,
        bottom: size,
        region,
    };
    paint
        .advance_flow(&ctx, &gpu_atlas, 0, patch, coeff, 10)
        .expect("flow GPU après erase");
    let after_flow = paint
        .reduce_totals_blocking(&ctx, &gpu_atlas, 0)
        .expect("reduce après flow");
    let flow_budget = after_flow.material.pigment
        + after_flow.material.binder
        + after_flow.material.vehicle
        + after_flow.material.released;
    let erase_budget = after_erase.material.pigment
        + after_erase.material.binder
        + after_erase.material.vehicle
        + after_erase.material.released;
    let conservation_err = (flow_budget - erase_budget).abs();
    let full_budget_err = (deposited_budget - erase_budget).abs();

    println!(
        "[Reduce & conservation] max_diff_gpu_vs_cpu={max_total_diff:.3e} | conservation_flow={conservation_err:.3e} | bilan_erase={full_budget_err:.3e} | readback={} o (atlas={} o)",
        after_flow.readback_bytes,
        size * size * 16
    );

    assert!(
        max_total_diff <= 1e-4,
        "Écart reduce_totals GPU vs CPU trop élevé : {max_total_diff:.3e} > 1e-4"
    );
    assert!(
        conservation_err <= 1e-4,
        "Conservation de masse violée sous flow : {conservation_err:.3e} > 1e-4"
    );
    // Vérifier que le véhicule a diminué (séchage) et que `released` a augmenté d'autant.
    assert!(
        after_flow.material.vehicle < after_erase.material.vehicle,
        "Le véhicule doit sécher pendant flow"
    );
    assert!(
        after_flow.material.released > after_erase.material.released,
        "La matière libérée doit compenser le séchage"
    );
    assert!(
        after_flow.readback_bytes < size * size * 4,
        "reduce_totals ne doit pas relire l'atlas complet"
    );
}

fn median(values: &mut [f64]) -> f64 {
    values.sort_by(|a, b| a.total_cmp(b));
    values[values.len() / 2]
}

#[test]
fn skin_pbr_offscreen_dynamic_viewport_and_makeup_diff() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let paint = PaintPipeline::new(&ctx);
    let skin_pipe = SkinPipeline::new(&ctx);

    let mesh = SkinMesh::create_face_dome(&ctx, 64, 64, 1.0).expect("dôme facial");
    let skin_tex = SkinTextures::create_synthetic_skin(&ctx, 256, 256).expect("textures peau");

    // Atlas peinture 512² avec maquillage prononcé (joues + lèvres).
    let atlas_size = 512usize;
    let mask = build_region_mask(atlas_size);
    let blush = powder_product("blush-pbr", [0.80, 0.14, 0.22], "leftCheek");
    let lip = cream_product("lip-pbr", [0.68, 0.04, 0.09], "upperLip");
    let gpu_atlas =
        GpuPaintAtlas::new(&ctx, atlas_size as u32, atlas_size as u32, 2, &mask).expect("atlas");

    let compose_descs = vec![
        ComposeLayerDesc::from_product(&blush, 0, region_code("leftCheek"), true, 0.95),
        ComposeLayerDesc::from_product(&lip, 1, region_code("upperLip"), true, 1.0),
    ];
    let compose_opts = ComposeOptions {
        base_rgb: [0.55, 0.36, 0.28],
        lip_rgb: [0.48, 0.22, 0.22],
        overlay: true,
        model: PigmentModel::PigmentKmV1,
        cosmetic_surface: false,
    };

    // 1. Composer un atlas vierge (avant maquillage) et allouer UNE SEULE cible 1024².
    paint
        .compose_km(&ctx, &gpu_atlas, &compose_descs, &compose_opts)
        .expect("compose vierge");
    let mut target = DynamicRenderTarget::new(&ctx.device, 1024, 1024).expect("cible 1024²");
    assert_eq!(target.allocation_count(), 1);

    // 2. Rendu AVANT maquillage en viewport dynamique 512² (sans réallocation).
    target.set_viewport(512, 512).expect("viewport 512²");
    assert_eq!(target.allocation_count(), 1);
    let params_neutral = SkinRenderParams::studio_portrait(1.0, ToneMappingMode::Neutral);
    skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_neutral);
    let before_512 = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read avant 512²");
    assert_eq!(before_512.len(), 512 * 512 * 4);

    // Vérifier que l'image n'est pas vide (pixels distincts du fond).
    let bg_r = (params_neutral.clear_color[0] * 255.0).round() as u8;
    let covered_512 = before_512
        .chunks_exact(4)
        .filter(|px| px[0].abs_diff(bg_r) > 5)
        .count();
    assert!(
        covered_512 > 40_000,
        "Surface peau rendue trop petite à 512² : {covered_512} pixels"
    );

    // 3. Déposer du maquillage sur la joue et les lèvres puis composer en KM overlay.
    for &(u, v) in &[(0.34_f32, 0.62), (0.42, 0.62), (0.38, 0.56)] {
        let p = BrushStampParams::from_product(
            &blush,
            0,
            region_code("leftCheek"),
            [u, v],
            0.14,
            0.95,
            1.4,
            19,
            false,
            true,
        );
        paint.deposit(&ctx, &gpu_atlas, &p).expect("deposit blush");
    }
    for &(u, v) in &[(0.44_f32, 0.30), (0.50, 0.30), (0.56, 0.30)] {
        let p = BrushStampParams::from_product(
            &lip,
            1,
            region_code("upperLip"),
            [u, v],
            0.09,
            0.95,
            1.6,
            41,
            false,
            true,
        );
        paint.deposit(&ctx, &gpu_atlas, &p).expect("deposit lip");
    }
    paint
        .compose_km(&ctx, &gpu_atlas, &compose_descs, &compose_opts)
        .expect("compose maquillé");

    // 4. Rendu APRÈS maquillage à 512² puis passage en 1024² sans réallocation.
    skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_neutral);
    let after_512 = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read après 512²");

    let mut changed_pixels = 0usize;
    let mut sum_rgb_diff = 0u64;
    for (a, b) in before_512.chunks_exact(4).zip(after_512.chunks_exact(4)) {
        let d = u64::from(a[0].abs_diff(b[0]))
            + u64::from(a[1].abs_diff(b[1]))
            + u64::from(a[2].abs_diff(b[2]));
        if d > 3 {
            changed_pixels += 1;
            sum_rgb_diff += d;
        }
    }
    assert!(
        changed_pixels > 5_000,
        "Différence avant/après maquillage trop faible : {changed_pixels} pixels modifiés"
    );
    let mean_rgb_diff = sum_rgb_diff as f64 / (changed_pixels as f64 * 3.0);
    assert!(
        mean_rgb_diff > 4.0,
        "Écart RGB moyen avant/après maquillage insuffisant : {mean_rgb_diff:.2}"
    );

    // 5. Passage au viewport 1024² sur la MÊME cible (allocation_count == 1) + comparaison Neutral vs AgX.
    target.set_viewport(1024, 1024).expect("viewport 1024²");
    assert_eq!(target.allocation_count(), 1);
    skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_neutral);
    let after_1024_neutral = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read 1024² Neutral");
    let params_agx = SkinRenderParams::studio_portrait(1.0, ToneMappingMode::AgX);
    skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_agx);
    let after_1024_agx = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read 1024² AgX");
    assert_eq!(after_1024_agx.len(), 1024 * 1024 * 4);
    let covered_1024 = after_1024_agx
        .chunks_exact(4)
        .filter(|px| px[0].abs_diff(bg_r) > 5)
        .count();
    assert!(
        covered_1024 > 160_000,
        "Surface peau rendue trop petite à 1024² : {covered_1024} pixels"
    );
    let (tm_max_diff, tm_diff_ch) = max_u8_diff(&after_1024_neutral, &after_1024_agx);
    assert!(
        tm_max_diff >= 3 && tm_diff_ch > 50_000,
        "Tonemapping Neutral vs AgX indiscernable : max={tm_max_diff}, canaux={tm_diff_ch}"
    );

    // 6. Mesure du temps d'image GPU sur Metal (hors readback, après 3 frames de chauffe).
    let mut bench_viewport = |w: u32, h: u32| -> f64 {
        target.set_viewport(w, h).expect("set_viewport bench");
        for _ in 0..3 {
            skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_neutral);
        }
        ctx.wait_idle_blocking().expect("sync chauffe");
        let mut samples_ms = Vec::with_capacity(11);
        for _ in 0..11 {
            let t0 = Instant::now();
            skin_pipe.render(&ctx, &target, &mesh, &skin_tex, &gpu_atlas, &params_neutral);
            ctx.wait_idle_blocking().expect("sync frame");
            samples_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        }
        median(&mut samples_ms)
    };
    let frame_512_ms = bench_viewport(512, 512);
    let frame_1024_ms = bench_viewport(1024, 1024);
    assert_eq!(target.allocation_count(), 1);

    println!(
        "[Peau PBR Metal] couverts 512²={covered_512} 1024²={covered_1024} | diff maquillage={changed_pixels} px (moy={mean_rgb_diff:.2}/255) | allocs={} | frame 512²={frame_512_ms:.3} ms · 1024²={frame_1024_ms:.3} ms",
        target.allocation_count()
    );
}
