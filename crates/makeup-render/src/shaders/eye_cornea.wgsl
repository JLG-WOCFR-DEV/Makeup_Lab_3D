// Pipeline Yeux & Cornée + Hétérochromie + Ménisque lacrymal WGSL (Lot 38b).
// Aligné sur `apps/web-studio/src/eye-shading.ts` (`eye-shading-v2`),
// `apps/web-studio/src/eye-color.ts` (`eye-color-v3`, hétérochromie gauche `+X` / droite `-X`),
// et `apps/web-studio/src/eye-surround.ts` (`tear-meniscus-v1`).

const PI: f32 = 3.14159265359;

struct EyeUniform {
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
    // Teinte iris linéaire œil gauche (+X) : (r, g, b, amount)
    left_iris_tint: vec4<f32>,
    // Teinte iris linéaire œil droit (-X) : (r, g, b, amount)
    right_iris_tint: vec4<f32>,
    // (cornea_radius_uv, iris_depth, cornea_ior, tear_ior)
    cornea_params: vec4<f32>,
    // (mean_luminance, max_detail, limbus_strength, sclera_roughness)
    iris_params: vec4<f32>,
    // (meniscus_strength, meniscus_lower, meniscus_band_y, meniscus_band_width)
    meniscus_params: vec4<f32>,
    // (cornea_roughness, sclera_tear_roughness, upper_lid_shade, tonemap_mode)
    misc_params: vec4<f32>,
    // (axis_x, axis_y, axis_z, up_v)
    optical_axis: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: EyeUniform;
@group(0) @binding(1) var eye_sampler: sampler;
@group(0) @binding(2) var eye_albedo_tex: texture_2d<f32>;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    // +1.0 = œil gauche (+X), -1.0 = œil droit (-X)
    @location(3) eye_side: f32,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) eye_side: f32,
    @location(4) local_pos: vec3<f32>,
};

@vertex
fn vs_main(v: VertexIn) -> VertexOut {
    var out: VertexOut;
    let world_p = u.model * vec4<f32>(v.position, 1.0);
    out.clip_pos = u.view_proj * world_p;
    out.world_pos = world_p.xyz;
    let normal_mat = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
    out.world_normal = normalize(normal_mat * v.normal);
    out.uv = v.uv;
    out.eye_side = v.eye_side;
    out.local_pos = v.position;
    return out;
}

fn dielectric_f0(ior: f32) -> f32 {
    let r = (ior - 1.0) / (ior + 1.0);
    return r * r;
}

fn f_schlick_scalar(cos_theta: f32, f0: f32) -> f32 {
    let c = clamp(1.0 - clamp(cos_theta, 0.0, 1.0), 0.0, 1.0);
    let c2 = c * c;
    return f0 + (1.0 - f0) * (c2 * c2 * c);
}

fn d_ggx(n_dot_h: f32, roughness: f32) -> f32 {
    let a = max(roughness * roughness, 1e-4);
    let a2 = a * a;
    let denom = n_dot_h * n_dot_h * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-6);
}

fn g_schlick_ggx(n_dot_x: f32, roughness: f32) -> f32 {
    let r = roughness + 1.0;
    let k = (r * r) / 8.0;
    return n_dot_x / max(n_dot_x * (1.0 - k) + k, 1e-6);
}

fn g_smith(n_dot_v: f32, n_dot_l: f32, roughness: f32) -> f32 {
    return g_schlick_ggx(n_dot_v, roughness) * g_schlick_ggx(n_dot_l, roughness);
}

fn eval_studio_env(r_dir: vec3<f32>) -> vec3<f32> {
    let hemi = clamp(r_dir.y * 0.5 + 0.5, 0.0, 1.0);
    var env = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi);
    // Reflet softbox studio synthétique pour un éclat cornéen réaliste hors cubemap.
    let key_dot = max(dot(r_dir, normalize(u.key_dir.xyz)), 0.0);
    let fill_dot = max(dot(r_dir, normalize(u.fill_dir.xyz)), 0.0);
    env = env + u.key_color.rgb * pow(key_dot, 96.0) * 1.4;
    env = env + u.fill_color.rgb * pow(fill_dot, 48.0) * 0.55;
    return env;
}

