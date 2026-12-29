#![forbid(unsafe_code)]
use makeup_core::{
    domain::{MakeupLook, Sample, Uv},
    flow::{Coefficients, Patch, advance},
    paint_engine::{
        BrushContactModel, BrushContactSpec, BrushStencilSpec, ContactBrush, PaintAtlas,
        PigmentModel, StencilShape, clean_tool, contact_area, duochrome_shift_color, film_profile,
        fresnel_weight, glitter_response, grain_noise, km_coefficients, km_layer, km_over,
        stencil_mask, stroke_stamps,
    },
    project_io::{self, Project},
    scoring::{self, Composite},
};
use serde_json::{Value, json};

const CLEAN: &str =
    include_str!("../../../apps/web-studio/src/assets/style-examples/clean-girl.look.json");
fn historical() -> Value {
    let mut look: Value = serde_json::from_str(include_str!(
        "../../../02_DOSSIER_TECHNIQUE/contracts/example-look.json"
    ))
    .unwrap();
    look["atlas"] = json!({"id":"mediapipe-canonical-468","atlasVersion":"1.0.0","topologyVersion":"468-v1","width":1024,"height":1024,"regionMaskVersion":"p0-polygons-v1","handedness":"subject"});
    look
}
#[test]
fn serde_validates_and_preserves_a_published_look() {
    let look: MakeupLook = serde_json::from_str(CLEAN).unwrap();
    assert_eq!(look.minor(), 22);
    assert_eq!(look.strokes.len(), 46);
    let wire = serde_json::to_string(&look).unwrap();
    assert_eq!(MakeupLook::parse(&wire).unwrap().title, look.title);
    let mut v = historical();
    v["atlas"]["height"] = json!(64);
    assert!(serde_json::from_value::<MakeupLook>(v).is_err());
}
#[test]
fn historical_order_and_limits() {
    let mut look = historical();
    assert!(MakeupLook::parse(&look.to_string()).is_ok());
    look["strokes"][0]["samples"][1]["tMs"] = json!(1);
    look["strokes"][0]["samples"][0]["tMs"] = json!(2);
    assert!(MakeupLook::parse(&look.to_string()).is_err());
    let mut look = historical();
    let sample = look["strokes"][0]["samples"][0].clone();
    look["strokes"][0]["samples"] = Value::Array(vec![sample; 50_001]);
    assert!(
        MakeupLook::parse(&look.to_string())
            .unwrap_err()
            .contains("rejeu")
    );
}
#[test]
fn deposited_material_and_clean_events_must_follow_the_journal() {
    let mut look: Value = serde_json::from_str(CLEAN).unwrap();
    look["strokes"][0]["samples"][0]["simulationTick"] = json!(1);
    assert!(MakeupLook::parse(&look.to_string()).is_err());
    let mut look: Value = serde_json::from_str(CLEAN).unwrap();
    look["toolCleanEvents"] = json!([{"id":"nettoyage","productId":look["products"][0]["id"],"afterStrokeId":"absent","tick":0}]);
    assert!(
        MakeupLook::parse(&look.to_string())
            .unwrap_err()
            .contains("Ancre")
    );
}
fn project(mask: &[u8]) -> Project {
    let look = MakeupLook::parse(&historical().to_string()).unwrap();
    Project {
        descriptor: json!({"format":"paint-f32-v1","layout":{"size":1024,"count":1,"tiles":[{"id":look.layers[0].id,"regionCode":2,"x":1,"y":1,"width":1,"height":1,"offset":0}]},"strokeCount":1,"tick":0,"maskSha256":project_io::sha256(mask),"channels":["legacy","pigment","binder","vehicle","vehicle+released"],"encoding":"float32-le"}),
        scalar: vec![-0.0],
        material: vec![0.1, 0.2, 0.3, 0.4],
        tools: vec![],
        face_profile: None,
        look,
    }
}
#[test]
fn project_verifies_mask_and_keeps_float32_bits() {
    let mut mask = vec![2; 1024 * 1024];
    let p = project(&mask);
    let zip = project_io::encode(&p, &mask).unwrap();
    let opened = project_io::decode(&zip, &mask).unwrap();
    assert_eq!(opened.scalar[0].to_bits(), (-0.0f32).to_bits());
    assert_eq!(opened.material, p.material);
    mask[0] = 1;
    assert!(project_io::decode(&zip, &mask).is_err());
}
#[test]
fn project_rejects_bad_tiles_balances_and_profiles() {
    let mask = vec![2; 1024 * 1024];
    let mut p = project(&mask);
    p.descriptor["layout"]["tiles"][0]["offset"] = json!(1);
    assert!(project_io::encode(&p, &mask).is_err());
    p.descriptor["layout"]["tiles"][0]["offset"] = json!(0);
    p.face_profile = Some(json!({"model":"local-face-shape-v1","parameters":{}}));
    assert!(project_io::encode(&p, &mask).is_err());
    p.face_profile = None;
    p.material[3] = 0.;
    assert!(project_io::encode(&p, &mask).is_err());
    p.material[2] = f32::NAN;
    assert!(project_io::encode(&p, &mask).is_err());
}
#[test]
fn flow_respects_the_halo_and_checks_dimensions_before_writing() {
    let patch = Patch {
        width: 3,
        height: 1,
        left: 1,
        top: 0,
        right: 2,
        bottom: 1,
        region: 1,
    };
    let c = Coefficients {
        k: 0.1,
        decay: 1.,
        initial_vehicle: 1.,
    };
    let mut data = [0., 0., 1., 1., 0., 0., 0., 0., 0., 0., 1., 1.];
    let mut scratch = [0.; 12];
    assert!(advance(&mut data, &mut scratch, &[1; 2], patch, c, 1).is_err());
    advance(&mut data, &mut scratch, &[1, 1, 2], patch, c, 1).unwrap();
    assert_eq!(data, [0., 0., 1., 1., 0., 0., 0.1, 0.1, 0., 0., 1., 1.]);
}
#[test]
fn sharma_reference_pairs() {
    for (a, b, e) in [
        ([50., 2.6772, -79.7751], [50., 0., -82.7485], 2.0425),
        ([50., 2.5, 0.], [50., 0., -2.5], 4.3065),
        (
            [60.2574, -34.0099, 36.2677],
            [60.4626, -34.1751, 39.4387],
            1.2644,
        ),
    ] {
        assert!((scoring::delta_e(a, b) - e).abs() < 0.00005)
    }
}
#[test]
fn composite_majority_tie_uses_first_group_and_ignores_lashes() {
    let c = Composite {
        size: 2,
        mask: &[1, 3, 11, 0],
        color: &[32; 16],
        transmit: &[16; 16],
        surface: &[0; 16],
    };
    let mut grid = scoring::challenge_grid(c, 1).unwrap();
    assert_eq!(grid.group, [1]);
    assert_eq!(grid.coverage, [(32. / 255.) as f32]);
    let score = scoring::score_challenge(&grid, &grid).unwrap();
    assert_eq!(score.total, 100.);
    assert_eq!(score.heatmap.active, [1]);
    grid.group[0] = 5;
    assert!(scoring::score_challenge(&grid, &grid).is_err());
}

