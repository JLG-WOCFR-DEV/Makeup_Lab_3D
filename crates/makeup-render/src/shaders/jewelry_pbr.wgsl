// Pipeline Strass & Bijoux PBR WGSL (`jewelry_pbr.wgsl`) — Lot 38b.
// Aligné sur `apps/web-studio/src/jewelry.ts` (`JEWELRY_METALS` : argent, or, or rose, titane noir)
// et `apps/web-studio/src/avatar-jewelry.ts` (mode gemme / strass : IOR élevé, dispersion chromatique
// RGB légère aux angles rasants, éclat spéculaire net).

const PI: f32 = 3.14159265359;

struct JewelryUniform {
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
    // (r, g, b, material_mode) : 0.0 = Métal PBR, 1.0 = Gemme / Strass
    base_color: vec4<f32>,
    // (metallic, roughness, ior, dispersion)
    pbr_params: vec4<f32>,
    // (sparkle_intensity, transmission, clearcoat, tonemap_mode)
    gem_params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: JewelryUniform;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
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
    return out;
}

fn dielectric_f0(ior: f32) -> f32 {
    let r = (ior - 1.0) / (ior + 1.0);
    return r * r;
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

fn f_schlick(cos_theta: f32, f0: vec3<f32>) -> vec3<f32> {
    let c = clamp(1.0 - clamp(cos_theta, 0.0, 1.0), 0.0, 1.0);
    let c2 = c * c;
    return f0 + (vec3<f32>(1.0) - f0) * (c2 * c2 * c);
}

// Environnement studio procédural à haut contraste (softboxes + horizon) pour révéler métaux et facettes.
fn studio_env_radiance(dir: vec3<f32>, sharpness: f32) -> vec3<f32> {
    let d = normalize(dir);
    let hemi = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    var col = mix(u.ambient_ground.rgb * 1.15, u.ambient_sky.rgb * 1.45, hemi);

    let key_dot = max(dot(d, normalize(u.key_dir.xyz)), 0.0);
    let fill_dot = max(dot(d, normalize(u.fill_dir.xyz)), 0.0);
    let rim_dot = max(dot(d, normalize(u.rim_dir.xyz)), 0.0);
    let exp_k = mix(10.0, 140.0, sharpness);
    let exp_f = mix(6.0, 64.0, sharpness);

    col = col + u.key_color.rgb * pow(key_dot, exp_k) * (1.4 + 2.2 * sharpness);
    col = col + u.fill_color.rgb * pow(fill_dot, exp_f) * (0.65 + 0.9 * sharpness);
    col = col + u.rim_color.rgb * pow(rim_dot, exp_f) * (0.85 + 1.1 * sharpness);

    // Bandes de studio douces pour des reflets métalliques et facettes brillants.
    let strip = smoothstep(0.52, 0.72, abs(sin(d.x * 5.2 + d.y * 3.4)));
    col = col + vec3<f32>(0.28, 0.29, 0.32) * strip * (0.35 + 0.65 * sharpness);
    return col;
}

fn eval_metal_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    n: vec3<f32>,
    v: vec3<f32>,
    albedo: vec3<f32>,
    metallic: f32,
    roughness: f32,
    f0_diel: f32,
) -> vec3<f32> {
    let n_dot_l = max(dot(n, l_dir), 0.0);
    let n_dot_v = max(dot(n, v), 1e-4);
    let h = normalize(l_dir + v);
    let n_dot_h = max(dot(n, h), 0.0);
    let v_dot_h = max(dot(v, h), 0.0);

    let f0 = mix(vec3<f32>(f0_diel), albedo, metallic);
    let fresnel = f_schlick(v_dot_h, f0);
    let kd = (vec3<f32>(1.0) - fresnel) * (1.0 - metallic);
    let diffuse = kd * (albedo / PI);

    let d = d_ggx(n_dot_h, roughness);
    let g = g_smith(n_dot_v, n_dot_l, roughness);
    let spec = fresnel * (d * g / max(4.0 * n_dot_v * n_dot_l, 1e-4));
    return (diffuse + spec) * n_dot_l * l_radiance;
}

