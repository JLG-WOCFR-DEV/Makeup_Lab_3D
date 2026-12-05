//! Qualification réelle sur GPU (Metal sur Apple M4) du verre liquide `studio-glass-v1` (Lot 40d) :
//! 1. bloc désactivé = copie de la scène au bit près ;
//! 2. hors des empreintes (forme + ombre), sortie identique à la scène au bit près ;
//! 3. sous les formes, la scène est réfractée, teintée et éclairée ;
//! 4. coût GPU de la passe à 1280×800 avec 7 formes (cible < 0,5 ms).
#![forbid(unsafe_code)]

use std::time::Instant;

use makeup_render::{
    DynamicRenderTarget, GlassOptics, GlassPipeline, GlassShape, GlassShapeKind, GlassSpring,
    GlassUniform, RenderContext,
};
use wgpu::{
    Extent3d, Origin3d, TexelCopyBufferLayout, TexelCopyTextureInfo, TextureAspect,
    TextureDescriptor, TextureDimension, TextureFormat, TextureUsages,
};

const W: u32 = 1280;
const H: u32 = 800;

fn median(values: &mut [f64]) -> f64 {
    values.sort_by(|a, b| a.total_cmp(b));
    values[values.len() / 2]
}

/// Scène synthétique riche en détails (damier, dégradés, disque « visage ») pour rendre la
/// réfraction mesurable.
fn synthetic_scene() -> Vec<u8> {
    let mut rgba = vec![0u8; (W * H * 4) as usize];
    for y in 0..H {
        for x in 0..W {
            let i = ((y * W + x) * 4) as usize;
            let checker = ((x / 24) + (y / 24)) % 2 == 0;
            let dx = x as f32 - W as f32 * 0.5;
            let dy = y as f32 - H as f32 * 0.45;
            let face = (dx * dx / (260.0 * 260.0) + dy * dy / (330.0 * 330.0)) < 1.0;
            let (r, g, b) = if face {
                (
                    196u8.saturating_add(((x * 7) % 40) as u8),
                    140u8.saturating_add(((y * 3) % 30) as u8),
                    118,
                )
            } else if checker {
                (18, 22, (30 + (x % 64)) as u8)
            } else {
                ((40 + (y % 96)) as u8, 44, 60)
            };
            rgba[i] = r;
            rgba[i + 1] = g;
            rgba[i + 2] = b;
            rgba[i + 3] = 255;
        }
    }
    rgba
}

fn island_uniform(press: f32) -> GlassUniform {
    island_uniform_n(press, 7)
}

/// `count = 5` : disposition courante (statut, rail, dock, îlot haut droit, capsule) ;
/// `count = 7` : pire cas avec tiroir d'options et liste des étapes ouverts.
fn island_uniform_n(press: f32, count: usize) -> GlassUniform {
    let scale = W as f32 / 1280.0;
    let optics = GlassOptics::studio_v1().scaled(scale);
    let mut u = GlassUniform::new(W, H, scale);
    // Même disposition que le studio GPUI 1280×800 (rail, îlot haut droit, dock, panneau,
    // capsule, statut, menu d'étapes).
    let rects: [(f32, f32, f32, f32, f32, GlassShapeKind); 7] = [
        (14.0, 236.0, 60.0, 328.0, 30.0, GlassShapeKind::Pill),
        (1034.0, 12.0, 232.0, 48.0, 24.0, GlassShapeKind::Pill),
        (86.0, 260.0, 76.0, 280.0, 18.0, GlassShapeKind::RoundedRect),
        (988.0, 72.0, 278.0, 560.0, 22.0, GlassShapeKind::Squircle),
        (340.0, 726.0, 600.0, 56.0, 28.0, GlassShapeKind::Pill),
        (960.0, 742.0, 306.0, 30.0, 15.0, GlassShapeKind::Pill),
        (340.0, 456.0, 220.0, 258.0, 20.0, GlassShapeKind::Squircle),
    ];
    let typical = [0usize, 1, 2, 4, 5];
    for (i, (x, y, w, h, r, kind)) in rects.into_iter().enumerate() {
        if count < 7 && !typical.contains(&i) {
            continue;
        }
        let mut shape = GlassShape::from_rect(x, y, w, h, r, kind, optics);
        if i == 4 {
            shape.press = press;
        }
        assert!(u.push(&shape));
    }
    u
}

