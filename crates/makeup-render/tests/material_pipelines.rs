//! Tests unitaires WGSL/uniformes et qualifications réelles sur Apple M4 Metal hors-écran
//! pour les 4 pipelines matériaux du Lot 38b (`crates/makeup-render`) :
//! 1. Cheveux Kajiya-Kay / Marschner + alpha-to-coverage MSAA 4× (`HairPipeline`) ;
//! 2. Yeux & Cornée + hétérochromie gauche (`+X`) vs droite (`-X`) + ménisque (`EyePipeline`) ;
//! 3. Cils natifs vs teintés (`EyelashPipeline`) ;
//! 4. Strass / Gemme vs Métal PBR (`JewelryPipeline`).
#![forbid(unsafe_code)]

use std::time::Instant;

use makeup_render::{
    DynamicRenderTarget, EyeColorPreset, EyeMesh, EyePipeline, EyeTextures, EyeUniform, EyeVertex,
    EyelashColorPreset, EyelashMesh, EyelashPipeline, EyelashTextures, EyelashUniform,
    EyelashVertex, HairMesh, HairPipeline, HairTextures, HairTintPreset, HairUniform, HairVertex,
    JewelryGemPreset, JewelryMaterialMode, JewelryMesh, JewelryMetalPreset, JewelryPipeline,
    JewelryUniform, JewelryVertex, MSAA_SAMPLE_COUNT, MsaaRenderTarget, RenderContext,
    StudioCameraUniform, ToneMappingMode,
};

const CLEAR_DARK: [f64; 4] = [0.05, 0.05, 0.06, 1.0];

fn median(values: &mut [f64]) -> f64 {
    values.sort_by(|a, b| a.total_cmp(b));
    values[values.len() / 2]
}

fn count_non_background(rgba: &[u8], clear: [f64; 4], threshold: u8) -> usize {
    let bg = [
        (clear[0] * 255.0).round() as u8,
        (clear[1] * 255.0).round() as u8,
        (clear[2] * 255.0).round() as u8,
    ];
    rgba.chunks_exact(4)
        .filter(|px| {
            px[0].abs_diff(bg[0]) > threshold
                || px[1].abs_diff(bg[1]) > threshold
                || px[2].abs_diff(bg[2]) > threshold
        })
        .count()
}

fn diff_rgb_stats(a: &[u8], b: &[u8], pixel_thresh: u64) -> (usize, f64, u8) {
    assert_eq!(a.len(), b.len());
    let mut changed = 0usize;
    let mut sum_diff = 0u64;
    let mut max_chan = 0u8;
    for (pa, pb) in a.chunks_exact(4).zip(b.chunks_exact(4)) {
        let dr = pa[0].abs_diff(pb[0]);
        let dg = pa[1].abs_diff(pb[1]);
        let db = pa[2].abs_diff(pb[2]);
        let max_c = dr.max(dg).max(db);
        if max_c > max_chan {
            max_chan = max_c;
        }
        let s = u64::from(dr) + u64::from(dg) + u64::from(db);
        if s > pixel_thresh {
            changed += 1;
            sum_diff += s;
        }
    }
    let mean = if changed > 0 {
        sum_diff as f64 / (changed as f64 * 3.0)
    } else {
        0.0
    };
    (changed, mean, max_chan)
}