fn eval_gem_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    n: vec3<f32>,
    v: vec3<f32>,
    tint: vec3<f32>,
    roughness: f32,
    ior: f32,
    dispersion: f32,
    sparkle: f32,
    transmission: f32,
) -> vec3<f32> {
    let n_dot_l = max(dot(n, l_dir), 0.0);
    let n_dot_v = max(dot(n, v), 1e-4);
    let h = normalize(l_dir + v);
    let n_dot_h = max(dot(n, h), 0.0);
    let v_dot_h = max(dot(v, h), 0.0);

    // Dispersion chromatique sur F0 et sur le vecteur de réflexion interne par canal RGB.
    let ior_r = max(ior - dispersion, 1.05);
    let ior_g = max(ior, 1.05);
    let ior_b = max(ior + dispersion, 1.05);
    let f0_rgb = vec3<f32>(dielectric_f0(ior_r), dielectric_f0(ior_g), dielectric_f0(ior_b));
    let fresnel = f_schlick(v_dot_h, f0_rgb);

    // Double lobe spéculaire net : lobe principal + micro-éclat diamant.
    let r_sharp = clamp(roughness * 0.45, 0.015, 0.4);
    let d1 = d_ggx(n_dot_h, roughness);
    let g1 = g_smith(n_dot_v, n_dot_l, roughness);
    let d2 = d_ggx(n_dot_h, r_sharp);
    let g2 = g_smith(n_dot_v, n_dot_l, r_sharp);
    let spec_main = fresnel * (d1 * g1 / max(4.0 * n_dot_v * n_dot_l, 1e-4));
    let spec_sparkle = fresnel * (d2 * g2 / max(4.0 * n_dot_v * n_dot_l, 1e-4)) * (0.45 * sparkle);

    // Feu interne chromatique sur facettes rasantes (réfraction RGB légèrement décalée).
    let grazing = pow(clamp(1.0 - n_dot_v, 0.0, 1.0), 2.2);
    let refr_r = refract(-v, n, 1.0 / ior_r);
    let refr_g = refract(-v, n, 1.0 / ior_g);
    let refr_b = refract(-v, n, 1.0 / ior_b);
    let fire_r = pow(max(dot(-refr_r, l_dir), 0.0), 18.0);
    let fire_g = pow(max(dot(-refr_g, l_dir), 0.0), 18.0);
    let fire_b = pow(max(dot(-refr_b, l_dir), 0.0), 18.0);
    let chromatic_fire = vec3<f32>(fire_r, fire_g, fire_b)
        * tint
        * (transmission * (0.55 + 1.8 * grazing) * sparkle);

    let body = (vec3<f32>(1.0) - fresnel) * (tint / PI) * (1.0 - 0.65 * transmission) * n_dot_l;
    return (body + (spec_main + spec_sparkle) * n_dot_l + chromatic_fire) * l_radiance;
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
    let n = normalize(in.world_normal);
    let v = normalize(u.camera_exposure.xyz - in.world_pos);
    let n_dot_v = max(dot(n, v), 1e-4);

    let albedo = u.base_color.rgb;
    let is_gem = u.base_color.w >= 0.5;
    let metallic = clamp(u.pbr_params.x, 0.0, 1.0);
    let roughness = clamp(u.pbr_params.y, 0.02, 0.95);
    let ior = clamp(u.pbr_params.z, 1.1, 3.0);
    let dispersion = clamp(u.pbr_params.w, 0.0, 0.25);

    let sparkle = max(u.gem_params.x, 0.0);
    let transmission = clamp(u.gem_params.y, 0.0, 1.0);
    let clearcoat = clamp(u.gem_params.z, 0.0, 1.0);

    var radiance = vec3<f32>(0.0);
    let sharpness = clamp(1.0 - roughness, 0.05, 0.98);
    let r_dir = reflect(-v, n);

    if is_gem {
        // Mode Gemme / Strass : IOR élevé + dispersion chromatique RGB rasante + éclat net.
        radiance = radiance + eval_gem_light(
            normalize(u.key_dir.xyz),
            u.key_color.rgb * u.key_dir.w,
            n,
            v,
            albedo,
            roughness,
            ior,
            dispersion,
            sparkle,
            transmission,
        );
        radiance = radiance + eval_gem_light(
            normalize(u.fill_dir.xyz),
            u.fill_color.rgb * u.fill_dir.w,
            n,
            v,
            albedo,
            roughness,
            ior,
            dispersion,
            sparkle,
            transmission,
        );
        radiance = radiance + eval_gem_light(
            normalize(u.rim_dir.xyz),
            u.rim_color.rgb * u.rim_dir.w,
            n,
            v,
            albedo,
            roughness,
            ior,
            dispersion,
            sparkle,
            transmission,
        );

        // Réfraction chromatique RGB de l'environnement studio (angles rasants -> irisation RGB légère).
        let ior_r = max(ior - dispersion, 1.05);
        let ior_g = max(ior, 1.05);
        let ior_b = max(ior + dispersion, 1.05);
        let refr_r = refract(-v, n, 1.0 / ior_r);
        let refr_g = refract(-v, n, 1.0 / ior_g);
        let refr_b = refract(-v, n, 1.0 / ior_b);
        let env_refr = vec3<f32>(
            studio_env_radiance(reflect(refr_r, -n), 0.92).r,
            studio_env_radiance(reflect(refr_g, -n), 0.92).g,
            studio_env_radiance(reflect(refr_b, -n), 0.92).b,
        );
        let f0_gem = vec3<f32>(dielectric_f0(ior_r), dielectric_f0(ior_g), dielectric_f0(ior_b));
        let f_view = f_schlick(n_dot_v, f0_gem);
        let env_refl = studio_env_radiance(r_dir, sharpness) * (f_view + vec3<f32>(0.04 * clearcoat));
        let internal_trans = env_refr * albedo * transmission * (vec3<f32>(1.0) - f_view) * 1.15;
        radiance = radiance + env_refl + internal_trans;
    } else {
        // Mode Métal PBR (or, argent, or rose, titane noir).
        let f0_diel = dielectric_f0(ior);
        radiance = radiance + eval_metal_light(
            normalize(u.key_dir.xyz),
            u.key_color.rgb * u.key_dir.w,
            n,
            v,
            albedo,
            metallic,
            roughness,
            f0_diel,
        );
        radiance = radiance + eval_metal_light(
            normalize(u.fill_dir.xyz),
            u.fill_color.rgb * u.fill_dir.w,
            n,
            v,
            albedo,
            metallic,
            roughness,
            f0_diel,
        );
        radiance = radiance + eval_metal_light(
            normalize(u.rim_dir.xyz),
            u.rim_color.rgb * u.rim_dir.w,
            n,
            v,
            albedo,
            metallic,
            roughness,
            f0_diel,
        );

        let f0_metal = mix(vec3<f32>(f0_diel), albedo, metallic);
        let f_view = f_schlick(n_dot_v, f0_metal);
        let env_spec = studio_env_radiance(r_dir, sharpness) * f_view;
        let hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        let env_diff = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi)
            * albedo
            * (1.0 - metallic);
        radiance = radiance + env_spec + env_diff;
    }

    let hdr = radiance * u.camera_exposure.w;
    let mapped = select(tonemap_neutral(hdr), tonemap_agx(hdr), u.gem_params.w > 0.5);
    return vec4<f32>(linear_to_srgb(mapped), 1.0);
}
