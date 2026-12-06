//! Tests unitaires du format binaire Cem Yuksel `.hair` (SAFE-Hair / USC-HairSalon)
//! et qualification réelle sur Apple M4 Metal du pipeline `StrandHairPipeline`
//! (10 000 mèches, 12 points/mèche = 120 000 sommets de fibres, MSAA 4× A2C et profondeur partagée)
//! — Lot 42a.
#![forbid(unsafe_code)]

use std::time::Instant;

use makeup_render::{
    DynamicRenderTarget, GpuPaintAtlas, HAIR_FLAG_COLOR, HAIR_FLAG_POINTS, HAIR_FLAG_SEGMENTS,
    HAIR_FLAG_THICKNESS, HAIR_FLAG_TRANSPARENCY, HAIR_HEADER_SIZE, HAIR_MAGIC, HairHeader,
    HairTintPreset, HairUniform, MSAA_SAMPLE_COUNT, MsaaRenderTarget, RenderContext, SkinMesh,
    SkinPipeline, SkinRenderParams, SkinTextures, StrandGroom, StrandHairMesh, StrandHairPipeline,
    StrandHairUniform, StrandHairVertex, StudioCameraUniform, ToneMappingMode,
};

const CLEAR_DARK: [f64; 4] = [0.05, 0.05, 0.06, 1.0];
const CLEAR_BRIGHT: [f64; 4] = [0.88, 0.88, 0.90, 1.0];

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
fn unit_hair_binary_roundtrip_and_malformed_rejection() {
    // 1. Roundtrip exact avec tableau `segments` variable + tous les attributs optionnels.
    let groom = StrandGroom {
        num_strands: 2,
        default_segments: 2,
        default_thickness: 0.004,
        default_transparency: 0.10,
        default_color: [0.35, 0.22, 0.14],
        info: HairHeader::encode_info("SAFE-Hair unit test"),
        segments: Some(vec![2, 3]), // 3 + 4 = 7 points
        points: vec![
            [0.0, 0.5, 0.0],
            [0.02, 0.3, 0.05],
            [0.04, 0.1, 0.08],
            [-0.1, 0.5, 0.0],
            [-0.12, 0.35, 0.04],
            [-0.14, 0.2, 0.06],
            [-0.15, 0.05, 0.09],
        ],
        thickness: Some(vec![0.005, 0.004, 0.002, 0.005, 0.004, 0.003, 0.002]),
        transparency: Some(vec![0.05, 0.08, 0.20, 0.05, 0.07, 0.12, 0.22]),
        color: Some(vec![
            [0.30, 0.20, 0.12],
            [0.32, 0.21, 0.13],
            [0.34, 0.22, 0.14],
            [0.40, 0.28, 0.18],
            [0.42, 0.29, 0.19],
            [0.44, 0.30, 0.20],
            [0.46, 0.31, 0.21],
        ]),
    };

    let bytes = groom.to_hair_bytes().expect("sérialisation .hair");
    assert_eq!(&bytes[0..4], &HAIR_MAGIC);
    let expected_flags = HAIR_FLAG_SEGMENTS
        | HAIR_FLAG_POINTS
        | HAIR_FLAG_THICKNESS
        | HAIR_FLAG_TRANSPARENCY
        | HAIR_FLAG_COLOR;
    assert_eq!(
        u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]),
        expected_flags
    );
    assert_eq!(
        bytes.len(),
        HAIR_HEADER_SIZE + 2 * 2 + 7 * 12 + 7 * 4 + 7 * 4 + 7 * 12
    );

    let parsed = StrandGroom::from_hair_bytes(&bytes).expect("lecture roundtrip .hair");
    assert_eq!(parsed, groom);
    assert_eq!(parsed.header().info_str(), "SAFE-Hair unit test");
    assert_eq!(parsed.iter_strands().count(), 2);

    // 2. Roundtrip exact sur le groom procédural `demo_curly_waves` (sans tableau `segments`).
    let demo = StrandGroom::demo_curly_waves(([-0.4, -0.5, -0.4], [0.4, 0.55, 0.4]), 128);
    assert_eq!(demo.strand_count(), 128);
    assert_eq!(demo.point_count(), 128 * 12);
    let demo_bytes = demo.to_hair_bytes().expect("sérialisation démo .hair");
    let demo_parsed = StrandGroom::from_hair_bytes(&demo_bytes).expect("lecture démo .hair");
    assert_eq!(demo_parsed, demo);

    // 3. Rejet propre des entrées tronquées / corrompues / malveillantes (zéro panique).
    assert!(StrandGroom::from_hair_bytes(&[]).is_err());
    assert!(StrandGroom::from_hair_bytes(&bytes[..64]).is_err());
    assert!(StrandGroom::from_hair_bytes(&bytes[..bytes.len() - 1]).is_err());

    let mut bad_magic = bytes.clone();
    bad_magic[0..4].copy_from_slice(b"NOPE");
    assert!(StrandGroom::from_hair_bytes(&bad_magic).is_err());

    // En-tête annonçant u32::MAX points dans un petit tampon : doit échouer sans allouer.
    let mut huge_points = bytes.clone();
    huge_points[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(StrandGroom::from_hair_bytes(&huge_points).is_err());

    // Drapeau inconnu (bit 15).
    let mut bad_flags = bytes.clone();
    let f = expected_flags | (1 << 15);
    bad_flags[12..16].copy_from_slice(&f.to_le_bytes());
    assert!(StrandGroom::from_hair_bytes(&bad_flags).is_err());

    // num_points > 0 sans FLAG_POINTS.
    let mut no_pts_flag = bytes.clone();
    let f2 = expected_flags & !HAIR_FLAG_POINTS;
    no_pts_flag[12..16].copy_from_slice(&f2.to_le_bytes());
    assert!(StrandGroom::from_hair_bytes(&no_pts_flag).is_err());

    // Incohérence somme(segments + 1) != num_points.
    let mut bad_seg_sum = bytes.clone();
    bad_seg_sum[HAIR_HEADER_SIZE..HAIR_HEADER_SIZE + 2].copy_from_slice(&9u16.to_le_bytes());
    assert!(StrandGroom::from_hair_bytes(&bad_seg_sum).is_err());

    // Coordonnée NaN.
    let mut nan_point = bytes.clone();
    let pts_off = HAIR_HEADER_SIZE + 4;
    nan_point[pts_off..pts_off + 4].copy_from_slice(&f32::NAN.to_le_bytes());
    assert!(StrandGroom::from_hair_bytes(&nan_point).is_err());
}

