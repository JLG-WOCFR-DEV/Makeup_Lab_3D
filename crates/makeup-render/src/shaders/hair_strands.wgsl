// Pipeline « vraies mèches 3D » orientées caméra en vertex shader (Lot 42a).
// Compatible `HairUniform` (`HairMaterialUniform`), MSAA 4× alpha-to-coverage et
// cible `DynamicRenderTarget` à profondeur partagée :
//   - Expansion ruban perpendiculaire à la tangente et à la direction vue (`normalize(cross(T, V))`)
//   - Largeur minimale anti-aliasing en espace écran (évite le scintillement des fibres fines)
//   - Shading Marschner / Kajiya-Kay (`R` cuticule + `TRT` interne teinté + `TT` contre-jour)
//   - Absorption mélanine (eumélanine + phéomélanine + coloration optionnelle)
//   - Fondu racine doux + ombrage de profondeur racine/intérieure + passe profondeur `fs_depth` (`R32Float`).

const PI: f32 = 3.14159265359;
const SQRT_2PI: f32 = 2.50662827463;
const SQRT_2: f32 = 1.41421356237;
const MEAN_CHORD: f32 = 1.57079632679;
const EUMELANIN_SIGMA: vec3<f32> = vec3<f32>(0.419, 0.697, 1.37);
const PHEOMELANIN_SIGMA: vec3<f32> = vec3<f32>(0.187, 0.400, 1.05);

struct StrandHairUniform {
    view_proj: mat4x4<f32>,
    model: mat4x4<f32>,
    // (cam_x, cam_y, cam_z, exposure)
    camera_exposure: vec4<f32>,
    // (dir_x, dir_y, dir_z, intensity)
    key_dir: vec4<f32>,
    key_color: vec4<f32>,
    fill_dir: vec4<f32>,
    fill_color: vec4<f32>,
    rim_dir: vec4<f32>,
    rim_color: vec4<f32>,
    ambient_sky: vec4<f32>,
    ambient_ground: vec4<f32>,
    // (eumelanin, pheomelanin, dye_weight, ior)
    melanin_params: vec4<f32>,
    // (dye_r, dye_g, dye_b, root_darken)
    tint_rgb: vec4<f32>,
    // (roughness, r_intensity, trt_intensity, tt_intensity)
    lobe_params: vec4<f32>,
    // (cuticle_shift, micro_variation, root_fade_extent, tip_tt_boost)
    cuticle_params: vec4<f32>,
    // (alpha_to_coverage, alpha_cutoff, coverage_edge, tonemap_mode)
    coverage_params: vec4<f32>,
    // (viewport_width, viewport_height, min_pixel_width, width_scale)
    screen_params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: StrandHairUniform;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) side: f32,
    // (tangent.x, tangent.y, tangent.z, root_to_tip t in [0, 1])
    @location(2) tangent_t: vec4<f32>,
    // (half_width_world, seed_variation in [0, 1], depth_ao in [0, 1], strand_opacity in [0, 1])
    @location(3) strand_params: vec4<f32>,
    // (fiber_r, fiber_g, fiber_b, fiber_color_weight)
    @location(4) color_weight: vec4<f32>,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) tangent: vec3<f32>,
    @location(2) side_dir: vec3<f32>,
    // (across in [-1, 1], t in [0, 1], seed_variation, depth_ao)
    @location(3) strand_info: vec4<f32>,
    // (aa_coverage_scale, strand_opacity, 0.0, 0.0)
    @location(4) aa_opacity: vec4<f32>,
    @location(5) fiber_color: vec4<f32>,
};