#[test]
fn limites_de_presence_et_de_lateralite() {
    fn cheeks(right: f32, left: f32) -> scoring::Grid {
        let cover = vec![right, left, right, left];
        scoring::Grid {
            model: scoring::MODEL.into(),
            size: 2,
            group: vec![1; 4],
            coverage: cover.clone(),
            linear: vec![0.5; 12],
            weighted: cover.iter().flat_map(|x| [x * 0.5; 3]).collect(),
            weight: cover,
        }
    }
    let empty = cheeks(0., 0.);
    // Les deux côtés sont représentés avec des fractions binaires exactes.
    let target = cheeks(20. / 32., 20. / 32.);
    for (r, side) in [(23., None), (24., Some("gauche"))] {
        let c = cheeks(r / 32., 17. / 32.);
        assert_eq!(
            scoring::score_challenge(&c, &target).unwrap().axes["symmetry"].groups[0].weaker_side,
            side
        )
    }
    assert_eq!(
        scoring::score_challenge(&empty, &cheeks(1e-8, 1e-8))
            .unwrap()
            .total,
        100.
    );
    assert_eq!(
        scoring::score_challenge(&empty, &cheeks(1e-5, 1e-5))
            .unwrap()
            .total,
        0.
    );
    assert_eq!(
        scoring::score_challenge(&cheeks(0.49, 0.49), &cheeks(0.5, 0.5))
            .unwrap()
            .total,
        0.
    );
}