#[test]
fn unit_uniform_layouts_pod_alignment_and_presets() {
    // Vérifie les tailles exactes multiples de 16 octets (contrainte std140 / WGSL uniform)
    // et la sérialisation sans copie `bytemuck::Pod`.
    assert_eq!(core::mem::size_of::<StudioCameraUniform>(), 272);
    assert_eq!(HairUniform::SIZE_BYTES, 352);
    assert_eq!(HairUniform::SIZE_BYTES % 16, 0);
    assert_eq!(EyeUniform::SIZE_BYTES, 384);
    assert_eq!(EyeUniform::SIZE_BYTES % 16, 0);
    assert_eq!(EyelashUniform::SIZE_BYTES, 352);
    assert_eq!(EyelashUniform::SIZE_BYTES % 16, 0);
    assert_eq!(JewelryUniform::SIZE_BYTES, 320);
    assert_eq!(JewelryUniform::SIZE_BYTES % 16, 0);

    // Vérifie les strides des sommets (≤ 8 attributs WebGPU).
    assert_eq!(
        core::mem::size_of::<HairVertex>() as u64,
        HairVertex::STRIDE
    );
    assert_eq!(core::mem::size_of::<EyeVertex>() as u64, EyeVertex::STRIDE);
    assert_eq!(
        core::mem::size_of::<EyelashVertex>() as u64,
        EyelashVertex::STRIDE
    );
    assert_eq!(
        core::mem::size_of::<JewelryVertex>() as u64,
        JewelryVertex::STRIDE
    );

    let hair_u = HairUniform::studio_default(1.0, HairTintPreset::Auburn, ToneMappingMode::Neutral);
    assert_eq!(hair_u.as_bytes().len(), HairUniform::SIZE_BYTES);
    assert!((hair_u.melanin_params[0] - 0.30).abs() < 1e-6);
    assert!((hair_u.melanin_params[1] - 1.40).abs() < 1e-6);
    assert!((hair_u.coverage_params[0] - 1.0).abs() < 1e-6);

    let eye_u = EyeUniform::studio_default(
        1.0,
        EyeColorPreset::Blue,
        EyeColorPreset::Green,
        0.08,
        ToneMappingMode::Neutral,
    );
    assert_eq!(eye_u.as_bytes().len(), EyeUniform::SIZE_BYTES);
    assert_ne!(eye_u.left_iris_tint, eye_u.right_iris_tint);
    assert!((eye_u.cornea_params[2] - 1.376).abs() < 1e-6);
    assert!((eye_u.cornea_params[3] - 1.336).abs() < 1e-6);

    let lash_u = EyelashUniform::studio_default(
        1.0,
        EyelashColorPreset::Blue,
        EyelashColorPreset::Native,
        0.9,
        ToneMappingMode::AgX,
    );
    assert_eq!(lash_u.as_bytes().len(), EyelashUniform::SIZE_BYTES);
    assert!((lash_u.upper_tint[3] - 0.9).abs() < 1e-6);
    assert_eq!(lash_u.lower_tint[3], 0.0);

    let metal_u = JewelryUniform::metal(1.0, JewelryMetalPreset::Gold, ToneMappingMode::Neutral);
    let gem_u = JewelryUniform::gem(
        1.0,
        JewelryGemPreset::DiamondStrass,
        ToneMappingMode::Neutral,
    );
    assert_eq!(metal_u.mode(), JewelryMaterialMode::Metal);
    assert_eq!(gem_u.mode(), JewelryMaterialMode::Gem);
    assert!(gem_u.pbr_params[2] > 2.0);
    assert!(gem_u.pbr_params[3] > 0.04);
}

