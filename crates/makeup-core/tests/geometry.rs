#![forbid(unsafe_code)]

use makeup_core::geometry::{
    bvh::{Bvh, Ray, Side, intersect_triangle},
    face_shape::{apply_morph_displacements, deform_face_buffers, recompute_smooth_normals},
    hair_skull::{
        FibreSkullGuard, HairCardBinding, OutTangents, fit_fibre_buffers, resolve_skull_exclusion,
    },
    zone_outlines::{
        DEFAULT_REACH, ZoneOutlineMode, signed_zone_field, zone_classes_all, zone_classes_product,
        zone_fields,
    },
};

#[test]
fn zone_outlines_boundary_sign_saturation_and_bfs_dilation() {
    // Grille 16x16 : moitié gauche classe 1, moitié droite classe 2, bordure extérieure neutre (-1).
    let size = 16usize;
    let mut classes = vec![-1i8; size * size];
    for y in 2..14 {
        for x in 2..8 {
            classes[y * size + x] = 1;
        }
        for x in 8..14 {
            classes[y * size + x] = 2;
        }
    }
    let field = signed_zone_field(&classes, size, 4.0).unwrap();
    assert_eq!(field.len(), size * size);
    // Juste à gauche de la frontière (x=7, y=8) : classe 1 < classe 2 -> -0.5.
    assert_eq!(field[8 * size + 7], -0.5);
    // Juste à droite de la frontière (x=8, y=8) : classe 2 > classe 1 -> +0.5.
    assert_eq!(field[8 * size + 8], 0.5);
    // Loin de la frontière (x=2, y=8) : distance 5.5 saturée à -4.0 (wait: r=4 => non touché -> +4.0).
    assert_eq!(field[8 * size + 2], 4.0);
    // À x=4, y=8 : |4 - 7.5| = 3.5 <= 4 -> -3.5.
    assert_eq!(field[8 * size + 4], -3.5);
    // Dilatation BFS sur cellule neutre juste au-dessus de (x=7, y=2) : reprend -0.5.
    assert_eq!(field[size + 7], -0.5);
    assert_eq!(field[size + 8], 0.5);

    // Mode produit avec classe 2 (usage) produit limit + usual.
    let zf = zone_fields(&classes, size, ZoneOutlineMode::Product, DEFAULT_REACH).unwrap();
    assert!(zf.usual.is_some());
    assert_eq!(zf.limit.len(), size * size);

    // Classes helpers
    let mask = [0u8, 1, 2, 0];
    assert_eq!(zone_classes_all(&mask), vec![-1, 1, 2, -1]);
    let mut allowed = [0u8; 256];
    allowed[1] = 1;
    allowed[2] = 2;
    assert_eq!(
        zone_classes_product(&mask, &allowed, None, 0).unwrap(),
        vec![-1, 1, 2, -1]
    );
}