#[test]
fn unit_fit_to_head_bounds_scales_usc_millimeters_to_metahuman() {
    let target_min = [-0.36_f32, -0.42, -0.40];
    let target_max = [0.36_f32, 0.56, 0.40];
    let mut groom = StrandGroom::demo_curly_waves((target_min, target_max), 256);

    // Simule un groom USC-HairSalon / SAFE-Hair exporté en millimètres décalé en hauteur.
    for p in &mut groom.points {
        p[0] = p[0] * 280.0 + 15.0;
        p[1] = p[1] * 280.0 + 1620.0;
        p[2] = p[2] * 280.0 - 45.0;
    }
    groom.default_thickness *= 280.0;
    if let Some(th) = &mut groom.thickness {
        for v in th.iter_mut() {
            *v *= 280.0;
        }
    }

    groom.fit_to_head_bounds(target_min, target_max);
    let (min_b, max_b) = groom.bounds().expect("boîte non vide");
    assert!(
        (min_b[0] + max_b[0]).abs() < 0.25,
        "groom recalé doit être centré en X : [{:.3}, {:.3}]",
        min_b[0],
        max_b[0]
    );
    assert!(
        (max_b[1] - target_max[1]).abs() < 0.25,
        "sommet du groom recalé doit coïncider avec la couronne ({:.3} vs {:.3})",
        max_b[1],
        target_max[1]
    );
    assert!(
        groom.default_thickness > 0.0005 && groom.default_thickness < 0.02,
        "épaisseur recalée hors plage réaliste : {}",
        groom.default_thickness
    );

    // Vérifie les tailles et alignements Pod des structures GPU.
    assert_eq!(StrandHairUniform::SIZE_BYTES, 368);
    assert_eq!(StrandHairUniform::SIZE_BYTES % 16, 0);
    assert_eq!(
        core::mem::size_of::<StrandHairVertex>() as u64,
        StrandHairVertex::STRIDE
    );
    assert_eq!(StrandHairVertex::STRIDE, 64);
}

