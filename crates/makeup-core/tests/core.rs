#![forbid(unsafe_code)]
use makeup_core::{
    domain::MakeupLook,
    flow::{Coefficients, Patch, advance},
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
