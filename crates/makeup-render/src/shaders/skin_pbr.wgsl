// Pipeline de rendu Peau PBR WGSL pour `crates/makeup-render` (Lot 38a).
// Contrats respectés :
//   - UV0 peau (albédo sRGB, normale Epic linéaire avec `normalScale = (1, -1)`, SRMF linéaire `F0 = 0.08 * R`)
//   - UV1 maquillage canonique composé en Kubelka-Munk (`R_m + T_m² * skin / (1 - R_m * skin)`)
//   - Diffusion sous-cutanée approchée (`skin-shading-v1`) atténuée par la couverture du film
//   - Éclairage studio 3 points (clé, remplissage, contour) + ambiante hémisphérique
//   - Tonemapping commutable : Khronos PBR Neutral (0) / AgX (1) + encodage sRGB vers cible RGBA8

const PI: f32 = 3.14159265359;

struct SkinUniform {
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
    // (detail_strength, sss_strength, makeup_weight, tonemap_mode)
    // tonemap_mode : 0.0 = Neutral, 1.0 = AgX
    params: vec4<f32>,
    // (uv1_flip_v, 0, 0, 0)
    uv_params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: SkinUniform;
@group(0) @binding(1) var skin_sampler: sampler;
@group(0) @binding(2) var skin_albedo_tex: texture_2d<f32>;
@group(0) @binding(3) var skin_normal_tex: texture_2d<f32>;
@group(0) @binding(4) var skin_srmf_tex: texture_2d<f32>;
@group(0) @binding(5) var makeup_color_tex: texture_2d<f32>;
@group(0) @binding(6) var makeup_transmit_tex: texture_2d<f32>;
@group(0) @binding(7) var makeup_surface_tex: texture_2d<f32>;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) tangent: vec4<f32>,
    @location(3) uv0: vec2<f32>,
    @location(4) uv1: vec2<f32>,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_normal: vec3<f32>,
    @location(2) world_tangent: vec4<f32>,
    @location(3) uv0: vec2<f32>,
    @location(4) uv1: vec2<f32>,
};

@vertex
fn vs_main(v: VertexIn) -> VertexOut {
    var out: VertexOut;
    let world_p = u.model * vec4<f32>(v.position, 1.0);
    out.clip_pos = u.view_proj * world_p;
    out.world_pos = world_p.xyz;
    let normal_mat = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
    out.world_normal = normalize(normal_mat * v.normal);
    out.world_tangent = vec4<f32>(normalize(normal_mat * v.tangent.xyz), v.tangent.w);
    out.uv0 = v.uv0;
    out.uv1 = v.uv1;
    return out;
}

fn d_ggx(n_dot_h: f32, roughness: f32) -> f32 {
    let a = roughness * roughness;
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
    let f = pow(clamp(1.0 - v_dot_h, 0.0, 1.0), 5.0);
    return f0 + (vec3<f32>(1.0) - f0) * f;
}

fn eval_studio_light(
    l_dir: vec3<f32>,
    l_radiance: vec3<f32>,
    n: vec3<f32>,
    n_geom: vec3<f32>,
    v: vec3<f32>,
    albedo: vec3<f32>,
    f0: vec3<f32>,
    roughness: f32,
    scatter: f32,
    clearcoat: f32,
) -> vec3<f32> {
    let n_dot_l = max(dot(n, l_dir), 0.0);
    let n_dot_v = max(dot(n, v), 1e-4);
    let h = normalize(l_dir + v);
    let n_dot_h = max(dot(n, h), 0.0);
    let v_dot_h = max(dot(v, h), 0.0);

    // Diffusion sous-cutanée adoucie par canal (`skin-shading-v1`), bornée au côté éclairé.
    let lit = smoothstep(-0.02, 0.2, dot(n_geom, l_dir));
    let n_r = normalize(mix(n, n_geom, 0.60));
    let n_g = normalize(mix(n, n_geom, 0.30));
    let n_b = normalize(mix(n, n_geom, 0.12));
    let wrap = vec3<f32>(0.18, 0.07, 0.03);
    let wrapped = clamp((vec3<f32>(dot(n_r, l_dir), dot(n_g, l_dir), dot(n_b, l_dir)) + wrap) / (vec3<f32>(1.0) + wrap), vec3<f32>(0.0), vec3<f32>(1.0));
    let soft_diff = mix(vec3<f32>(n_dot_l), wrapped, lit);
    let diff_term = mix(vec3<f32>(n_dot_l), soft_diff, scatter);

    let fresnel = f_schlick(v_dot_h, f0);
    let kd = vec3<f32>(1.0) - fresnel;
    let diffuse = kd * (albedo / PI) * diff_term;

    // Double lobe spéculaire peau (`skin-shading-v1` : 0.75 * r à 85 %, 1.45 * r à 15 %).
    let r_near = clamp(roughness * 0.75, 0.04, 1.0);
    let r_far = clamp(roughness * 1.45, 0.04, 1.0);
    let spec_near = (d_ggx(n_dot_h, r_near) * g_smith(n_dot_v, n_dot_l, r_near)) / max(4.0 * n_dot_v * n_dot_l, 1e-4);
    let spec_far = (d_ggx(n_dot_h, r_far) * g_smith(n_dot_v, n_dot_l, r_far)) / max(4.0 * n_dot_v * n_dot_l, 1e-4);
    let specular = fresnel * (0.85 * spec_near + 0.15 * spec_far) * n_dot_l;

    // Lobe clearcoat (gloss humide sur lèvres / films cosmétiques).
    var coat = vec3<f32>(0.0);
    if clearcoat > 0.001 {
        let coat_r = 0.09;
        let f_coat = f_schlick(v_dot_h, vec3<f32>(0.04));
        let d_coat = d_ggx(n_dot_h, coat_r);
        let g_coat = g_smith(n_dot_v, n_dot_l, coat_r);
        coat = f_coat * (d_coat * g_coat / max(4.0 * n_dot_v * n_dot_l, 1e-4)) * n_dot_l * clearcoat;
    }

    return (diffuse + specular + coat) * l_radiance;
}