#[test]
fn metal_strand_hair_10k_strands_msaa_a2c_tint_and_shared_depth() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte Metal headless");
    let pipe = StrandHairPipeline::new(&ctx);

    let head_bounds = ([-0.42_f32, -0.52, -0.44], [0.42_f32, 0.58, 0.44]);
    let groom = StrandGroom::demo_curly_waves(head_bounds, 10_000);
    assert_eq!(groom.strand_count(), 10_000);
    assert_eq!(groom.point_count(), 120_000);

    let mesh = StrandHairMesh::from_groom(&ctx, &groom).expect("maillage GPU 10 000 mèches");
    assert_eq!(mesh.strand_count(), 10_000);
    assert_eq!(mesh.fiber_point_count(), 120_000);
    assert_eq!(mesh.vertex_count(), 240_000);

    let mut msaa = MsaaRenderTarget::new(&ctx.device, 512, 512).expect("cible MSAA 4× 512²");
    assert_eq!(msaa.sample_count(), MSAA_SAMPLE_COUNT);
    assert_eq!(msaa.allocation_count(), 1);
    msaa.set_viewport(512, 512).expect("viewport 512²");

    let target_1x = DynamicRenderTarget::new(&ctx.device, 512, 512).expect("cible 1× 512²");
    assert_eq!(target_1x.allocation_count(), 1);

    let cam = StudioCameraUniform::with_camera([0.0, 0.04, 2.35], [0.0, 0.04, 0.0], 34.0, 1.0);

    let mut u_brown = StrandHairUniform::from_hair_uniform(
        HairUniform::studio_default(1.0, HairTintPreset::Brown, ToneMappingMode::Neutral),
        512,
        512,
    );
    u_brown.hair.camera = cam;

    let mut u_blond = StrandHairUniform::from_hair_uniform(
        HairUniform::studio_default(1.0, HairTintPreset::Blond, ToneMappingMode::Neutral),
        512,
        512,
    );
    u_blond.hair.camera = cam;

    // 1. Rendu MSAA 4× alpha-to-coverage (Brun vs Blond) sur fond sombre.
    pipe.render_msaa(&ctx, &msaa, &mesh, &u_brown, CLEAR_DARK);
    let rgba_brown = msaa.read_active_rgba8_blocking(&ctx).expect("read brown");
    let covered = count_non_background(&rgba_brown, CLEAR_DARK, 8);
    assert!(
        covered > 40_000,
        "Couverture 10 000 mèches insuffisante : {covered} px"
    );

    pipe.render_msaa(&ctx, &msaa, &mesh, &u_blond, CLEAR_DARK);
    let rgba_blond = msaa.read_active_rgba8_blocking(&ctx).expect("read blond");
    let (tint_diff_px, tint_mean, tint_max) = diff_rgb_stats(&rgba_brown, &rgba_blond, 6);
    assert!(
        tint_diff_px > 35_000 && tint_mean > 15.0,
        "Différence mélanine Brun vs Blond trop faible : {tint_diff_px} px, mean={tint_mean:.2}, max={tint_max}"
    );

    // 2. Vérification alpha-to-coverage MSAA 4× vs 1× sur fond clair : les bords fins doivent
    //    montrer un lissage sous-pixel notable.
    pipe.render_msaa(&ctx, &msaa, &mesh, &u_brown, CLEAR_BRIGHT);
    let rgba_msaa_bright = msaa
        .read_active_rgba8_blocking(&ctx)
        .expect("read msaa bright");
    pipe.render_1x(&ctx, &target_1x, &mesh, &u_brown, CLEAR_BRIGHT);
    let rgba_1x_bright = target_1x
        .read_active_rgba8_blocking(&ctx)
        .expect("read 1x bright");
    let (a2c_diff_px, a2c_mean, a2c_max) = diff_rgb_stats(&rgba_msaa_bright, &rgba_1x_bright, 6);
    assert!(
        a2c_diff_px > 5_000,
        "Alpha-to-coverage MSAA 4× devrait lisser les bords vs 1× : seulement {a2c_diff_px} px"
    );

    // 3. Vérification de la passe 1× à profondeur partagée (`encode_render_1x_shared_depth`)
    //    par-dessus un dôme peau `SkinPipeline` dans le même `DynamicRenderTarget`.
    let skin_pipe = SkinPipeline::new(&ctx);
    let skin_mesh = SkinMesh::create_face_dome(&ctx, 32, 32, 0.44).expect("dôme peau");
    let skin_tex = SkinTextures::create_synthetic_skin(&ctx, 64, 64).expect("textures peau");
    let mask = vec![1u8; 32 * 32];
    let atlas = GpuPaintAtlas::new(&ctx, 32, 32, 1, &mask).expect("atlas");
    let mut skin_params = SkinRenderParams::studio_portrait(1.0, ToneMappingMode::Neutral);
    skin_params.view_proj = cam.view_proj;
    skin_params.model = cam.model;
    skin_params.camera_pos = [
        cam.camera_exposure[0],
        cam.camera_exposure[1],
        cam.camera_exposure[2],
    ];

    let mut enc_skin_only = ctx.device.create_command_encoder(&Default::default());
    skin_pipe.encode_render(
        &ctx,
        &target_1x,
        &skin_mesh,
        &skin_tex,
        &atlas,
        &skin_params,
        &mut enc_skin_only,
    );
    ctx.queue.submit([enc_skin_only.finish()]);
    let rgba_skin_only = target_1x
        .read_active_rgba8_blocking(&ctx)
        .expect("read skin only");

    let mut enc_shared = ctx.device.create_command_encoder(&Default::default());
    skin_pipe.encode_render(
        &ctx,
        &target_1x,
        &skin_mesh,
        &skin_tex,
        &atlas,
        &skin_params,
        &mut enc_shared,
    );
    pipe.encode_render_1x_shared_depth(&ctx, &target_1x, &mesh, &u_brown, &mut enc_shared);
    ctx.queue.submit([enc_shared.finish()]);
    let rgba_shared = target_1x
        .read_active_rgba8_blocking(&ctx)
        .expect("read skin+strands shared depth");

    let (shared_diff_px, _, _) = diff_rgb_stats(&rgba_skin_only, &rgba_shared, 6);
    assert!(
        shared_diff_px > 20_000,
        "Les mèches à profondeur partagée doivent apparaître autour de la tête : {shared_diff_px} px"
    );
    // Vérifie que le centre du visage reste visible (non masqué par les mèches arrière).
    let center_idx = (256 * 512 + 256) * 4;
    assert_eq!(
        &rgba_skin_only[center_idx..center_idx + 3],
        &rgba_shared[center_idx..center_idx + 3],
        "Le tampon de profondeur partagé doit occulter les mèches arrière derrière le visage"
    );

    // 4. Mesure temps médian GPU Metal (11 images après 3 chauffes, 512², 10 000 mèches MSAA 4×).
    for _ in 0..3 {
        pipe.render_msaa(&ctx, &msaa, &mesh, &u_brown, CLEAR_DARK);
    }
    ctx.wait_idle_blocking().expect("warmup strands");
    let mut times = Vec::with_capacity(11);
    for _ in 0..11 {
        let t0 = Instant::now();
        pipe.render_msaa(&ctx, &msaa, &mesh, &u_brown, CLEAR_DARK);
        ctx.wait_idle_blocking().expect("frame strands");
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    let med_ms = median(&mut times);

    println!(
        "[Metal Mèches 3D SAFE-Hair MSAA4× A2C] 512² · 10 000 mèches (120 000 pts, {} tris): covered={covered} px | brun_vs_blond={tint_diff_px} px (mean={tint_mean:.2}, max={tint_max}) | a2c_vs_1x={a2c_diff_px} px (mean={a2c_mean:.2}, max={a2c_max}) | shared_depth_diff={shared_diff_px} px | median={med_ms:.3} ms",
        mesh.triangle_count()
    );
}