fn v25_base() -> Value {
    let mut look: Value = serde_json::from_str(CLEAN).unwrap();
    look["schemaVersion"] = json!("0.25.0");
    look["shadeSwaps"] = json!([]);
    look["faceGems"] = json!([]);
    look
}

#[test]
fn v025_domain_positive_and_negative_cases() {
    let mut look = v25_base();
    // Produit FX + pochoir v3 + strass valides
    look["products"][0]["fx"] = json!({
        "model": "makeup-fx-v1",
        "duochrome": { "shiftHue": 150, "shiftStrength": 0.85, "fresnelPower": 2.2 },
        "glitter": { "model": "glitter-brdf-v2", "density": 0.6, "sizeMm": 0.35 },
        "fluorescence": { "emission": [0.86, 0.33, 0.58], "strength": 0.85 }
    });
    let first_stroke_id = look["strokes"][0]["id"].as_str().unwrap().to_owned();
    look["strokes"][0]["contact"] = json!({
        "model": "brush-contact-v3",
        "brush": "shader",
        "target": "all",
        "stencil": { "model": "brush-stencil-v1", "shape": "star", "flip": false }
    });
    look["faceGems"] = json!([
        {
            "model": "face-gems-v1",
            "id": "gem-1",
            "kind": "crystal",
            "size": "M",
            "uv": { "u": 0.4, "v": 0.5 },
            "twist": 0.25,
            "group": 1,
            "afterStrokeId": first_stroke_id,
            "cleanCount": 0,
            "swapCount": 0
        },
        {
            "model": "face-gems-v1",
            "id": "gem-2",
            "kind": "crystal",
            "size": "M",
            "uv": { "u": 0.6, "v": 0.5 },
            "twist": -0.25,
            "group": 1,
            "afterStrokeId": first_stroke_id,
            "cleanCount": 0,
            "swapCount": 0
        }
    ]);
    let parsed = MakeupLook::parse(&look.to_string()).unwrap();
    assert_eq!(parsed.minor(), 25);
    assert_eq!(parsed.face_gems.as_ref().unwrap().len(), 2);

    // Masque v9 accepté uniquement avec paintMapping
    let mut mapped = v25_base();
    mapped["atlas"]["regionMaskVersion"] = json!("p1-regions-v9");
    assert!(MakeupLook::parse(&mapped.to_string()).is_err());
    mapped["paintMapping"] = json!({ "model": "skin-uv1-repair-v1" });
    assert!(MakeupLook::parse(&mapped.to_string()).is_ok());

    // brush-contact-v3 refusé sur mode smudge
    let mut smudge_stencil = v25_base();
    let smudge_idx = smudge_stencil["strokes"]
        .as_array()
        .unwrap()
        .iter()
        .position(|s| s["mode"] == "smudge")
        .unwrap();
    smudge_stencil["strokes"][smudge_idx]["contact"] = json!({
        "model": "brush-contact-v3",
        "brush": "shader",
        "target": "all",
        "stencil": { "model": "brush-stencil-v1", "shape": "heart", "flip": false }
    });
    assert!(
        MakeupLook::parse(&smudge_stencil.to_string())
            .unwrap_err()
            .contains("Pochoir")
    );

    // brush-contact-v3 sans pochoir refusé
    let mut no_stencil = v25_base();
    no_stencil["strokes"][0]["contact"] = json!({
        "model": "brush-contact-v3",
        "brush": "shader",
        "target": "all"
    });
    assert!(MakeupLook::parse(&no_stencil.to_string()).is_err());

    // Strass : même groupe mais ancrage différent refusé
    let mut split_group = look.clone();
    split_group["faceGems"][1]["afterStrokeId"] = Value::Null;
    assert!(
        MakeupLook::parse(&split_group.to_string())
            .unwrap_err()
            .contains("strass")
    );

    // Strass : swapCount en avance sur un shadeSwap ancré plus tard refusé
    let mut swap_look = v25_base();
    let old = swap_look["products"][0].clone();
    let mut new_prod = old.clone();
    new_prod["id"] = json!("nouvelle-teinte-free");
    if new_prod.get("application").is_some() {
        new_prod["application"]["sourceProductId"] = json!("nouvelle-teinte");
    }
    let last_id = swap_look["strokes"].as_array().unwrap().last().unwrap()["id"]
        .as_str()
        .unwrap()
        .to_owned();
    swap_look["products"][0] = new_prod.clone();
    swap_look["brushReserves"]["nouvelle-teinte-free"] =
        swap_look["brushReserves"][old["id"].as_str().unwrap()].clone();
    swap_look["brushReserves"]
        .as_object_mut()
        .unwrap()
        .remove(old["id"].as_str().unwrap());
    for layer in swap_look["layers"].as_array_mut().unwrap() {
        if layer["productId"] == old["id"] {
            layer["productId"] = json!("nouvelle-teinte-free");
        }
    }
    swap_look["shadeSwaps"] = json!([{
        "model": "shade-swap-v1",
        "id": "sw-1",
        "afterStrokeId": last_id,
        "cleanCount": 0,
        "from": old,
        "to": new_prod
    }]);
    swap_look["faceGems"] = json!([{
        "model": "face-gems-v1",
        "id": "gem-bad-swap",
        "kind": "pearl",
        "size": "S",
        "uv": { "u": 0.5, "v": 0.5 },
        "twist": 0,
        "group": 1,
        "afterStrokeId": null,
        "cleanCount": 0,
        "swapCount": 1
    }]);
    assert!(
        MakeupLook::parse(&swap_look.to_string())
            .unwrap_err()
            .contains("strass")
    );
    // Corrigé : ancré après le dernier geste, swapCount = 1 valide
    swap_look["faceGems"][0]["afterStrokeId"] = json!(last_id);
    assert!(MakeupLook::parse(&swap_look.to_string()).is_ok());
}