#[test]
fn metal_hair_kajiya_kay_alpha_to_coverage_and_tint() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let pipe = HairPipeline::new(&ctx);
    let mesh = HairMesh::create_hair_cards(&ctx, 14, 24).expect("maillage cheveux");
    let tex = HairTextures::create_synthetic_cards(&ctx, 256, 256).expect("textures cheveux");

    // 1. Cible MSAA 4× allouée une seule fois à 512² avec alpha-to-coverage actif.
    let mut msaa = MsaaRenderTarget::new(&ctx.device, 512, 512).expect("cible MSAA 4×");
    assert_eq!(msaa.sample_count(), MSAA_SAMPLE_COUNT);
    assert_eq!(msaa.allocation_count(), 1);
    msaa.set_viewport(512, 512).expect("viewport 512²");
    assert_eq!(msaa.allocation_count(), 1);

    let clear_bright = [0.88, 0.88, 0.90, 1.0];
    let uniform_brown =
        HairUniform::studio_default(1.0, HairTintPreset::Brown, ToneMappingMode::Neutral);
    pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &uniform_brown, clear_bright);
    let rgba_msaa = msaa.read_active_rgba8_blocking(&ctx).expect("read MSAA");

    let covered_msaa = count_non_background(&rgba_msaa, clear_bright, 8);
    assert!(
        covered_msaa > 25_000,
        "Surface cheveux MSAA trop petite : {covered_msaa} px"
    );

    // 2. Comparaison avec rendu 1× (alpha-test binaire sans MSAA) :
    // l'alpha-to-coverage produit des bords adoucis (pixels intermédiaires entre fibre et fond clair).
    let target_1x = DynamicRenderTarget::new(&ctx.device, 512, 512).expect("cible 1×");
    pipe.render_1x(&ctx, &target_1x, &mesh, &tex, &uniform_brown, clear_bright);
    let rgba_1x = target_1x.read_active_rgba8_blocking(&ctx).expect("read 1×");

    let (a2c_diff_px, a2c_mean_diff, a2c_max) = diff_rgb_stats(&rgba_msaa, &rgba_1x, 6);
    assert!(
        a2c_diff_px > 2_000,
        "Alpha-to-coverage MSAA 4× devrait lisser les bords vs 1× : seulement {a2c_diff_px} px modifiés"
    );

    // Vérifier qu'il existe bien des niveaux partiels (couverture MSAA 1/4, 2/4, 3/4) sur les bords.
    let mut uniform_partial = uniform_brown;
    // Construire une carte plate plein écran de couverture uniforme 0.5 pour vérifier alpha-to-coverage pur.
    let quad_verts = [
        HairVertex {
            position: [-0.8, -0.8, 0.0],
            normal: [0.0, 0.0, 1.0],
            tangent: [1.0, 0.0, 0.0, 1.0],
            uv: [0.0, 1.0],
        },
        HairVertex {
            position: [0.8, -0.8, 0.0],
            normal: [0.0, 0.0, 1.0],
            tangent: [1.0, 0.0, 0.0, 1.0],
            uv: [1.0, 1.0],
        },
        HairVertex {
            position: [0.8, 0.8, 0.0],
            normal: [0.0, 0.0, 1.0],
            tangent: [1.0, 0.0, 0.0, 1.0],
            uv: [1.0, 0.0],
        },
        HairVertex {
            position: [-0.8, 0.8, 0.0],
            normal: [0.0, 0.0, 1.0],
            tangent: [1.0, 0.0, 0.0, 1.0],
            uv: [0.0, 0.0],
        },
    ];
    let quad_mesh = HairMesh::new(&ctx, &quad_verts, &[0, 1, 2, 0, 2, 3]).expect("quad");
    let mut half_attr = vec![0u8; 16 * 16 * 4];
    let mut flat_tang = vec![0u8; 16 * 16 * 4];
    for i in 0..(16 * 16) {
        // Couverture = 0.50 (128/255), profondeur = 1.0, variation = 0.5
        half_attr[i * 4..i * 4 + 4].copy_from_slice(&[128, 255, 128, 255]);
        // Tangente verticale, A = 0.8 (hors fondu racine)
        flat_tang[i * 4..i * 4 + 4].copy_from_slice(&[128, 0, 128, 204]);
    }
    let half_tex =
        HairTextures::from_rgba8(&ctx, 16, 16, &half_attr, &flat_tang).expect("half_tex");
    uniform_partial.cuticle_params[2] = 0.0; // Désactive fondu racine pour isoler 50 % exact
    pipe.render_msaa(
        &ctx,
        &msaa,
        &quad_mesh,
        &half_tex,
        &uniform_partial,
        [1.0, 1.0, 1.0, 1.0],
    );
    let half_msaa = msaa
        .read_active_rgba8_blocking(&ctx)
        .expect("read half msaa");
    pipe.render_1x(
        &ctx,
        &target_1x,
        &quad_mesh,
        &half_tex,
        &uniform_partial,
        [1.0, 1.0, 1.0, 1.0],
    );
    let half_1x = target_1x
        .read_active_rgba8_blocking(&ctx)
        .expect("read half 1x");
    let center = (256 * 512 + 256) * 4;
    let luma_msaa = f32::from(half_msaa[center]);
    let luma_1x = f32::from(half_1x[center]);
    assert!(
        luma_msaa > luma_1x + 30.0 && luma_msaa < 245.0,
        "Alpha-to-coverage doit mélanger ~50 % du fond blanc au centre : msaa={luma_msaa} vs 1x={luma_1x}"
    );

    // 3. Différence mélanine Brun vs Blond (vérification lobes R/TRT/TT et absorption σa).
    let uniform_blond =
        HairUniform::studio_default(1.0, HairTintPreset::Blond, ToneMappingMode::Neutral);
    pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &uniform_blond, CLEAR_DARK);
    let rgba_blond = msaa.read_active_rgba8_blocking(&ctx).expect("read blond");
    pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &uniform_brown, CLEAR_DARK);
    let rgba_brown = msaa.read_active_rgba8_blocking(&ctx).expect("read brown");
    let (tint_changed, tint_mean, _) = diff_rgb_stats(&rgba_brown, &rgba_blond, 6);
    assert!(
        tint_changed > 20_000 && tint_mean > 15.0,
        "Différence Brun vs Blond insuffisante : {tint_changed} px, mean={tint_mean:.2}"
    );

    // 4. Mesure temps médian GPU Metal (11 images après 3 chauffes, 512² MSAA 4×).
    for _ in 0..3 {
        pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &uniform_brown, CLEAR_DARK);
    }
    ctx.wait_idle_blocking().expect("warmup hair");
    let mut times = Vec::with_capacity(11);
    for _ in 0..11 {
        let t0 = Instant::now();
        pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &uniform_brown, CLEAR_DARK);
        ctx.wait_idle_blocking().expect("frame hair");
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    let med_ms = median(&mut times);
    println!(
        "[Metal Cheveux Kajiya-Kay MSAA4× A2C] 512²: covered={covered_msaa} px | a2c_vs_1x={a2c_diff_px} px (mean={a2c_mean_diff:.2}, max={a2c_max}) | half_cov_center_R: msaa={luma_msaa:.0} vs 1x={luma_1x:.0} | brun_vs_blond={tint_changed} px (mean={tint_mean:.2}) | median={med_ms:.3} ms"
    );
}