@vertex
fn vs_main(v: VertexIn) -> VertexOut {
    var out: VertexOut;

    let world_center = (u.model * vec4<f32>(v.position, 1.0)).xyz;
    let normal_mat = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
    let t_raw = normal_mat * v.tangent_t.xyz;
    let t_len = length(t_raw);
    let tangent = select(vec3<f32>(0.0, -1.0, 0.0), t_raw / t_len, t_len > 1e-6);

    let to_cam = u.camera_exposure.xyz - world_center;
    let cam_len = length(to_cam);
    let view_dir = select(vec3<f32>(0.0, 0.0, 1.0), to_cam / cam_len, cam_len > 1e-5);

    var side_raw = cross(tangent, view_dir);
    let side_len = length(side_raw);
    var side_dir: vec3<f32>;
    if side_len < 1e-4 {
        let up_ref = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(tangent.y) > 0.9);
        side_dir = normalize(cross(tangent, up_ref));
    } else {
        side_dir = side_raw / side_len;
    }

    let t = clamp(v.tangent_t.w, 0.0, 1.0);
    let taper = mix(1.0, 0.38, smoothstep(0.55, 1.0, t));
    let width_scale = max(u.screen_params.w, 0.1);
    let base_half_width = max(v.strand_params.x, 1e-5) * taper * width_scale;

    // Largeur minimale anti-aliasing en espace écran : évite le scintillement sous-pixel.
    let vp_size = max(u.screen_params.xy, vec2<f32>(64.0, 64.0));
    let center_clip = u.view_proj * vec4<f32>(world_center, 1.0);
    let probe_step = 0.01;
    let probe_clip = u.view_proj * vec4<f32>(world_center + side_dir * probe_step, 1.0);
    let ndc_center = center_clip.xy / max(abs(center_clip.w), 1e-4);
    let ndc_probe = probe_clip.xy / max(abs(probe_clip.w), 1e-4);
    let px_per_probe = length((ndc_probe - ndc_center) * 0.5 * vp_size);
    let world_per_pixel = probe_step / max(px_per_probe, 1e-4);

    let min_half_px = max(u.screen_params.z, 0.70) * 0.5;
    let min_half_world = min_half_px * world_per_pixel;
    let expanded_half_width = max(base_half_width, min_half_world);
    let aa_coverage_scale = clamp(base_half_width / max(expanded_half_width, 1e-6), 0.78, 1.0);

    let displaced_world = world_center + side_dir * (v.side * expanded_half_width);
    out.clip_pos = u.view_proj * vec4<f32>(displaced_world, 1.0);
    out.world_pos = displaced_world;
    out.tangent = tangent;
    out.side_dir = side_dir;
    out.strand_info = vec4<f32>(v.side, t, v.strand_params.y, v.strand_params.z);
    out.aa_opacity = vec4<f32>(aa_coverage_scale, v.strand_params.w, 0.0, 0.0);
    out.fiber_color = v.color_weight;
    return out;
}

fn gaussian_lobe(width: f32, x: f32) -> f32 {
    let w = max(width, 0.002);
    return exp(-(x * x) / (2.0 * w * w)) / (w * SQRT_2PI);
}

fn hair_fresnel(cos_theta: f32, ior: f32) -> f32 {
    let r = (1.0 - ior) / (1.0 + ior);
    let f0 = r * r;
    let c = clamp(1.0 - clamp(cos_theta, 0.0, 1.0), 0.0, 1.0);
    let c2 = c * c;
    return f0 + (1.0 - f0) * (c2 * c2 * c);
}

