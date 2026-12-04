// Pipeline Cils WGSL (`eyelash.wgsl`) — Lot 38b.
// Aligné sur `apps/web-studio/src/eyelashes.ts` (`EYELASHES`) et `eyelash-color.ts` (`eyelash-color-v2`) :
//   - Rubans/fibres de cils avec masque de couverture alpha, courbure et effilement racine → pointe
//   - Teinte et intensité de couleur configurables par rangée (supérieure / inférieure)
//   - Éclairage kératine GGX (`roughness = 0.45`, `specular_intensity = 0.40`) + tonemapping Neutral / AgX.

const PI: f32 = 3.14159265359;

struct EyelashUniform {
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
    // Teinte linéaire rangée supérieure : (r, g, b, intensity)
    upper_tint: vec4<f32>,
    // Teinte linéaire rangée inférieure : (r, g, b, intensity)
    lower_tint: vec4<f32>,
    // (roughness, specular_intensity, alpha_test, tip_taper)
    lash_params: vec4<f32>,
    // (curl_strength, root_darken, detail_floor, detail_gain)
    curl_params: vec4<f32>,
    // (tonemap_mode, alpha_to_coverage, 0, 0)
    render_flags: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: EyelashUniform;
@group(0) @binding(1) var lash_sampler: sampler;
@group(0) @binding(2) var lash_atlas_tex: texture_2d<f32>;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    // uv.x = travers du brin/ruban [0, 1], uv.y = racine (0) → pointe (1)
    @location(2) uv: vec2<f32>,
    // 1.0 = rangée supérieure, 0.0 = rangée inférieure
    @location(3) row_mask: f32,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) row_mask: f32,
};

@vertex
fn vs_main(v: VertexIn) -> VertexOut {
    var out: VertexOut;
    // Courbure paramétrique racine → pointe (`t²`), vers +Y pour les cils supérieurs, -Y pour les inférieurs.
    let t = clamp(v.uv.y, 0.0, 1.0);
    let curl = u.curl_params.x;
    let row_sign = select(-1.0, 1.0, v.row_mask > 0.5);
    let local_p = v.position + vec3<f32>(0.0, row_sign * curl * t * t * 0.14, curl * t * t * 0.05);

    let world_p = u.model * vec4<f32>(local_p, 1.0);
    out.clip_pos = u.view_proj * world_p;
    out.world_pos = world_p.xyz;
    let normal_mat = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
    out.world_normal = normalize(normal_mat * v.normal);
    out.uv = v.uv;
    out.row_mask = v.row_mask;
    return out;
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

fn f_schlick(v_dot_h: f32, f0: vec3<f32>) -> vec3<f32> {
    let c = clamp(1.0 - clamp(v_dot_h, 0.0, 1.0), 0.0, 1.0);
    let c2 = c * c;
    return f0 + (vec3<f32>(1.0) - f0) * (c2 * c2 * c);
}

fn eval_lash_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    n: vec3<f32>,
    v: vec3<f32>,
    albedo: vec3<f32>,
    f0: vec3<f32>,
    roughness: f32,
) -> vec3<f32> {
    // Éclairage légèrement enveloppé adapté aux fibres cylindriques fines.
    let n_dot_l = max(dot(n, l_dir), 0.0);
    let wrap_l = clamp((dot(n, l_dir) + 0.25) / 1.25, 0.0, 1.0);
    let n_dot_v = max(dot(n, v), 1e-4);
    let h = normalize(l_dir + v);
    let n_dot_h = max(dot(n, h), 0.0);
    let v_dot_h = max(dot(v, h), 0.0);

    let fresnel = f_schlick(v_dot_h, f0);
    let diffuse = (vec3<f32>(1.0) - fresnel) * (albedo / PI) * wrap_l;
    let d = d_ggx(n_dot_h, roughness);
    let g = g_smith(n_dot_v, n_dot_l, roughness);
    let spec = fresnel * (d * g / max(4.0 * n_dot_v * n_dot_l, 1e-4)) * n_dot_l;
    return (diffuse + spec) * l_radiance;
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
fn fs_main(in: VertexOut, @builtin(front_facing) is_front: bool) -> @location(0) vec4<f32> {
    let texel = textureSample(lash_atlas_tex, lash_sampler, in.uv);
    let tip = clamp(in.uv.y, 0.0, 1.0);
    let tip_taper = clamp(u.lash_params.w, 0.0, 1.0);
    let alpha_test = u.lash_params.z;

    // Atténuation douce racine → pointe combinée au masque alpha de la texture.
    let tip_fade = 1.0 - smoothstep(0.62, 1.0, tip) * (0.45 * tip_taper);
    let coverage = clamp(texel.a * tip_fade, 0.0, 1.0);
    if coverage < alpha_test {
        discard;
    }

    // Teinte par rangée (supérieure / inférieure) selon `eyelashBaseColor` (`eyelash-color-v2`).
    let native = texel.rgb;
    let tint = select(u.lower_tint, u.upper_tint, in.row_mask > 0.5);
    let detail_floor = u.curl_params.z;
    let detail_gain = u.curl_params.w;
    let lum = dot(native, vec3<f32>(0.2126, 0.7152, 0.0722));
    let detail = lum * detail_gain + detail_floor;
    let root_darken = clamp(u.curl_params.y, 0.0, 0.8);
    let root_att = 1.0 - (1.0 - smoothstep(0.0, 0.25, tip)) * root_darken;
    let albedo = mix(native, tint.rgb * detail, clamp(tint.a, 0.0, 1.0)) * root_att;

    let n_base = normalize(in.world_normal);
    let n = select(-n_base, n_base, is_front);
    let v = normalize(u.camera_exposure.xyz - in.world_pos);
    let roughness = clamp(u.lash_params.x, 0.08, 0.95);
    let f0 = vec3<f32>(0.04 * clamp(u.lash_params.y, 0.0, 2.0));

    var radiance = vec3<f32>(0.0);
    radiance = radiance + eval_lash_light(
        normalize(u.key_dir.xyz),
        u.key_color.rgb * u.key_dir.w,
        n,
        v,
        albedo,
        f0,
        roughness,
    );
    radiance = radiance + eval_lash_light(
        normalize(u.fill_dir.xyz),
        u.fill_color.rgb * u.fill_dir.w,
        n,
        v,
        albedo,
        f0,
        roughness,
    );
    radiance = radiance + eval_lash_light(
        normalize(u.rim_dir.xyz),
        u.rim_color.rgb * u.rim_dir.w,
        n,
        v,
        albedo,
        f0,
        roughness,
    );

    let hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    let ambient = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi) * albedo;
    let hdr = (radiance + ambient) * u.camera_exposure.w;
    let mapped = select(tonemap_neutral(hdr), tonemap_agx(hdr), u.render_flags.x > 0.5);
    let out_alpha = select(1.0, coverage, u.render_flags.y > 0.5);
    return vec4<f32>(linear_to_srgb(mapped), out_alpha);
}