#[test]
fn hair_skull_ellipsoid_center_interior_and_cap() {
    let columns = 8usize;
    let rows = 4usize;
    let nodes = columns * (rows + 1);
    let envelope = vec![0.08f64; nodes];
    let offsets = vec![0.0f64; nodes * 3];
    // Un ellipsoïde d'oreille droite centré en (0.10, 0.0, 0.0), rayons (0.02, 0.03, 0.015), side = +1.
    let exclusions = vec![0.10, 0.0, 0.0, 0.02, 0.03, 0.015, 1.0];
    let guard = FibreSkullGuard {
        centre: [0.0, 0.0, 0.0],
        columns,
        rows,
        max_polar: 1.85,
        envelope: &envelope,
        offsets: &offsets,
        exclusions: &exclusions,
        exclusion_count: 1,
        to_root: [
            1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
        ],
        from_root_linear: [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0],
        clearance: 0.001,
        maximum_push: 0.05,
    };

    // 1. Centre exact de l'ellipsoïde (d2 < 1e-12) : poussé exactement de erx = 0.02 selon +X.
    let mut out = [0.0; 3];
    assert!(resolve_skull_exclusion(0.10, 0.0, 0.0, &guard, &mut out).unwrap());
    assert!((out[0] - 0.02).abs() < 1e-12);
    assert!(out[1].abs() < 1e-12 && out[2].abs() < 1e-12);

    // 2. Point interne côté crâne (lx < 0) : redirigé hors de la tête (+X) et sort sur la surface de l'ellipsoïde.
    assert!(resolve_skull_exclusion(0.092, 0.005, 0.002, &guard, &mut out).unwrap());
    assert!(out[0] > 0.0);
    let nx = (0.092 + out[0] - 0.10) / 0.02;
    let ny = (0.005 + out[1]) / 0.03;
    let nz = (0.002 + out[2]) / 0.015;
    let surface_d2 = nx * nx + ny * ny + nz * nz;
    assert!((surface_d2 - 1.0).abs() < 1e-9, "surface_d2={surface_d2}");

    // 3. Plafond global maximumPush respecté même quand crâne + ellipsoïde poussent tous deux.
    let mut capped_guard = guard;
    capped_guard.maximum_push = 0.005;
    assert!(resolve_skull_exclusion(0.08, 0.0, 0.0, &capped_guard, &mut out).unwrap());
    let norm = (out[0] * out[0] + out[1] * out[1] + out[2] * out[2]).sqrt();
    assert!(norm <= 0.005 + 1e-12);

    // 4. fit_fibre_buffers : vérifie translation, rotation quaternion, tangentes Int16 et comptage des poussées.
    let binding = HairCardBinding {
        indices: &[0, 1, 2],
        weights: &[0.5, 0.3, 0.2],
    };
    let source_rest = [0.0f32; 9];
    let source = [0.01f32, 0.0, 0.0, 0.01, 0.0, 0.0, 0.01, 0.0, 0.0];
    // Rotation 90° autour de Z : q = (0, 0, sin(pi/4), cos(pi/4)).
    let s = core::f32::consts::FRAC_1_SQRT_2;
    let rotations = [0.0, 0.0, s, s, 0.0, 0.0, s, s, 0.0, 0.0, s, s];
    let rest = [0.09f32, 0.0, 0.0, 0.09, 0.0, 0.0, 0.09, 0.0, 0.0];
    let normals = [1.0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    let tangents = [
        0.0f32, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0,
    ];
    let mut output = [0.0f32; 9];
    let mut out_normals = [0.0f32; 9];
    let mut out_tangents = [0i16; 12];
    let pushed = fit_fibre_buffers(
        binding,
        &source,
        &source_rest,
        &rotations,
        &rest,
        &normals,
        Some(&tangents),
        &mut output,
        &mut out_normals,
        Some(OutTangents::I16(&mut out_tangents)),
        Some(&guard),
    )
    .unwrap();
    assert_eq!(pushed, 1);
    // rest 0.09 + dx 0.01 = 0.10 (centre ellipsoïde) + push 0.02 = 0.12
    assert!((output[0] - 0.12).abs() < 1e-6);
    // normale (1,0,0) tournée de +90° autour de Z -> (0,1,0)
    assert!(out_normals[0].abs() < 1e-6 && (out_normals[1] - 1.0).abs() < 1e-6);
    // tangente (0,1,0) tournée de +90° autour de Z -> (-1,0,0) => -32767
    assert_eq!(out_tangents[0], -32767);
    assert_eq!(out_tangents[1], 0);
}

#[test]
fn bvh_matches_brute_force_and_moller_trumbore_barycentrics() {
    // Grille ondulée 12x12 = 288 triangles
    let grid = 12usize;
    let mut positions = Vec::with_capacity((grid + 1) * (grid + 1) * 3);
    for y in 0..=grid {
        for x in 0..=grid {
            let fx = x as f32 / grid as f32 - 0.5;
            let fy = y as f32 / grid as f32 - 0.5;
            let fz = 0.08 * (fx * 6.0).sin() * (fy * 5.0).cos();
            positions.extend_from_slice(&[fx, fy, fz]);
        }
    }
    let mut indices = Vec::with_capacity(grid * grid * 6);
    for y in 0..grid {
        for x in 0..grid {
            let i0 = (y * (grid + 1) + x) as u32;
            let i1 = i0 + 1;
            let i2 = i0 + (grid + 1) as u32;
            let i3 = i2 + 1;
            indices.extend_from_slice(&[i0, i1, i3, i0, i3, i2]);
        }
    }
    let bvh = Bvh::build(&positions, Some(&indices), 1e-7).unwrap();
    assert_eq!(bvh.triangle_count(), grid * grid * 2);

    // Vérifier 64 rayons contre force brute
    for k in 0..64 {
        let u = ((k % 8) as f64 + 0.37) / 8.0 - 0.5;
        let v = ((k / 8) as f64 + 0.29) / 8.0 - 0.5;
        let ray = Ray {
            origin: [u, v, 1.0],
            direction: [0.02, -0.01, -1.0],
            near: 0.0,
            far: 10.0,
        };
        let hit = bvh
            .raycast_closest(&positions, Some(&indices), ray, Side::Front)
            .unwrap()
            .expect("rayon doit toucher la grille");

        // Vérifier que les barycentriques reconstruisent exactement le point d'impact
        let t = hit.triangle_index as usize;
        let v0 = [
            positions[indices[t * 3] as usize * 3] as f64,
            positions[indices[t * 3] as usize * 3 + 1] as f64,
            positions[indices[t * 3] as usize * 3 + 2] as f64,
        ];
        let v1 = [
            positions[indices[t * 3 + 1] as usize * 3] as f64,
            positions[indices[t * 3 + 1] as usize * 3 + 1] as f64,
            positions[indices[t * 3 + 1] as usize * 3 + 2] as f64,
        ];
        let v2 = [
            positions[indices[t * 3 + 2] as usize * 3] as f64,
            positions[indices[t * 3 + 2] as usize * 3 + 1] as f64,
            positions[indices[t * 3 + 2] as usize * 3 + 2] as f64,
        ];
        let [w0, w1, w2] = hit.barycentric;
        assert!((w0 + w1 + w2 - 1.0).abs() < 1e-12);
        for a in 0..3 {
            let recon = w0 * v0[a] + w1 * v1[a] + w2 * v2[a];
            assert!((recon - hit.point[a]).abs() < 1e-12);
        }

        // Comparaison force brute
        let mut best_t = f64::INFINITY;
        let mut best_tri = u32::MAX;
        for tri in 0..bvh.triangle_count() {
            let a = indices[tri * 3] as usize * 3;
            let b = indices[tri * 3 + 1] as usize * 3;
            let c = indices[tri * 3 + 2] as usize * 3;
            if let Some((dist, _, _)) = intersect_triangle(
                &ray,
                [
                    positions[a] as f64,
                    positions[a + 1] as f64,
                    positions[a + 2] as f64,
                ],
                [
                    positions[b] as f64,
                    positions[b + 1] as f64,
                    positions[b + 2] as f64,
                ],
                [
                    positions[c] as f64,
                    positions[c + 1] as f64,
                    positions[c + 2] as f64,
                ],
                Side::Front,
                best_t,
            ) {
                best_t = dist;
                best_tri = tri as u32;
            }
        }
        assert_eq!(hit.triangle_index, best_tri);
        assert!((hit.distance - best_t).abs() < 1e-12);
    }

    // Back-face culling
    let back_ray = Ray {
        origin: [0.0, 0.0, -1.0],
        direction: [0.0, 0.0, 1.0],
        near: 0.0,
        far: 10.0,
    };
    assert!(
        bvh.raycast_closest(&positions, Some(&indices), back_ray, Side::Front)
            .unwrap()
            .is_none()
    );
    let back_hit = bvh
        .raycast_closest(&positions, Some(&indices), back_ray, Side::Double)
        .unwrap()
        .unwrap();
    assert!(back_hit.back_face);
}

#[test]
fn face_shape_deform_and_smooth_normals() {
    let base_pos = [0.0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0];
    let base_norm = [0.0f32, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0];
    let base_tan = [
        1.0f32, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, -1.0,
    ];

    // Champ morphologique : étirement +100 % sur X (dx = x, J_xx = 1)
    let mut field = vec![0.0f32; 3 * 12];
    for i in 0..3 {
        field[i * 12] = base_pos[i * 3];
        field[i * 12 + 3] = 1.0; // d(dx)/dx = 1
    }
    let id4 = [
        1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
    ];
    let id3 = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];
    let mut out_pos = [0.0f32; 9];
    let mut out_norm = [0.0f32; 9];
    let mut out_tan = [0.0f32; 12];
    deform_face_buffers(
        &mut out_pos,
        &mut out_norm,
        Some(&mut out_tan),
        &base_pos,
        &base_norm,
        Some(&base_tan),
        &[&field],
        &[0.5],
        &id4,
        &id3,
    )
    .unwrap();
    assert!((out_pos[3] - 1.5).abs() < 1e-6);
    assert!((out_norm[2] - 1.0).abs() < 1e-6);
    assert!((out_tan[0] - 1.0).abs() < 1e-6 && out_tan[11] == -1.0);

    // apply_morph_displacements + recompute_smooth_normals sur un carré incliné
    let disp = [0.0f32, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0];
    apply_morph_displacements(&base_pos, &[&disp], &[1.0], &mut out_pos).unwrap();
    recompute_smooth_normals(&out_pos, Some(&[0, 1, 2]), &mut out_norm).unwrap();
    // v0=(0,0,0), v1=(1,0,1), v2=(0,1,0) => e1=(1,0,1), e2=(0,1,0) => e1×e2 = (-1, 0, 1)/sqrt(2)
    let inv = core::f32::consts::FRAC_1_SQRT_2;
    assert!((out_norm[0] + inv).abs() < 1e-6);
    assert!(out_norm[1].abs() < 1e-6);
    assert!((out_norm[2] - inv).abs() < 1e-6);
}