fn eval_strand_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    fibre: vec3<f32>,
    v: vec3<f32>,
    sigma: vec3<f32>,
    width: f32,
    shift: f32,
    ior: f32,
    tip_weight: f32,
    tip_tt_boost: f32,
    backward_albedo: vec3<f32>,
    r_gain: f32,
    trt_gain: f32,
    tt_gain: f32,
) -> vec3<f32> {
    let sin_l = clamp(dot(fibre, l_dir), -0.999, 0.999);
    let sin_v = clamp(dot(fibre, v), -0.999, 0.999);
    let cos_d = max(cos(abs(asin(sin_v) - asin(sin_l)) * 0.5), 0.05);

    let lp = l_dir - fibre * sin_l;
    let vp = v - fibre * sin_v;
    let denom = max(sqrt(dot(lp, lp) * dot(vp, vp)), 1e-4);
    let cos_phi = clamp(dot(lp, vp) / denom, -1.0, 1.0);
    let cos_half_phi = sqrt(clamp(cos_phi * 0.5 + 0.5, 0.0, 1.0));

    let theta = sin_l + sin_v;
    let variance = width * width;

    // Lobe R : réflexion primaire sur la cuticule (décalée vers la racine, achromatique).
    let m_r = gaussian_lobe(max(variance * SQRT_2 * cos_half_phi, 0.002), theta + shift * 2.0);
    let f_r = hair_fresnel(sqrt(clamp(dot(l_dir, v) * 0.5 + 0.5, 0.0, 1.0)), ior);
    let lobe_r = vec3<f32>(m_r * (cos_half_phi * 0.25) * f_r * r_gain);

    // Lobe TT : transmission contre-jour renforcée sur pointes fines.
    let n_prime = 1.19 / cos_d + 0.36 * cos_d;
    let a = 1.0 / n_prime;
    let h = cos_half_phi * (a * (cos_phi * -0.8 + 0.6) + 1.0);
    let f_tt = hair_fresnel(cos_d * sqrt(clamp(1.0 - h * h, 0.0, 1.0)), ior);
    let chord_scale = mix(1.0, 0.78, tip_weight);
    let path_tt = (sqrt(clamp(1.0 - (h * a) * (h * a), 0.0, 1.0)) * 2.0 / cos_d) * chord_scale;
    let m_tt = gaussian_lobe(max(variance * 0.5, 0.002), theta - shift);
    let n_tt = exp(cos_phi * -3.65 - 3.98);
    let tt_trans = (1.0 - f_tt) * (1.0 - f_tt);
    let lobe_tt = exp(-sigma * path_tt)
        * (m_tt * n_tt * tt_trans * mix(1.0, 1.0 + tip_tt_boost, tip_weight) * tt_gain);

    // Lobe TRT : réflexion interne teintée (second reflet coloré Marschner).
    let f_trt = hair_fresnel(cos_d * 0.5, ior);
    let path_trt = sqrt(clamp(1.0 - a * a * 0.75, 0.0, 1.0)) * 4.0 / cos_d;
    let m_trt = gaussian_lobe(max(variance * 2.0, 0.004), theta - shift * 4.0);
    let n_trt = exp(cos_phi * 17.0 - 16.78);
    let trt_energy = (1.0 - f_trt) * (1.0 - f_trt) * f_trt;
    let lobe_trt = exp(-sigma * path_trt) * (m_trt * n_trt * trt_energy * trt_gain);

    // Diffusion multiple Kajiya-Kay enveloppée.
    let facing_raw = v - fibre * sin_v;
    let facing_len = length(facing_raw);
    let facing = select(vec3<f32>(0.0, 0.0, 1.0), facing_raw / facing_len, facing_len > 1e-4);
    let wrapped = clamp((dot(facing, l_dir) + 1.0) * 0.25, 0.0, 1.0);
    let kk_diff = mix(wrapped, 1.0 - abs(sin_l), 0.33) / PI;
    let diffuse = backward_albedo * kk_diff;

    return (lobe_r + lobe_tt + lobe_trt + diffuse) * l_radiance;
}

fn tonemap_neutral(color_in: vec3<f32>) -> vec3<f32> {
    let start_compression = 0.76;
    let desaturation = 0.15;
    let x = min(color_in.r, min(color_in.g, color_in.b));
    let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
    var color = color_in - vec3<f32>(offset);
    let peak = max(color.r, max(color.g, color.b));
    if peak < start_compression {
        return color;
    }
    let d = 1.0 - start_compression;
    let new_peak = 1.0 - d * d / (peak + d - start_compression);
    color = color * (new_peak / peak);
    let g = 1.0 - 1.0 / (desaturation * (peak - new_peak) + 1.0);
    return mix(color, vec3<f32>(new_peak), g);
}

fn agx_default_contrast_approx(x: vec3<f32>) -> vec3<f32> {
    let x2 = x * x;
    let x4 = x2 * x2;
    return 15.5 * x4 * x2
        - 40.14 * x4 * x
        + 31.96 * x4
        - 6.868 * x2 * x
        + 0.4298 * x2
        + 0.1191 * x
        - 0.00232;
}