#[test]
fn metal_eye_cornea_heterochromia_and_meniscus() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let pipe = EyePipeline::new(&ctx);
    let mesh = EyeMesh::create_eye_pair(&ctx, 48, 32, 0.34, 0.92).expect("paire d'yeux");
    let tex = EyeTextures::create_synthetic_eye(&ctx, 256).expect("texture œil");

    let target = DynamicRenderTarget::new(&ctx.device, 512, 512).expect("cible 512²");

    // 1. Rendu hétérochromie : œil gauche (+X, côté droit de l'image vue de face) = Bleu saturé,
    //    œil droit (-X, côté gauche de l'image vue de face) = Ambre/Vert chaud.
    let mut u_hetero = EyeUniform::studio_default(
        1.0,
        EyeColorPreset::Blue,
        EyeColorPreset::Green,
        tex.mean_iris_luminance(),
        ToneMappingMode::Neutral,
    );
    // Accentuer les deux teintes pour une vérification chromatique gauche vs droite indiscutable.
    u_hetero.set_heterochromia_linear([0.12, 0.36, 0.85, 1.0], [0.16, 0.68, 0.20, 1.0]);
    pipe.render(&ctx, &target, &mesh, &tex, &u_hetero, CLEAR_DARK);
    let rgba_hetero = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read hetero");

    let covered = count_non_background(&rgba_hetero, CLEAR_DARK, 8);
    assert!(
        covered > 25_000,
        "Surface yeux rendue trop petite : {covered} px"
    );

    // Comparer la moitié droite de l'image (X > 0 = œil gauche anatomique, bleu) vs
    // la moitié gauche de l'image (X < 0 = œil droit anatomique, vert) sur la zone d'iris.
    let mut right_half_b_minus_g = 0i64;
    let mut left_half_g_minus_b = 0i64;
    let mut right_iris_px = 0usize;
    let mut left_iris_px = 0usize;
    for y in 180..332 {
        for x in 0..512 {
            let idx = (y * 512 + x) * 4;
            let (r, g, b) = (
                i64::from(rgba_hetero[idx]),
                i64::from(rgba_hetero[idx + 1]),
                i64::from(rgba_hetero[idx + 2]),
            );
            // Ignorer fond sombre et sclère quasi blanche (saturation faible).
            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            if max_c - min_c < 20 || max_c < 30 {
                continue;
            }
            if x >= 256 {
                right_half_b_minus_g += b - g;
                right_iris_px += 1;
            } else {
                left_half_g_minus_b += g - b;
                left_iris_px += 1;
            }
        }
    }
    assert!(
        right_iris_px > 500 && left_iris_px > 500,
        "Zones d'iris colorées insuffisantes : left_img={left_iris_px}, right_img={right_iris_px}"
    );
    let mean_left_eye_blue = right_half_b_minus_g as f64 / right_iris_px as f64;
    let mean_right_eye_green = left_half_g_minus_b as f64 / left_iris_px as f64;
    assert!(
        mean_left_eye_blue > 25.0,
        "L'œil gauche (+X) doit être nettement bleu (B - G = {mean_left_eye_blue:.2})"
    );
    assert!(
        mean_right_eye_green > 25.0,
        "L'œil droit (-X) doit être nettement vert (G - B = {mean_right_eye_green:.2})"
    );

    // 2. Comparaison avec un rendu symétrique (les deux yeux bleus) : seul l'œil droit (-X) doit changer.
    let mut u_sym = u_hetero;
    u_sym.set_heterochromia_linear([0.12, 0.36, 0.85, 1.0], [0.12, 0.36, 0.85, 1.0]);
    pipe.render(&ctx, &target, &mesh, &tex, &u_sym, CLEAR_DARK);
    let rgba_sym = target.read_active_rgba8_blocking(&ctx).expect("read sym");
    let (het_changed, het_mean, _) = diff_rgb_stats(&rgba_hetero, &rgba_sym, 6);
    assert!(
        het_changed > 2_000 && het_mean > 15.0,
        "Différence hétérochromie vs symétrique insuffisante : {het_changed} px, mean={het_mean:.2}"
    );

    // 3. Vérification de la bande de ménisque lacrymal en bord inférieur (ménisque actif vs désactivé).
    let mut u_no_meniscus = u_hetero;
    u_no_meniscus.set_meniscus_strength(0.0);
    pipe.render(&ctx, &target, &mesh, &tex, &u_no_meniscus, CLEAR_DARK);
    let rgba_no_meniscus = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read no meniscus");
    let (meniscus_changed, meniscus_mean, meniscus_max) =
        diff_rgb_stats(&rgba_hetero, &rgba_no_meniscus, 2);
    assert!(
        meniscus_changed > 200 && meniscus_max >= 5,
        "Effet du ménisque lacrymal trop faible : {meniscus_changed} px, max={meniscus_max}"
    );

    // 4. Mesure temps médian GPU Metal (11 images après 3 chauffes, 512²).
    for _ in 0..3 {
        pipe.render(&ctx, &target, &mesh, &tex, &u_hetero, CLEAR_DARK);
    }
    ctx.wait_idle_blocking().expect("warmup eye");
    let mut times = Vec::with_capacity(11);
    for _ in 0..11 {
        let t0 = Instant::now();
        pipe.render(&ctx, &target, &mesh, &tex, &u_hetero, CLEAR_DARK);
        ctx.wait_idle_blocking().expect("frame eye");
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    let med_ms = median(&mut times);
    println!(
        "[Metal Yeux & Cornée] 512²: covered={covered} px | hetero_left(+X)_B-G={mean_left_eye_blue:.1} hetero_right(-X)_G-B={mean_right_eye_green:.1} | hetero_vs_sym={het_changed} px (mean={het_mean:.2}) | meniscus={meniscus_changed} px (mean={meniscus_mean:.2}, max={meniscus_max}) | median={med_ms:.3} ms"
    );
}