fn eval_eye_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    n_sub: vec3<f32>,
    n_dome: vec3<f32>,
    n_meniscus: vec3<f32>,
    v: vec3<f32>,
    albedo: vec3<f32>,
    cornea_f0: f32,
    cornea_roughness: f32,
    meniscus_weight: f32,
    tear_f0: f32,
) -> vec3<f32> {
    let n_sub_l = max(dot(n_sub, l_dir), 0.0);
    let n_dome_l = max(dot(n_dome, l_dir), 0.0);
    let n_dome_v = max(dot(n_dome, v), 1e-4);
    let h = normalize(l_dir + v);
    let n_dome_h = max(dot(n_dome, h), 0.0);
    let v_dot_h = max(dot(v, h), 0.0);

    // Couche 1 : substrat iris/sclère submergé (pas de second spéculaire plastique).
    let f_coat = f_schlick_scalar(v_dot_h, cornea_f0);
    let diffuse = (1.0 - f_coat) * (albedo / PI) * n_sub_l;

    // Couche 2 : cornée claire / film lacrymal GGX fin + Fresnel Schlick.
    let d = d_ggx(n_dome_h, cornea_roughness);
    let g = g_smith(n_dome_v, n_dome_l, cornea_roughness);
    let cornea_spec = vec3<f32>(f_coat * (d * g / max(4.0 * n_dome_v * n_dome_l, 1e-4)) * n_dome_l);

    // Couche 3 : ménisque lacrymal en bord inférieur (reflet aqueux concave fin `tear-meniscus-v1`).
    var meniscus_spec = vec3<f32>(0.0);
    if meniscus_weight > 0.001 {
        let nm_l = max(dot(n_meniscus, l_dir), 0.0);
        let nm_v = max(dot(n_meniscus, v), 1e-4);
        let nm_h = max(dot(n_meniscus, h), 0.0);
        let fm = f_schlick_scalar(v_dot_h, max(tear_f0, 0.04));
        let dm = d_ggx(nm_h, 0.085);
        let gm = g_smith(nm_v, nm_l, 0.085);
        meniscus_spec = vec3<f32>(fm * (dm * gm / max(4.0 * nm_v * nm_l, 1e-4)) * nm_l * meniscus_weight * 0.65);
    }

    return (diffuse + cornea_spec + meniscus_spec) * l_radiance;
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

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let cornea_r = u.cornea_params.x;
    let iris_depth = u.cornea_params.y;
    let cornea_ior = u.cornea_params.z;
    let tear_ior = u.cornea_params.w;

    let mean_lum = max(u.iris_params.x, 1e-3);
    let max_detail = u.iris_params.y;
    let limbus_strength = u.iris_params.z;

    let meniscus_strength = u.meniscus_params.x;
    let meniscus_lower = u.meniscus_params.y;
    let meniscus_band_y = u.meniscus_params.z;
    let meniscus_band_w = max(u.meniscus_params.w, 1e-3);

    let cornea_roughness = u.misc_params.x;
    let sclera_tear_roughness = u.misc_params.y;
    let upper_lid_shade = u.misc_params.z;
    let up_v = u.optical_axis.w;

    let n_dome = normalize(in.world_normal);
    let v = normalize(u.camera_exposure.xyz - in.world_pos);
    let normal_mat = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
    let axis = normalize(normal_mat * u.optical_axis.xyz);

    // 1. Masque cornéen et parallaxe de réfraction sur le plan de l'iris (`eye-shading-v2`).
    let centred = in.uv - vec2<f32>(0.5, 0.5);
    let radius = length(centred);
    let cornea = 1.0 - smoothstep(cornea_r * 0.90, cornea_r * 1.04, radius);

    let r_norm = radius / max(cornea_r, 1e-4);
    let depth = iris_depth * max(1.0 - r_norm * r_norm, 0.0);
    let refracted = refract(-v, n_dome, 1.0 / max(cornea_ior, 1.01));
    let along = max(-dot(refracted, axis), 0.25);
    let lateral = refracted * (depth / along) + axis * depth;

    // Projection latérale sur une base locale orthogonale à l'axe optique.
    let ref_up = vec3<f32>(0.0, 1.0, 0.0);
    let right_axis = normalize(cross(ref_up, axis));
    let up_axis = normalize(cross(axis, right_axis));
    let uv_offset = vec2<f32>(dot(lateral, right_axis), dot(lateral, up_axis) * up_v) * (0.22 * cornea);
    let iris_uv = clamp(in.uv + uv_offset, vec2<f32>(0.001), vec2<f32>(0.999));

    // 2. Sélection hétérochromie : œil gauche (+X, eye_side >= 0) vs œil droit (-X, eye_side < 0).
    let is_left = select(in.local_pos.x >= 0.0, in.eye_side >= 0.0, abs(in.eye_side) > 0.1);
    let tint = select(u.right_iris_tint, u.left_iris_tint, is_left);

    let base = textureSample(eye_albedo_tex, eye_sampler, iris_uv).rgb;
    let iris_radius = length(iris_uv - vec2<f32>(0.5, 0.5));
    let grey = dot(base, vec3<f32>(0.2126, 0.7152, 0.0722));
    let iris_mask = (1.0 - smoothstep(0.135, 0.15, iris_radius)) * clamp(tint.a, 0.0, 1.0);
    let rim_mask = (1.0 - smoothstep(0.15, 0.17, iris_radius)) * clamp(tint.a, 0.0, 1.0);
    let detail = min(grey / mean_lum, max_detail);
    let recolored = mix(mix(base, vec3<f32>(grey), rim_mask), tint.rgb * detail, iris_mask);

    // 3. Anneau limbique (`0.88..0.96..1.03`) et ombre douce de paupière supérieure.
    let ring = smoothstep(0.88, 0.96, r_norm) * (1.0 - smoothstep(0.96, 1.03, r_norm));
    let lid = smoothstep(0.02, 0.13, centred.y * up_v) * upper_lid_shade;
    let albedo = recolored * (1.0 - min(ring * limbus_strength + lid, 0.92));

    // 4. Normale de substrat (iris plat face à l'axe optique) + cornée/larmes.
    let n_sub = normalize(mix(n_dome, axis, cornea));
    let f0_cornea = dielectric_f0(cornea_ior);
    let f0_tear = dielectric_f0(tear_ior);
    let coat_f0 = mix(f0_tear, f0_cornea, cornea);
    let coat_roughness = mix(sclera_tear_roughness, cornea_roughness, cornea);

    // 5. Bande de ménisque lacrymal en bord inférieur (`tear-meniscus-v1`).
    let y_signed = centred.y * up_v;
    let band_dist = abs(y_signed - meniscus_band_y) / meniscus_band_w;
    let band_horiz = 1.0 - smoothstep(0.18, 0.34, abs(centred.x));
    let band_mask = exp(-band_dist * band_dist * 1.8) * band_horiz;
    // Renforcement au coin interne (bord le plus proche du plan médian X = 0).
    let inner_boost = 1.0 + 0.5 * (1.0 - smoothstep(0.0, 0.22, abs(in.local_pos.x)));
    let meniscus_weight = clamp(band_mask * meniscus_strength * meniscus_lower * inner_boost, 0.0, 2.0);
    // Profil concave du ménisque au bord de la paupière inférieure : oriente la normale vers le haut/avant.
    let meniscus_tilt = normalize(n_dome + up_axis * 0.85 + axis * 0.35);
    let n_meniscus = normalize(mix(n_dome, meniscus_tilt, 0.85));

    // 6. Éclairage studio 3 points + environnement réfléchi (Fresnel Schlick).
    var radiance = vec3<f32>(0.0);
    radiance = radiance + eval_eye_light(
        normalize(u.key_dir.xyz),
        u.key_color.rgb * u.key_dir.w,
        n_sub,
        n_dome,
        n_meniscus,
        v,
        albedo,
        coat_f0,
        coat_roughness,
        meniscus_weight,
        f0_tear,
    );
    radiance = radiance + eval_eye_light(
        normalize(u.fill_dir.xyz),
        u.fill_color.rgb * u.fill_dir.w,
        n_sub,
        n_dome,
        n_meniscus,
        v,
        albedo,
        coat_f0,
        coat_roughness,
        meniscus_weight,
        f0_tear,
    );
    radiance = radiance + eval_eye_light(
        normalize(u.rim_dir.xyz),
        u.rim_color.rgb * u.rim_dir.w,
        n_sub,
        n_dome,
        n_meniscus,
        v,
        albedo,
        coat_f0,
        coat_roughness,
        meniscus_weight,
        f0_tear,
    );

    let hemi = clamp(n_sub.y * 0.5 + 0.5, 0.0, 1.0);
    let f_view = f_schlick_scalar(max(dot(n_dome, v), 0.0), coat_f0);
    let ambient_diff = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi) * albedo * (1.0 - f_view);
    let r_view = reflect(-v, n_dome);
    let env_spec = eval_studio_env(r_view) * f_view;
    let r_meniscus = reflect(-v, n_meniscus);
    let env_meniscus = eval_studio_env(r_meniscus)
        * (f_schlick_scalar(max(dot(n_meniscus, v), 0.0), f0_tear) + 0.08)
        * meniscus_weight
        * 0.55;

    let hdr = (radiance + ambient_diff + env_spec + env_meniscus) * u.camera_exposure.w;
    let mapped = select(tonemap_neutral(hdr), tonemap_agx(hdr), u.misc_params.w > 0.5);
    return vec4<f32>(linear_to_srgb(mapped), 1.0);
}
