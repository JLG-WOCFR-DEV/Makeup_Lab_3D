// studio-glass-v1 — verre liquide réfractif posé sur la scène déjà composée.
//
// Réimplémentation originale (aucune ligne reprise de la référence comportementale
// jeantimex/glass-effect-webgpu, dont la licence n'est pas clarifiée).
//
// Contrat volontairement indépendant de l'hôte (GPUI, DOM, Three.js) : un seul groupe de
// liaison, une passe plein écran par triangle unique, aucune entrée de sommet.
//
//   @group(0) @binding(0)  uniform GlassUniform   (560 octets, alignement std140 / 16 o)
//   @group(0) @binding(1)  texture_2d<f32>        scène composée (RGBA8, origine en haut à gauche)
//   @group(0) @binding(2)  sampler                linéaire, ClampToEdge
//
// Toutes les longueurs sont en pixels de la cible active, y vers le bas.
//
//   header = (largeur active, hauteur active, nombre de formes 0..8, activé 0/1)
//   light  = (direction écran vers la lumière x, y — normalisée ; décalage vertical de l'ombre ;
//             flou de l'ombre)
//   tint   = (teinte r, g, b dans l'espace de la cible ; force 0..1)
//   shapes[i].rect   = (centre x, centre y, demi-largeur, demi-hauteur)
//   shapes[i].shape  = (rayon de coin, type 0 = rectangle arrondi | 1 = pilule | 2 = squircle,
//                       opacité 0..1, pression du ressort 0..1)
//   shapes[i].optics = (amplitude de réfraction au bord, largeur du biseau, grossissement ≥ 1,
//                       aberration chromatique 0..1)
//   shapes[i].lens   = (rayon du flou de fond, intensité spéculaire, opacité de l'ombre,
//                       épaisseur du liseré spéculaire)
//
// Invariant : un pixel hors de toute empreinte (forme + ombre) est recopié tel quel depuis
// la scène, au bit près ; `header.w = 0` recopie toute l'image.

struct GlassShape {
    rect: vec4<f32>,
    shape: vec4<f32>,
    optics: vec4<f32>,
    lens: vec4<f32>,
};

struct GlassUniform {
    header: vec4<f32>,
    light: vec4<f32>,
    tint: vec4<f32>,
    shapes: array<GlassShape, 8>,
};

@group(0) @binding(0) var<uniform> u: GlassUniform;
@group(0) @binding(1) var scene_tex: texture_2d<f32>;
@group(0) @binding(2) var scene_smp: sampler;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4<f32> {
    var corners = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    return vec4<f32>(corners[vid], 0.0, 1.0);
}

// Norme L4 : coins en squircle (continuité de courbure) au lieu d'arcs de cercle.
fn length_l4(v: vec2<f32>) -> f32 {
    let a = v * v;
    return sqrt(sqrt(a.x * a.x + a.y * a.y));
}

// Distance signée (négative à l'intérieur) d'une forme, en pixels.
fn glass_sdf(p: vec2<f32>, s: GlassShape) -> f32 {
    let half_size = max(s.rect.zw, vec2<f32>(0.5));
    let local = p - s.rect.xy;
    let kind = s.shape.y;
    var r = s.shape.x;
    if kind > 0.5 && kind < 1.5 {
        r = min(half_size.x, half_size.y);
    }
    r = clamp(r, 0.0, min(half_size.x, half_size.y));
    let q = abs(local) - half_size + vec2<f32>(r);
    let outside = max(q, vec2<f32>(0.0));
    var corner = length(outside);
    if kind > 1.5 {
        corner = length_l4(outside);
    }
    return corner + min(max(q.x, q.y), 0.0) - r;
}

// Normale de bord sortante, par différences centrées (une seule demi-largeur de pixel).
fn glass_normal(p: vec2<f32>, s: GlassShape) -> vec2<f32> {
    let e = 0.75;
    let dx = glass_sdf(p + vec2<f32>(e, 0.0), s) - glass_sdf(p - vec2<f32>(e, 0.0), s);
    let dy = glass_sdf(p + vec2<f32>(0.0, e), s) - glass_sdf(p - vec2<f32>(0.0, e), s);
    let g = vec2<f32>(dx, dy);
    let len = length(g);
    if len < 1e-5 {
        return vec2<f32>(0.0, 0.0);
    }
    return g / len;
}

fn scene_uv(p: vec2<f32>) -> vec2<f32> {
    let dims = vec2<f32>(textureDimensions(scene_tex));
    let clamped = clamp(p, vec2<f32>(0.5), u.header.xy - vec2<f32>(0.5));
    return clamped / dims;
}

fn scene_at(p: vec2<f32>) -> vec3<f32> {
    return textureSampleLevel(scene_tex, scene_smp, scene_uv(p), 0.0).rgb;
}