#[test]
fn metal_eyelashes_native_vs_tinted() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let pipe = EyelashPipeline::new(&ctx);
    let mesh = EyelashMesh::create_lash_fan(&ctx, 26, 18).expect("éventail cils");
    let tex = EyelashTextures::create_synthetic_lashes(&ctx, 128, 128).expect("atlas cils");

    let target = DynamicRenderTarget::new(&ctx.device, 512, 512).expect("cible 512²");
    let msaa = MsaaRenderTarget::new(&ctx.device, 512, 512).expect("cible MSAA 4×");

    // 1. Rendu cils natifs (brun-noir).
    let u_native = EyelashUniform::studio_default(
        1.0,
        EyelashColorPreset::Native,
        EyelashColorPreset::Native,
        0.0,
        ToneMappingMode::Neutral,
    );
    pipe.render(&ctx, &target, &mesh, &tex, &u_native, CLEAR_DARK);
    let rgba_native = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read native");
    let covered = count_non_background(&rgba_native, CLEAR_DARK, 4);
    assert!(covered > 15_000, "Surface cils trop petite : {covered} px");

    // 2. Rendu cils teintés (bleu intense sur rangée supérieure, prune sur rangée inférieure).
    let u_tinted = EyelashUniform::studio_default(
        1.0,
        EyelashColorPreset::Blue,
        EyelashColorPreset::Plum,
        1.0,
        ToneMappingMode::Neutral,
    );
    pipe.render(&ctx, &target, &mesh, &tex, &u_tinted, CLEAR_DARK);
    let rgba_tinted = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read tinted");

    let (diff_px, diff_mean, diff_max) = diff_rgb_stats(&rgba_native, &rgba_tinted, 4);
    assert!(
        diff_px > 12_000 && diff_mean > 12.0,
        "Différence cils natifs vs teintés insuffisante : {diff_px} px, mean={diff_mean:.2}, max={diff_max}"
    );

    // 3. Vérifier également le mode MSAA 4× alpha-to-coverage pour les cils.
    pipe.render_msaa(&ctx, &msaa, &mesh, &tex, &u_tinted, CLEAR_DARK);
    let rgba_msaa = msaa
        .read_active_rgba8_blocking(&ctx)
        .expect("read lash msaa");
    let covered_msaa = count_non_background(&rgba_msaa, CLEAR_DARK, 4);
    assert!(
        covered_msaa > 15_000,
        "Surface cils MSAA trop petite : {covered_msaa} px"
    );

    // 4. Mesure temps médian GPU Metal (11 images après 3 chauffes, 512²).
    for _ in 0..3 {
        pipe.render(&ctx, &target, &mesh, &tex, &u_tinted, CLEAR_DARK);
    }
    ctx.wait_idle_blocking().expect("warmup lash");
    let mut times = Vec::with_capacity(11);
    for _ in 0..11 {
        let t0 = Instant::now();
        pipe.render(&ctx, &target, &mesh, &tex, &u_tinted, CLEAR_DARK);
        ctx.wait_idle_blocking().expect("frame lash");
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    let med_ms = median(&mut times);
    println!(
        "[Metal Cils] 512²: covered={covered} px (msaa={covered_msaa} px) | native_vs_tinted={diff_px} px (mean={diff_mean:.2}, max={diff_max}) | median={med_ms:.3} ms"
    );
}