#[test]
fn studio_glass_v1_refracts_islands_and_keeps_scene_bit_exact_elsewhere() {
    let ctx = RenderContext::new_headless_blocking().expect("contexte GPU headless");
    let glass = GlassPipeline::new(&ctx);
    let mut target = DynamicRenderTarget::new(&ctx.device, W, H).expect("cible 1280×800");
    target.set_viewport(W, H).expect("viewport actif");

    let scene = synthetic_scene();
    let scene_tex = ctx.device.create_texture(&TextureDescriptor {
        label: Some("glass-test-scene"),
        size: Extent3d {
            width: W,
            height: H,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: TextureFormat::Rgba8Unorm,
        usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        view_formats: &[],
    });
    ctx.queue.write_texture(
        TexelCopyTextureInfo {
            texture: &scene_tex,
            mip_level: 0,
            origin: Origin3d::ZERO,
            aspect: TextureAspect::All,
        },
        &scene,
        TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(W * 4),
            rows_per_image: Some(H),
        },
        Extent3d {
            width: W,
            height: H,
            depth_or_array_layers: 1,
        },
    );
    let scene_view = scene_tex.create_view(&Default::default());

    let run = |uniform: &GlassUniform| -> (Vec<u8>, f64) {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        glass.encode(&ctx, &mut encoder, &scene_view, &target, uniform);
        let t0 = Instant::now();
        ctx.queue.submit([encoder.finish()]);
        ctx.wait_idle_blocking().expect("attente GPU");
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        (
            target.read_active_rgba8_blocking(&ctx).expect("relecture"),
            ms,
        )
    };

    // 1. Désactivé : copie exacte.
    let (disabled, _) = run(&GlassUniform::disabled(W, H));
    assert!(
        disabled == scene,
        "bloc désactivé : la scène doit être recopiée au bit près"
    );

    // 2. Activé : hors empreinte identique au bit près, sous les formes modifié.
    let uniform = island_uniform(0.0);
    let (glassy, _) = run(&uniform);
    let mut outside = 0usize;
    let mut outside_diff = 0usize;
    let mut inside = 0usize;
    let mut inside_changed = 0usize;
    for y in 0..H {
        for x in 0..W {
            let i = ((y * W + x) * 4) as usize;
            let same = glassy[i..i + 4] == scene[i..i + 4];
            if uniform.footprint_contains(x, y) {
                inside += 1;
                if !same {
                    inside_changed += 1;
                }
            } else {
                outside += 1;
                if !same {
                    outside_diff += 1;
                }
            }
        }
    }
    assert_eq!(
        outside_diff, 0,
        "{outside_diff} pixels modifiés hors des îlots (sur {outside})"
    );
    assert!(
        inside_changed as f64 > inside as f64 * 0.75,
        "le verre doit modifier la scène sous les îlots : {inside_changed}/{inside}"
    );

    // 3. Ressort : la pression modifie seulement la capsule.
    let (pressed, _) = run(&island_uniform(1.0));
    let press_diff = pressed
        .chunks_exact(4)
        .zip(glassy.chunks_exact(4))
        .filter(|(a, b)| a != b)
        .count();
    assert!(
        press_diff > 500,
        "la pression doit modifier la capsule : {press_diff} px"
    );

    let mut spring = GlassSpring::default();
    spring.press();
    spring.step(0.2);
    assert!(spring.press_amount() > 0.5);

    // 4. Coût GPU : 24 passes par soumission pour amortir le coût fixe de soumission et
    // d'attente, séries alternées verre / copie (bloc désactivé = copie plein écran seule).
    const BATCH: u32 = 24;
    let batch = |uniform: &GlassUniform| -> f64 {
        let mut encoder = ctx.device.create_command_encoder(&Default::default());
        for _ in 0..BATCH {
            glass.encode(&ctx, &mut encoder, &scene_view, &target, uniform);
        }
        let t0 = Instant::now();
        ctx.queue.submit([encoder.finish()]);
        ctx.wait_idle_blocking().expect("attente GPU");
        t0.elapsed().as_secs_f64() * 1000.0 / f64::from(BATCH)
    };
    let mut on = Vec::new();
    let mut off = Vec::new();
    let mut single = Vec::new();
    let mut typical = Vec::new();
    let typical_u = island_uniform_n(0.0, 5);
    let disabled_u = GlassUniform::disabled(W, H);
    for _ in 0..15 {
        on.push(batch(&uniform));
        off.push(batch(&disabled_u));
        single.push(run(&uniform).1);
        typical.push(batch(&typical_u));
    }
    let typical_ms = median(&mut typical);
    let on_ms = median(&mut on);
    let off_ms = median(&mut off);
    let single_ms = median(&mut single);
    println!(
        "[studio-glass-v1] {W}x{H} formes={} adaptateur={} pixels_empreinte={inside} modifiés={inside_changed} hors_empreinte_identiques={outside} pression_px={press_diff} verre_par_passe_ms={on_ms:.3} copie_par_passe_ms={off_ms:.3} surcoût_ms={:.3} passe_isolée_avec_soumission_ms={single_ms:.3} disposition_courante_5_formes_ms={typical_ms:.3}",
        uniform.shape_count(),
        ctx.adapter_info.name,
        (on_ms - off_ms).max(0.0)
    );
    assert!(on_ms < 4.0, "coût du verre inattendu : {on_ms:.3} ms");
}