fn tonemap_agx(color_in: vec3<f32>) -> vec3<f32> {
    let agx_mat = mat3x3<f32>(
        vec3<f32>(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
        vec3<f32>(0.0784335999999992, 0.878468636469772, 0.0784336),
        vec3<f32>(0.0792237451477643, 0.0791661274605434, 0.879142973793104),
    );
    let agx_mat_inv = mat3x3<f32>(
        vec3<f32>(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
        vec3<f32>(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
        vec3<f32>(-0.0990297440797205, -0.0989611768448433, 1.15107367264116),
    );
    let min_ev = -12.47393;
    let max_ev = 4.026069;
    var val = agx_mat * max(color_in, vec3<f32>(1e-10));
    val = clamp(log2(val), vec3<f32>(min_ev), vec3<f32>(max_ev));
    val = (val - vec3<f32>(min_ev)) / (max_ev - min_ev);
    val = agx_default_contrast_approx(val);
    val = agx_mat_inv * val;
    return clamp(val, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn linear_to_srgb_channel(c: f32) -> f32 {
    let x = clamp(c, 0.0, 1.0);
    if x <= 0.0031308 {
        return x * 12.92;
    }
    return 1.055 * pow(x, 1.0 / 2.4) - 0.055;
}

fn linear_to_srgb(rgb: vec3<f32>) -> vec3<f32> {
    return vec3<f32>(
        linear_to_srgb_channel(rgb.r),
        linear_to_srgb_channel(rgb.g),
        linear_to_srgb_channel(rgb.b),
    );
}

fn compute_strand_coverage(in: VertexOut) -> f32 {
    let across = abs(in.strand_info.x);
    let t = clamp(in.strand_info.y, 0.0, 1.0);
    // Cœur opaque sur le brin (évite le tramage MSAA 4× alpha-to-coverage dans la masse) et bord lissé.
    let edge_cov = 1.0 - smoothstep(0.74, 1.0, across);
    // Fondu racine léger (sans rendre le cuir chevelu translucide ou pointillé).
    let root_fade_extent = u.cuticle_params.z;
    let root_fade = select(
        1.0,
        mix(0.84, 1.0, smoothstep(0.0, root_fade_extent, t)),
        root_fade_extent > 1e-4,
    );
    // Effilement doux en toute fin de pointe.
    let tip_fade = 1.0 - 0.24 * smoothstep(0.86, 1.0, t);
    return clamp(
        edge_cov * root_fade * tip_fade * in.aa_opacity.x * in.aa_opacity.y,
        0.0,
        1.0,
    );
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let coverage = compute_strand_coverage(in);
    let use_a2c = u.coverage_params.x > 0.5;
    let alpha_cutoff = u.coverage_params.y;
    let coverage_edge = u.coverage_params.z;

    if use_a2c {
        if coverage < alpha_cutoff {
            discard;
        }
    } else {
        if coverage < max(alpha_cutoff, coverage_edge) {
            discard;
        }
    }

    let across = clamp(in.strand_info.x, -1.0, 1.0);
    let tip = clamp(in.strand_info.y, 0.0, 1.0);
    let seed_01 = clamp(in.strand_info.z, 0.0, 1.0);
    let depth_ao = clamp(in.strand_info.w, 0.22, 1.0);

    let fibre = normalize(in.tangent);
    let v = normalize(u.camera_exposure.xyz - in.world_pos);
    // Normale cylindrique reconstituée sur la section du brin (relief subtil sur chaque mèche).
    let face_cam = normalize(cross(in.side_dir, fibre));
    let cyl_z = sqrt(max(1.0 - across * across, 0.06));
    let n_cyl = normalize(face_cam * cyl_z + in.side_dir * across);

    // Absorption σa par eumélanine, phéomélanine, coloration, variation par fibre et assombrissement racine.
    let seed = seed_01 * 2.0 - 1.0;
    let micro_var = u.cuticle_params.y;
    let micro = (fract(seed_01 * 13.37 + 0.31) - 0.5) * 2.0 * micro_var;

    let eumelanin = max(u.melanin_params.x, 0.0);
    let pheomelanin = max(u.melanin_params.y, 0.0);
    let dye_weight = clamp(u.melanin_params.z, 0.0, 1.0);
    let ior = clamp(u.melanin_params.w, 1.2, 2.0);
    let root_darken = max(u.tint_rgb.w, 0.0);

    let root_factor = 1.0 + (1.0 - smoothstep(0.0, 0.30, tip)) * root_darken;
    let melanin_scale = max(1.0 + seed * 0.35 * micro_var, 0.15) * root_factor;
    var sigma_melanin = (EUMELANIN_SIGMA * (eumelanin * (1.0 + micro * 0.08))
        + PHEOMELANIN_SIGMA * (pheomelanin * (1.0 - micro * 0.12)))
        * melanin_scale;

    // Modulation chromatique relative optionnelle issue des couleurs par fibre du fichier `.hair`.
    let fiber_w = clamp(in.fiber_color.w, 0.0, 1.0);
    if fiber_w > 1e-3 {
        let fc = max(in.fiber_color.rgb, vec3<f32>(0.04));
        let luma = max(dot(fc, vec3<f32>(0.299, 0.587, 0.114)), 0.04);
        let rel_mod = clamp(vec3<f32>(luma) / fc, vec3<f32>(0.76), vec3<f32>(1.28));
        sigma_melanin = sigma_melanin * mix(vec3<f32>(1.0), rel_mod, fiber_w * 0.35);
    }

    let dye_albedo = clamp(u.tint_rgb.rgb, vec3<f32>(0.02), vec3<f32>(0.99));
    let sigma_dye = -log(dye_albedo) / MEAN_CHORD;
    let sigma = mix(sigma_melanin, sigma_dye, dye_weight);

    let base_roughness = clamp(u.lobe_params.x, 0.08, 0.85);
    let width = clamp(
        base_roughness * (1.0 + seed * 0.15 * micro_var) * (1.0 + micro * 0.10) * 1.16,
        0.08,
        0.95,
    );
    let shift = u.cuticle_params.x * (1.0 + seed * 0.5 * micro_var);

    let r0 = (1.0 - ior) / (1.0 + ior);
    let f0 = r0 * r0;
    let forward_albedo = exp(-sigma * MEAN_CHORD) * ((1.0 - f0) * (1.0 - f0));
    let backward_albedo = forward_albedo * forward_albedo * 0.30 + vec3<f32>(0.015);

    // Ombrage de profondeur racine & intérieur du volume de mèches.
    let root_ao = mix(0.62, 1.0, smoothstep(0.0, 0.28, tip));
    let occlusion = clamp(depth_ao * root_ao, 0.24, 1.0);

    let tip_weight = smoothstep(0.42, 1.0, tip);
    let tip_tt_boost = u.cuticle_params.w;
    let r_gain = u.lobe_params.y;
    let trt_gain = u.lobe_params.z;
    let tt_gain = u.lobe_params.w;

    var radiance = vec3<f32>(0.0);
    radiance = radiance + eval_strand_light(
        normalize(u.key_dir.xyz),
        u.key_color.rgb * u.key_dir.w,
        fibre,
        v,
        sigma,
        width,
        shift,
        ior,
        tip_weight,
        tip_tt_boost,
        backward_albedo,
        r_gain,
        trt_gain,
        tt_gain,
    );
    radiance = radiance + eval_strand_light(
        normalize(u.fill_dir.xyz),
        u.fill_color.rgb * u.fill_dir.w,
        fibre,
        v,
        sigma,
        width,
        shift,
        ior,
        tip_weight,
        tip_tt_boost,
        backward_albedo,
        r_gain,
        trt_gain,
        tt_gain,
    );
    radiance = radiance + eval_strand_light(
        normalize(u.rim_dir.xyz),
        u.rim_color.rgb * u.rim_dir.w,
        fibre,
        v,
        sigma,
        width,
        shift,
        ior,
        tip_weight,
        tip_tt_boost,
        backward_albedo,
        r_gain,
        trt_gain,
        tt_gain,
    );

    let hemi = clamp(n_cyl.y * 0.5 + 0.5, 0.0, 1.0);
    let env_diffuse = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi) * backward_albedo;
    let env_spec_tint = exp(-sigma * 3.3) * 0.30 + vec3<f32>(f0 * 2.0);
    let env_spec = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi) * env_spec_tint * 0.22;
    let hdr = (radiance + env_diffuse + env_spec) * occlusion * u.camera_exposure.w;

    let mapped = select(tonemap_neutral(hdr), tonemap_agx(hdr), u.coverage_params.w > 0.5);
    let out_alpha = select(1.0, coverage, use_a2c);
    return vec4<f32>(linear_to_srgb(mapped), out_alpha);
}

// Passe profondeur R32Float alignée sur la géométrie exacte des rubans orientés caméra.
@fragment
fn fs_depth(in: VertexOut) -> @location(0) f32 {
    let coverage = compute_strand_coverage(in);
    if coverage < u.coverage_params.y {
        discard;
    }
    return in.clip_pos.z;
}