#[test]
fn paint_engine_optics_stencils_fx_and_replay_invariants() {
    // Kubelka-Munk : couche vide identité et conservation bornée
    let empty = km_layer(0.0, 0.0);
    assert_eq!(empty.reflectance, 0.0);
    assert_eq!(empty.transmittance, 1.0);
    assert!((km_over(0.0, 0.0, 0.42) - 0.42).abs() < 1e-12);

    let look = MakeupLook::parse(CLEAN).unwrap();
    let gloss = look.products.iter().find(|p| p.family == "gloss").unwrap();
    let km_gloss = km_coefficients(gloss);
    assert_eq!(km_gloss.absorption, [0.0; 3]);
    assert_eq!(km_gloss.scattering, [0.0; 3]);

    let powder = look.products.iter().find(|p| p.family == "powder").unwrap();
    let km_powder = km_coefficients(powder);
    assert!(km_powder.scattering.iter().all(|&s| s > 0.0));

    // Pochoirs : symétrie flip et confinement dans le disque
    let stamp = stroke_stamps(
        &[Sample {
            uv: Uv { u: 0.5, v: 0.5 },
            pressure: 1.0,
            angle_rad: 0.0,
            t_ms: 0.0,
            simulation_tick: None,
            footprint: None,
            attributes: Default::default(),
        }],
        0.02,
        None,
    )[0];
    for shape in [
        StencilShape::Star,
        StencilShape::Heart,
        StencilShape::Crescent,
        StencilShape::Constellation,
        StencilShape::Wing,
        StencilShape::Drop,
    ] {
        let s = BrushStencilSpec { shape, flip: false };
        let sf = BrushStencilSpec { shape, flip: true };
        assert_eq!(stencil_mask(sf, 0.35, 0.1), stencil_mask(s, -0.35, 0.1));
        assert_eq!(stencil_mask(s, 0.99, 0.0), 0.0);
        let c = BrushContactSpec {
            model: BrushContactModel::V3,
            brush: ContactBrush::Shader,
            target: "all".into(),
            stencil: Some(s),
        };
        let area = contact_area(&stamp, 0.02, Some(&c), false);
        assert!(area > 0.0 && area < std::f64::consts::PI * 0.02 * 0.02);
    }

    // grain_noise déterministe dans [0, 1]
    let g0 = grain_noise(123, 456, 789);
    assert!((0.0..=1.0).contains(&g0));
    assert_eq!(g0, grain_noise(123, 456, 789));

    // Finis FX : duochrome émeraude -> violet (bleu > vert) et Fresnel
    assert_eq!(fresnel_weight(1.0, 2.2), 0.0);
    assert_eq!(fresnel_weight(0.0, 2.2), 1.0);
    let shifted = duochrome_shift_color([0.03, 0.2, 0.085], 150.0);
    assert!(shifted[2] > shifted[1]);
    assert_eq!(
        glitter_response(0.31, 0.31, 0.0, 0.35, [0.0, 0.0, 1.0], [0.0, 0.0, 1.0]),
        0.0
    );

    // Nettoyage conservatif de l'estompeur
    let mut tool = [0.0001_f32, 0.0002, 0.0003, 0.0004, 0.001, 0.0, 0.0, 0.0];
    clean_tool(&mut tool);
    assert_eq!(&tool[..4], &[0.0; 4]);
    assert!((tool[4] - 0.0011).abs() < 1e-7);

    // Rejeu + composition CPU sur un look v0.5 uniforme avec dépôt crème, séchage, étalement et prélèvement
    let mut synth = historical();
    synth["schemaVersion"] = json!("0.5.0");
    synth["products"][0]["family"] = json!("cream");
    synth["products"][0]["parameters"]["wetness"] = json!(0.5);
    synth["products"][0]["parameters"]["viscosity"] = json!(0.3);
    synth["brushReserves"] = json!({ "powder-blush-rose": 1.0 });
    synth["simulation"] = json!({
        "model": "surface-flow-v1",
        "tick": 30,
        "flowEvents": [{ "tick": 0, "enabled": true }]
    });
    synth["toolCleanEvents"] = json!([]);
    let cream_layer = synth["layers"][0]["id"].as_str().unwrap().to_owned();
    synth["strokes"] = json!([
        {
            "id": "s-deposit",
            "layerId": cream_layer,
            "mode": "deposit",
            "radiusUV": 0.03,
            "load": 0.8,
            "seed": 42,
            "applicator": "soft-brush",
            "material": { "model": "surface-film-v1" },
            "transfer": { "model": "finite-brush-v1", "flow": 1.0 },
            "samples": [
                { "uv": { "u": 0.5, "v": 0.5 }, "pressure": 0.9, "angleRad": 0.0, "tMs": 0.0, "simulationTick": 0 },
                { "uv": { "u": 0.53, "v": 0.5 }, "pressure": 0.9, "angleRad": 0.0, "tMs": 32.0, "simulationTick": 1 }
            ]
        },
        {
            "id": "s-pickup",
            "layerId": cream_layer,
            "mode": "smudge",
            "radiusUV": 0.025,
            "load": 0.5,
            "seed": 42,
            "applicator": "soft-brush",
            "material": { "model": "surface-film-v1" },
            "pickup": { "model": "brush-pickup-v1" },
            "samples": [
                { "uv": { "u": 0.51, "v": 0.5 }, "pressure": 0.7, "angleRad": 0.0, "tMs": 0.0, "simulationTick": 5 },
                { "uv": { "u": 0.54, "v": 0.5 }, "pressure": 0.7, "angleRad": 0.0, "tMs": 32.0, "simulationTick": 6 }
            ]
        }
    ]);
    let parsed = MakeupLook::parse(&synth.to_string()).unwrap();
    assert!(film_profile(&parsed.products[0]).vehicle > 0.0);
    let mut mask = vec![0u8; 1024 * 1024];
    for y in 400..624 {
        for x in 400..624 {
            mask[y * 1024 + x] = 2; // leftCheek (code 2)
        }
    }
    mask[0] = 1;
    mask[1] = 3;
    mask[2] = 4;
    let mut atlas = PaintAtlas::new(1024, mask, vec![]).unwrap();
    atlas.replay(&parsed).unwrap();
    let totals = atlas.material_totals();
    assert!(totals.pigment > 0.0 && totals.released > 0.0);
    let cp = atlas.checkpoint(&parsed).unwrap();
    assert_eq!(cp.format, "paint-f32-v2");
    assert_eq!(cp.tools.len(), parsed.products.len() * 8);
    let composed = atlas.compose(
        &parsed,
        [0.52, 0.4, 0.32],
        [0.43, 0.25, 0.23],
        true,
        PigmentModel::PigmentKmV1,
    );
    assert!(composed.fx.is_none());
    assert!(composed.color.iter().any(|&b| b > 0));
}