// Khronos PBR Neutral tonemapping.
fn tonemap_neutral(color_in: vec3<f32>) -> vec3<f32> {
    let start_compression = 0.8 - 0.04;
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

// AgX tonemapping (approximation analytique Troy Sobotka / Three.js AgX).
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
    let uv0 = in.uv0;
    let uv1 = select(in.uv1, vec2<f32>(in.uv1.x, 1.0 - in.uv1.y), u.uv_params.x > 0.5);

    // 1. Textures peau native UV0 (`epic-skin-detail-v1`)
    let skin_albedo = textureSample(skin_albedo_tex, skin_sampler, uv0).rgb;
    let normal_raw = textureSample(skin_normal_tex, skin_sampler, uv0).xyz * 2.0 - vec3<f32>(1.0);
    let srmf = textureSample(skin_srmf_tex, skin_sampler, uv0);

    // Normale tangentielle avec `normalScale = (1, -1)` (base glTF / Epic).
    let detail = u.params.x;
    let n_ts = normalize(vec3<f32>(
        normal_raw.x * detail,
        normal_raw.y * (-detail),
        max(normal_raw.z, 1e-4),
    ));

    let n_geom = normalize(in.world_normal);
    let t_raw = in.world_tangent.xyz;
    let t_ortho = normalize(t_raw - n_geom * dot(n_geom, t_raw));
    let b_ortho = cross(n_geom, t_ortho) * in.world_tangent.w;
    let n_world = normalize(t_ortho * n_ts.x + b_ortho * n_ts.y + n_geom * n_ts.z);

    // 2. Film maquillage Kubelka-Munk issu de `compose_km` (mode overlay)
    let m_color = textureSample(makeup_color_tex, skin_sampler, uv1);
    let m_transmit = textureSample(makeup_transmit_tex, skin_sampler, uv1);
    let m_surface = textureSample(makeup_surface_tex, skin_sampler, uv1);
    let m_weight = u.params.z;

    let km_composed = m_color.rgb
        + (m_transmit.rgb * skin_albedo) / max(vec3<f32>(1.0) - m_color.rgb * skin_albedo, vec3<f32>(1e-4));
    let albedo = mix(skin_albedo, km_composed, m_weight);

    // SRMF : R -> F0 = 0.08 * R, G -> rugosité linéaire native.
    let native_roughness = clamp(srmf.g, 0.04, 0.98);
    let composed_roughness = clamp(m_surface.g + native_roughness * m_surface.b, 0.04, 0.98);
    let roughness = mix(native_roughness, composed_roughness, m_weight);
    let f0 = vec3<f32>(clamp(0.08 * srmf.r, 0.01, 0.16));
    let clearcoat = m_surface.r * m_weight;
    let cover = m_color.a * m_weight;
    let scatter = u.params.y * (1.0 - 0.8 * cover);

    // 3. Éclairage studio 3 points (clé, remplissage, contour) + ambiante hémisphérique
    let v = normalize(u.camera_exposure.xyz - in.world_pos);
    var radiance = vec3<f32>(0.0);
    radiance = radiance + eval_studio_light(
        normalize(u.key_dir.xyz),
        u.key_color.rgb * u.key_dir.w,
        n_world,
        n_geom,
        v,
        albedo,
        f0,
        roughness,
        scatter,
        clearcoat,
    );
    radiance = radiance + eval_studio_light(
        normalize(u.fill_dir.xyz),
        u.fill_color.rgb * u.fill_dir.w,
        n_world,
        n_geom,
        v,
        albedo,
        f0,
        roughness,
        scatter,
        clearcoat,
    );
    radiance = radiance + eval_studio_light(
        normalize(u.rim_dir.xyz),
        u.rim_color.rgb * u.rim_dir.w,
        n_world,
        n_geom,
        v,
        albedo,
        f0,
        roughness,
        scatter,
        clearcoat,
    );

    let hemi = clamp(n_world.y * 0.5 + 0.5, 0.0, 1.0);
    let ambient = mix(u.ambient_ground.rgb, u.ambient_sky.rgb, hemi) * albedo * (0.35 + 0.65 * srmf.b);
    let hdr = (radiance + ambient) * u.camera_exposure.w;

    // 4. Tonemapping (Neutral ou AgX) puis encodage sRGB vers cible RGBA8.
    let mapped = select(tonemap_neutral(hdr), tonemap_agx(hdr), u.params.w > 0.5);
    return vec4<f32>(linear_to_srgb(mapped), 1.0);
}