#[test]
fn metal_jewelry_metal_vs_gem_dispersion() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let pipe = JewelryPipeline::new(&ctx);
    let gem_mesh = JewelryMesh::create_faceted_gem(&ctx, 0.56, 16).expect("strass facetté");
    let torus_mesh = JewelryMesh::create_metal_torus(&ctx, 0.48, 0.14, 24, 48).expect("tore métal");

    let target = DynamicRenderTarget::new(&ctx.device, 512, 512).expect("cible 512²");

    // 1. Rendu en mode Métal PBR (Or jaune) sur la géométrie facettée et sur le tore.
    let u_gold = JewelryUniform::metal(1.0, JewelryMetalPreset::Gold, ToneMappingMode::Neutral);
    pipe.render(&ctx, &target, &gem_mesh, &u_gold, CLEAR_DARK);
    let rgba_gold_on_gem = target.read_active_rgba8_blocking(&ctx).expect("read gold");
    let covered_gem = count_non_background(&rgba_gold_on_gem, CLEAR_DARK, 8);
    assert!(
        covered_gem > 20_000,
        "Surface bijou facetté trop petite : {covered_gem} px"
    );

    // 2. Rendu en mode Gemme / Strass diamant sur la même géométrie facettée.
    let u_strass = JewelryUniform::gem(
        1.0,
        JewelryGemPreset::DiamondStrass,
        ToneMappingMode::Neutral,
    );
    pipe.render(&ctx, &target, &gem_mesh, &u_strass, CLEAR_DARK);
    let rgba_strass = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read strass");

    let (diff_px, diff_mean, diff_max) = diff_rgb_stats(&rgba_gold_on_gem, &rgba_strass, 6);
    assert!(
        diff_px > 18_000 && diff_mean > 15.0,
        "Différence Métal Or vs Strass Diamant insuffisante : {diff_px} px, mean={diff_mean:.2}"
    );

    // 3. Vérification de la dispersion chromatique RGB sur les facettes rasantes du strass
    //    (dispersion = 0.065 vs dispersion = 0.0 sur une pierre incolore).
    let mut u_strass_no_disp = u_strass;
    u_strass_no_disp.pbr_params[3] = 0.0;
    pipe.render(&ctx, &target, &gem_mesh, &u_strass_no_disp, CLEAR_DARK);
    let rgba_no_disp = target
        .read_active_rgba8_blocking(&ctx)
        .expect("read strass sans dispersion");
    let (disp_px, disp_mean, disp_max) = diff_rgb_stats(&rgba_strass, &rgba_no_disp, 2);
    assert!(
        disp_px > 1_000 && disp_max >= 4,
        "Dispersion chromatique RGB du strass trop faible : {disp_px} px, max={disp_max}"
    );

    // 4. Vérification des presets métalliques Or jaune vs Argent vs Or rose sur le tore.
    let u_silver = JewelryUniform::metal(1.0, JewelryMetalPreset::Silver, ToneMappingMode::Neutral);
    let u_rose = JewelryUniform::metal(1.0, JewelryMetalPreset::RoseGold, ToneMappingMode::Neutral);
    pipe.render(&ctx, &target, &torus_mesh, &u_gold, CLEAR_DARK);
    let torus_gold = target.read_active_rgba8_blocking(&ctx).expect("torus gold");
    pipe.render(&ctx, &target, &torus_mesh, &u_silver, CLEAR_DARK);
    let torus_silver = target
        .read_active_rgba8_blocking(&ctx)
        .expect("torus silver");
    pipe.render(&ctx, &target, &torus_mesh, &u_rose, CLEAR_DARK);
    let torus_rose = target.read_active_rgba8_blocking(&ctx).expect("torus rose");
    let (gs_px, _, _) = diff_rgb_stats(&torus_gold, &torus_silver, 6);
    let (gr_px, _, _) = diff_rgb_stats(&torus_gold, &torus_rose, 4);
    assert!(
        gs_px > 10_000 && gr_px > 8_000,
        "Différence entre métaux insuffisante : or_vs_argent={gs_px} px, or_vs_rose={gr_px} px"
    );

    // 5. Mesure temps médian GPU Metal (11 images après 3 chauffes, 512²).
    for _ in 0..3 {
        pipe.render(&ctx, &target, &gem_mesh, &u_strass, CLEAR_DARK);
    }
    ctx.wait_idle_blocking().expect("warmup jewelry");
    let mut times = Vec::with_capacity(11);
    for _ in 0..11 {
        let t0 = Instant::now();
        pipe.render(&ctx, &target, &gem_mesh, &u_strass, CLEAR_DARK);
        ctx.wait_idle_blocking().expect("frame jewelry");
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    let med_ms = median(&mut times);
    println!(
        "[Metal Strass & Bijoux] 512²: covered={covered_gem} px | metal_vs_strass={diff_px} px (mean={diff_mean:.2}, max={diff_max}) | dispersion_rgb={disp_px} px (mean={disp_mean:.2}, max={disp_max}) | or_vs_argent={gs_px} px or_vs_rose={gr_px} px | median={med_ms:.3} ms"
    );
}