// Flou de fond : disque de Vogel fixe à 8 échantillons bilinéaires (angle d'or), poids uniformes.
fn scene_blurred(p: vec2<f32>, radius: f32) -> vec3<f32> {
    if radius < 0.5 {
        return scene_at(p);
    }
    var acc = vec3<f32>(0.0);
    let golden = 2.39996323;
    for (var k = 0u; k < 8u; k = k + 1u) {
        let fk = f32(k);
        let rr = radius * sqrt((fk + 0.5) / 8.0);
        let a = fk * golden;
        acc = acc + scene_at(p + rr * vec2<f32>(cos(a), sin(a)));
    }
    return acc / 8.0;
}

fn shade_glass(p: vec2<f32>, s: GlassShape, sd: f32) -> vec3<f32> {
    let depth = max(-sd, 0.0);
    let bevel = max(s.optics.y, 1.0);
    let press = clamp(s.shape.w, 0.0, 1.0);
    // Profil convexe : 1 au bord, 0 au-delà du biseau, raccord C1 (smoothstep).
    let t = clamp(1.0 - depth / bevel, 0.0, 1.0);
    let edge = t * t * (3.0 - 2.0 * t);
    // La normale ne sert que dans le biseau et sur le liseré : cœur de l'îlot sans dérivées.
    var n = vec2<f32>(0.0, 0.0);
    if depth < max(bevel, s.lens.w) + 1.0 {
        n = glass_normal(p, s);
    }

    // Grossissement léger vers le centre de la forme, accentué par la pression.
    let magnify = max(s.optics.z, 1.0) + press * 0.025;
    var q = s.rect.xy + (p - s.rect.xy) / magnify;
    // Réfraction de bord : la lentille convexe ramène la scène vers l'intérieur.
    let amplitude = s.optics.x * (1.0 + 0.3 * press);
    q = q - n * amplitude * edge;

    var col = scene_blurred(q, s.lens.x);
    // Aberration chromatique faible, uniquement dans le biseau.
    let ca = s.optics.w * amplitude * edge;
    if ca > 0.05 {
        let red = scene_at(q + n * ca).r;
        let blue = scene_at(q - n * ca).b;
        col = vec3<f32>(mix(col.r, red, edge), col.g, mix(col.b, blue, edge));
    }

    // Teinte du verre, un peu plus présente au cœur pour la lisibilité du contenu.
    col = mix(col, u.tint.rgb, u.tint.a * (0.75 + 0.25 * (1.0 - edge)));

    // Spéculaire de bord orienté par la lumière, plus un reflet interne doux.
    let to_light = normalize(u.light.xy + vec2<f32>(1e-6, 0.0));
    let facing = max(dot(n, to_light), 0.0);
    let back = max(dot(-n, to_light), 0.0);
    let rim_w = max(s.lens.w, 0.5);
    let rim = 1.0 - smoothstep(0.0, rim_w, depth);
    let spec = s.lens.y * (1.0 + 0.6 * press);
    col = col + vec3<f32>(spec * rim * (facing + 0.35 * back));
    col = col + vec3<f32>(0.06 * s.lens.y * edge * facing);
    return clamp(col, vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(@builtin(position) frag: vec4<f32>) -> @location(0) vec4<f32> {
    let ip = vec2<i32>(frag.xy);
    let base = textureLoad(scene_tex, ip, 0);
    let count = u32(clamp(u.header.z, 0.0, 8.0));
    if u.header.w < 0.5 || count == 0u {
        return base;
    }

    let p = frag.xy;
    let shadow_reach = abs(u.light.z) + 2.0 * u.light.w + 2.0;
    var col = base.rgb;
    var touched = false;

    for (var i = 0u; i < count; i = i + 1u) {
        let s = u.shapes[i];
        let opacity = clamp(s.shape.z, 0.0, 1.0);
        if opacity <= 0.0 {
            continue;
        }
        // Rejet rapide par boîte englobante élargie de la portée de l'ombre.
        let box_d = abs(p - s.rect.xy) - s.rect.zw;
        if max(box_d.x, box_d.y) > shadow_reach {
            continue;
        }
        let sd = glass_sdf(p, s);

        // Ombre portée douce, seulement à l'extérieur de la forme.
        if s.lens.z > 0.0 && sd > -0.5 {
            let sd_shadow = glass_sdf(p - vec2<f32>(0.0, u.light.z), s);
            let w = max(u.light.w, 0.5);
            let amount = s.lens.z * opacity * (1.0 - smoothstep(-w, w, sd_shadow))
                * clamp(sd + 0.5, 0.0, 1.0);
            if amount > 0.0 {
                col = col * (1.0 - amount);
                touched = true;
            }
        }

        // Corps du verre avec antialiasing d'un pixel sur la silhouette.
        let coverage = clamp(0.5 - sd, 0.0, 1.0) * opacity;
        if coverage > 0.0 {
            col = mix(col, shade_glass(p, s, sd), coverage);
            touched = true;
        }
    }

    if !touched {
        return base;
    }
    return vec4<f32>(col, 1.0);
}
