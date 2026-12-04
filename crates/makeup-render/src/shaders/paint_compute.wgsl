// Compute shaders peinture WGSL pour `crates/makeup-render` (Lot 38a).
// Contrats portés depuis `crates/makeup-core` :
//   - `deposit` : empreinte pinceau + transfert `surface-film-v1` (P/B/V/W) + grain déterministe
//   - `erase` : effacement progressif conservatif sur le bilan W
//   - `flow` : `surface-flow-v1` (transport conservatif 4 voisins, ordre exact (-1,0),(+1,0),(0,-1),(0,+1))
//   - `compose_km` : composition optique Kubelka-Munk `pigment-km-v1` / `alpha` vers textures RGBA8
//   - `reduce_totals` : réduction GPU en mémoire partagée (blocs de 512 cellules, zéro relecture atlas)

const KM_MAX_DEPTH: f32 = 40.0;
const REDUCE_LANES: u32 = 64u;
const CELLS_PER_BLOCK: u32 = 512u;

// ---------------------------------------------------------------------------
// 1 & 2. `deposit` et `erase`
// ---------------------------------------------------------------------------

struct BrushUniform {
    // (width, height, region_code, seed)
    grid: vec4<u32>,
    // (crop_x, crop_y, crop_w, crop_h)
    crop: vec4<u32>,
    // (cx, cy, radius_px, pressure)
    brush: vec4<f32>,
    // (stamp_scale, grain_offset, grain_amplitude, is_powder)
    transfer: vec4<f32>,
    // (pigment, binder, vehicle, material_mode)
    profile: vec4<f32>,
    // (cell_offset, 0, 0, 0)
    layer: vec4<u32>,
};

@group(0) @binding(0) var<storage, read_write> brush_scalar: array<f32>;
@group(0) @binding(1) var<storage, read_write> brush_material: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> brush_mask: array<u32>;
@group(0) @binding(3) var<uniform> brush_u: BrushUniform;

fn grain_noise(x: u32, y: u32, seed: u32) -> f32 {
    var n: u32 = ((x ^ seed) * 374761393u) ^ (y * 668265263u);
    n = (n ^ (n >> 13u)) * 1274126177u;
    let hashed: u32 = n ^ (n >> 16u);
    return f32(hashed) / 4294967295.0;
}

@compute @workgroup_size(8, 8, 1)
fn deposit(@builtin(global_invocation_id) gid: vec3<u32>) {
    let crop_w = brush_u.crop.z;
    let crop_h = brush_u.crop.w;
    if gid.x >= crop_w || gid.y >= crop_h {
        return;
    }
    let x = brush_u.crop.x + gid.x;
    let y = brush_u.crop.y + gid.y;
    let width = brush_u.grid.x;
    let height = brush_u.grid.y;
    if x >= width || y >= height {
        return;
    }

    let cell = y * width + x;
    if brush_mask[cell] != brush_u.grid.z {
        return;
    }

    let dx = f32(x) + 0.5 - brush_u.brush.x;
    let dy = f32(y) + 0.5 - brush_u.brush.y;
    let radius = brush_u.brush.z;
    if radius <= 0.0 {
        return;
    }
    let d = sqrt(dx * dx + dy * dy) / radius;
    if d >= 1.0 {
        return;
    }

    let is_powder = brush_u.transfer.w > 0.5;
    let exponent = select(0.7, 2.8, is_powder);
    let falloff = pow(max(1.0 - d * d, 0.0), exponent);
    if falloff <= 0.0 {
        return;
    }

    let noise = grain_noise(x, y, brush_u.grid.w);
    let grain = select(1.0, brush_u.transfer.y + brush_u.transfer.z * noise, is_powder);
    let amount = falloff * brush_u.brush.w * brush_u.transfer.x * 0.18 * grain;

    let idx = brush_u.layer.x + cell;
    if brush_u.profile.w > 0.5 {
        let old = brush_material[idx];
        let dp = amount * brush_u.profile.x;
        let db = amount * brush_u.profile.y;
        let dv = amount * brush_u.profile.z;
        brush_material[idx] = vec4<f32>(old.x + dp, old.y + db, old.z + dv, old.w + dv);
    } else {
        brush_scalar[idx] = brush_scalar[idx] + amount;
    }
}

@compute @workgroup_size(8, 8, 1)
fn erase(@builtin(global_invocation_id) gid: vec3<u32>) {
    let crop_w = brush_u.crop.z;
    let crop_h = brush_u.crop.w;
    if gid.x >= crop_w || gid.y >= crop_h {
        return;
    }
    let x = brush_u.crop.x + gid.x;
    let y = brush_u.crop.y + gid.y;
    let width = brush_u.grid.x;
    let height = brush_u.grid.y;
    if x >= width || y >= height {
        return;
    }

    let cell = y * width + x;
    if brush_mask[cell] != brush_u.grid.z {
        return;
    }

    let dx = f32(x) + 0.5 - brush_u.brush.x;
    let dy = f32(y) + 0.5 - brush_u.brush.y;
    let radius = brush_u.brush.z;
    if radius <= 0.0 {
        return;
    }
    let d = sqrt(dx * dx + dy * dy) / radius;
    if d >= 1.0 {
        return;
    }

    let is_powder = brush_u.transfer.w > 0.5;
    let exponent = select(0.7, 2.8, is_powder);
    let falloff = pow(max(1.0 - d * d, 0.0), exponent);
    if falloff <= 0.0 {
        return;
    }

    let retention = max(1.0 - falloff * brush_u.brush.w * 0.55, 0.0);
    let idx = brush_u.layer.x + cell;

    brush_scalar[idx] = brush_scalar[idx] * retention;

    if brush_u.profile.w > 0.5 {
        let old = brush_material[idx];
        let kept = old.xyz * retention;
        let removed = (old.x - kept.x) + (old.y - kept.y);
        brush_material[idx] = vec4<f32>(kept, old.w + removed);
    }
}

// ---------------------------------------------------------------------------
// 3. `flow` (`surface-flow-v1`)
// ---------------------------------------------------------------------------

struct FlowUniform {
    // (width, height, region_code, cell_offset)
    dims: vec4<u32>,
    // (left, top, right, bottom)
    bounds: vec4<u32>,
    // (k, decay, initial_vehicle, 0.0)
    coeff: vec4<f32>,
};

@group(0) @binding(0) var<storage, read> flow_in: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read_write> flow_out: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> flow_mask: array<u32>;
@group(0) @binding(3) var<uniform> flow_u: FlowUniform;

fn flow_exchange(
    own_xyz: vec3<f32>,
    own_h: f32,
    neighbor_xyz: vec3<f32>,
    k: f32,
    initial_vehicle: f32,
) -> vec3<f32> {
    let neighbor_h = neighbor_xyz.x + neighbor_xyz.y + neighbor_xyz.z;
    let outgoing = own_h >= neighbor_h;
    let donor = select(neighbor_xyz, own_xyz, outgoing);
    let donor_h = select(neighbor_h, own_h, outgoing);
    let wet = select(
        0.0,
        clamp(donor.z / (donor_h * initial_vehicle), 0.0, 1.0),
        initial_vehicle > 0.0 && donor_h > 0.0,
    );
    let sign_f = select(1.0, -1.0, outgoing);
    let fraction = (min(k * wet * wet, 0.24) * abs(own_h - neighbor_h) / max(donor_h, 1e-20)) * sign_f;
    return donor * fraction;
}

@compute @workgroup_size(8, 8, 1)
fn flow(@builtin(global_invocation_id) gid: vec3<u32>) {
    let width = flow_u.dims.x;
    let height = flow_u.dims.y;
    let x = gid.x;
    let y = gid.y;
    if x >= width || y >= height {
        return;
    }

    let cell = y * width + x;
    let idx = flow_u.dims.w + cell;
    let own = flow_in[idx];

    let in_patch =
        x >= flow_u.bounds.x && x < flow_u.bounds.z &&
        y >= flow_u.bounds.y && y < flow_u.bounds.w;
    if !in_patch {
        flow_out[idx] = own;
        return;
    }

    let region = flow_u.dims.z;
    let k = flow_u.coeff.x;
    let decay = flow_u.coeff.y;
    let initial_vehicle = flow_u.coeff.z;

    // Matérialiser la hauteur propre avant les branches de voisins (règle surface-flow-v1).
    let own_h = own.x + own.y + own.z;
    var result = own.xyz;
    var ledger = own.w;

    if k > 0.0 && flow_mask[cell] == region {
        let base_offset = flow_u.dims.w;
        // Ordre strict identique à `makeup_core::flow::advance` :
        // 1. gauche (x - 1, y)
        if x > 0u {
            let n_cell = cell - 1u;
            if flow_mask[n_cell] == region {
                let moved = flow_exchange(own.xyz, own_h, flow_in[base_offset + n_cell].xyz, k, initial_vehicle);
                result = result + moved;
                ledger = ledger + moved.z;
            }
        }
        // 2. droite (x + 1, y)
        if x + 1u < width {
            let n_cell = cell + 1u;
            if flow_mask[n_cell] == region {
                let moved = flow_exchange(own.xyz, own_h, flow_in[base_offset + n_cell].xyz, k, initial_vehicle);
                result = result + moved;
                ledger = ledger + moved.z;
            }
        }
        // 3. haut (x, y - 1)
        if y > 0u {
            let n_cell = cell - width;
            if flow_mask[n_cell] == region {
                let moved = flow_exchange(own.xyz, own_h, flow_in[base_offset + n_cell].xyz, k, initial_vehicle);
                result = result + moved;
                ledger = ledger + moved.z;
            }
        }
        // 4. bas (x, y + 1)
        if y + 1u < height {
            let n_cell = cell + width;
            if flow_mask[n_cell] == region {
                let moved = flow_exchange(own.xyz, own_h, flow_in[base_offset + n_cell].xyz, k, initial_vehicle);
                result = result + moved;
                ledger = ledger + moved.z;
            }
        }
    }

    flow_out[idx] = vec4<f32>(result.x, result.y, result.z * decay, ledger);
}

// ---------------------------------------------------------------------------
// 4. `compose_km` (`pigment-km-v1` / `alpha` -> textures RGBA8)
// ---------------------------------------------------------------------------

struct ComposeUniform {
    // (width, height, layer_count, flags)
    // flags bit 0 : overlay (1) vs baked (0)
    // flags bit 1 : pigment-km-v1 (1) vs alpha (0)
    // flags bit 2 : cosmetic-surface-v1 (1) vs historique (0)
    dims: vec4<u32>,
    base_rgb: vec4<f32>,
    lip_rgb: vec4<f32>,
};

struct LayerEntry {
    // (cell_offset, region_code, flags, 0)
    // flags bit 0 : visible, bit 1 : is_powder, bit 2 : is_gloss
    header: vec4<u32>,
    // (opacity, absorption, initial_vehicle, dry_roughness)
    params0: vec4<f32>,
    // (base_roughness, specular, 0.0, 0.0)
    params1: vec4<f32>,
    // (tint_r, tint_g, tint_b, 0.0)
    tint: vec4<f32>,
    // (k_r, k_g, k_b, 0.0)
    km_k: vec4<f32>,
    // (s_r, s_g, s_b, 0.0)
    km_s: vec4<f32>,
};

@group(0) @binding(0) var<storage, read> comp_scalar: array<f32>;
@group(0) @binding(1) var<storage, read> comp_material: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> comp_mask: array<u32>;
@group(0) @binding(3) var<storage, read> comp_layers: array<LayerEntry>;
@group(0) @binding(4) var<uniform> comp_u: ComposeUniform;
@group(0) @binding(5) var out_color: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var out_transmit: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(7) var out_surface: texture_storage_2d<rgba8unorm, write>;

// Retourne vec2(reflectance, transmittance) pour un canal (k, s) selon `makeup_core::paint_engine::optics::km_layer`.
fn km_layer_scalar(k: f32, s: f32) -> vec2<f32> {
    let q = min(sqrt(max(k * k + 2.0 * k * s, 0.0)), KM_MAX_DEPTH);
    var shq: f32;
    if q < 1e-2 {
        let q2 = q * q;
        shq = 1.0 + q2 / 6.0 + (q2 * q2) / 120.0;
    } else {
        let eq = exp(q);
        let emq = exp(-q);
        shq = (eq - emq) / (2.0 * q);
    }
    let chq = 0.5 * (exp(q) + exp(-q));
    let d = (s + k) * shq + chq;
    return vec2<f32>((s * shq) / d, 1.0 / d);
}

fn km_over_scalar(k: f32, s: f32, rg: f32) -> f32 {
    let l = km_layer_scalar(k, s);
    return l.x + (l.y * l.y * rg) / (1.0 - l.x * rg);
}

fn quantize_byte(v: f32) -> f32 {
    return floor(clamp(v, 0.0, 1.0) * 255.0 + 0.5) / 255.0;
}

@compute @workgroup_size(8, 8, 1)
fn compose_km(@builtin(global_invocation_id) gid: vec3<u32>) {
    let width = comp_u.dims.x;
    let height = comp_u.dims.y;
    let x = gid.x;
    let y = gid.y;
    if x >= width || y >= height {
        return;
    }

    let coord = vec2<i32>(i32(x), i32(y));
    let cell = y * width + x;
    let code = comp_mask[cell];
    let is_lip = (code == 3u) || (code == 4u);

    let flags = comp_u.dims.w;
    let overlay = (flags & 1u) != 0u;
    let use_km = (flags & 2u) != 0u;
    let cosmetic = (flags & 4u) != 0u;

    let bg = select(comp_u.base_rgb.xyz, comp_u.lip_rgb.xyz, is_lip);
    let blank_rough = select(select(148.0 / 255.0, 128.0 / 255.0, is_lip), 0.0, overlay);
    let blank_r_tr = select(0.0, 1.0, overlay);

    if code == 0u {
        let out_c = select(
            vec4<f32>(
                quantize_byte(comp_u.base_rgb.x),
                quantize_byte(comp_u.base_rgb.y),
                quantize_byte(comp_u.base_rgb.z),
                1.0,
            ),
            vec4<f32>(0.0, 0.0, 0.0, 0.0),
            overlay,
        );
        textureStore(out_color, coord, out_c);
        textureStore(out_transmit, coord, vec4<f32>(1.0, 1.0, 1.0, 0.0));
        textureStore(out_surface, coord, vec4<f32>(0.0, blank_rough, blank_r_tr, 0.0));
        return;
    }

    var rgb = select(bg, vec3<f32>(0.0), overlay);
    var roughness = select(select(0.58, 0.5, is_lip), 0.0, overlay);
    var gloss = 0.0;
    var transmittance = 1.0;
    var roughness_transmittance = 1.0;
    var k_acc = vec3<f32>(0.0);
    var s_acc = vec3<f32>(0.0);
    var pore_fill = 0.0;
    var powder_cov = 0.0;
    var uncovered = 1.0;
    var any_touched = false;

    let layer_count = comp_u.dims.z;
    for (var li: u32 = 0u; li < layer_count; li = li + 1u) {
        let layer = comp_layers[li];
        let lflags = layer.header.z;
        if (lflags & 1u) == 0u {
            continue;
        }
        let lregion = layer.header.y;
        if lregion != 0u && code != lregion {
            continue;
        }

        let idx = layer.header.x + cell;
        let amount = comp_scalar[idx];
        let mat = comp_material[idx];
        let thickness = mat.x + mat.y + mat.z;
        let total = amount + thickness;
        if total == 0.0 {
            continue;
        }
        any_touched = true;

        let is_powder = (lflags & 2u) != 0u;
        let is_gloss = (lflags & 4u) != 0u;
        let opacity = layer.params0.x;
        let absorption = layer.params0.y;
        let initial_vehicle = layer.params0.z;
        let dry_roughness = layer.params0.w;
        let base_roughness = layer.params1.x;
        let specular = layer.params1.y;

        let alpha = (1.0 - exp(-amount * 2.3 - mat.x * absorption)) * opacity;
        let coverage = (1.0 - exp(-total * 2.3)) * opacity;
        let wet = select(
            0.0,
            clamp(mat.z / (thickness * initial_vehicle), 0.0, 1.0),
            initial_vehicle > 0.0 && thickness > 0.0,
        );
        let fraction = thickness / max(total, 1e-12);
        let target_roughness = select(
            base_roughness,
            min(base_roughness + dry_roughness * (1.0 - wet) * fraction, 0.98),
            thickness > 0.0,
        );

        roughness_transmittance = roughness_transmittance * (1.0 - coverage);
        roughness = roughness + (target_roughness - roughness) * coverage;

        if cosmetic && !is_gloss {
            gloss = gloss * (1.0 - coverage);
        }

        if is_powder {
            powder_cov = max(powder_cov, coverage);
        } else {
            pore_fill = max(pore_fill, coverage);
        }

        if !is_gloss {
            uncovered = uncovered * (1.0 - alpha);
        }

        if is_gloss {
            gloss = max(gloss, coverage * (1.0 - fraction * (1.0 - specular * (0.35 + 0.65 * wet))));
        } else if use_km {
            let depth = (amount * 2.3 + mat.x * absorption) * opacity;
            k_acc = k_acc + depth * layer.km_k.xyz;
            s_acc = s_acc + depth * layer.km_s.xyz;
        } else {
            transmittance = transmittance * (1.0 - alpha);
            rgb = rgb * (1.0 - alpha) + layer.tint.xyz * alpha;
        }
    }

    if !any_touched {
        let out_c = select(
            vec4<f32>(quantize_byte(bg.x), quantize_byte(bg.y), quantize_byte(bg.z), 1.0),
            vec4<f32>(0.0, 0.0, 0.0, 0.0),
            overlay,
        );
        textureStore(out_color, coord, out_c);
        textureStore(out_transmit, coord, vec4<f32>(1.0, 1.0, 1.0, 0.0));
        textureStore(out_surface, coord, vec4<f32>(0.0, blank_rough, blank_r_tr, 0.0));
        return;
    }

    var tr_rgb = vec3<f32>(transmittance);
    if use_km {
        // Canal R
        if k_acc.x == 0.0 && s_acc.x == 0.0 {
            if overlay {
                rgb.x = 0.0;
                tr_rgb.x = 1.0;
            }
        } else if overlay {
            let l = km_layer_scalar(k_acc.x, s_acc.x);
            rgb.x = l.x;
            tr_rgb.x = l.y * l.y;
        } else {
            rgb.x = km_over_scalar(k_acc.x, s_acc.x, rgb.x);
        }
        // Canal G
        if k_acc.y == 0.0 && s_acc.y == 0.0 {
            if overlay {
                rgb.y = 0.0;
                tr_rgb.y = 1.0;
            }
        } else if overlay {
            let l = km_layer_scalar(k_acc.y, s_acc.y);
            rgb.y = l.x;
            tr_rgb.y = l.y * l.y;
        } else {
            rgb.y = km_over_scalar(k_acc.y, s_acc.y, rgb.y);
        }
        // Canal B
        if k_acc.z == 0.0 && s_acc.z == 0.0 {
            if overlay {
                rgb.z = 0.0;
                tr_rgb.z = 1.0;
            }
        } else if overlay {
            let l = km_layer_scalar(k_acc.z, s_acc.z);
            rgb.z = l.x;
            tr_rgb.z = l.y * l.y;
        } else {
            rgb.z = km_over_scalar(k_acc.z, s_acc.z, rgb.z);
        }
    }

    let color_alpha = select(1.0, quantize_byte(1.0 - uncovered), overlay);
    let surf_r_tr = select(0.0, quantize_byte(roughness_transmittance), overlay);

    textureStore(
        out_color,
        coord,
        vec4<f32>(quantize_byte(rgb.x), quantize_byte(rgb.y), quantize_byte(rgb.z), color_alpha),
    );
    textureStore(
        out_transmit,
        coord,
        vec4<f32>(
            quantize_byte(tr_rgb.x),
            quantize_byte(tr_rgb.y),
            quantize_byte(tr_rgb.z),
            quantize_byte(powder_cov),
        ),
    );
    textureStore(
        out_surface,
        coord,
        vec4<f32>(
            quantize_byte(gloss),
            quantize_byte(roughness),
            surf_r_tr,
            quantize_byte(pore_fill),
        ),
    );
}

// ---------------------------------------------------------------------------
// 5. `reduce_totals` (réduction parallèle en mémoire partagée par blocs de 512)
// ---------------------------------------------------------------------------

struct ReduceUniform {
    // (total_cells, num_blocks, cell_offset, 0)
    params: vec4<u32>,
};

@group(0) @binding(0) var<storage, read> red_scalar: array<f32>;
@group(0) @binding(1) var<storage, read> red_material: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> red_partials: array<vec4<f32>>;
@group(0) @binding(3) var<uniform> red_u: ReduceUniform;

var<workgroup> shared_sum: array<vec4<f32>, 64>;
var<workgroup> shared_aux: array<vec4<f32>, 64>;

@compute @workgroup_size(64, 1, 1)
fn reduce_totals(
    @builtin(local_invocation_id) lid: vec3<u32>,
    @builtin(workgroup_id) wid: vec3<u32>,
) {
    let block = wid.x;
    if block >= red_u.params.y {
        return;
    }
    let lane = lid.x;
    let total_cells = red_u.params.x;
    let start = block * CELLS_PER_BLOCK;
    let remaining = select(0u, total_cells - start, start < total_cells);
    let count = min(CELLS_PER_BLOCK, remaining);
    let base_offset = red_u.params.z + start;

    var totals = vec4<f32>(0.0);
    var aux = vec4<f32>(0.0);

    var i = lane;
    loop {
        if i >= count {
            break;
        }
        let idx = base_offset + i;
        let s = red_scalar[idx];
        let m = red_material[idx];
        totals = totals + vec4<f32>(s, m.x, m.y, m.z);
        aux.x = aux.x + (m.w - m.z);
        let local_min = min(s, min(min(m.x, m.y), min(m.z, m.w)));
        aux.y = min(aux.y, local_min);
        i = i + REDUCE_LANES;
    }

    shared_sum[lane] = totals;
    shared_aux[lane] = aux;
    workgroupBarrier();

    var stride = REDUCE_LANES >> 1u;
    loop {
        if stride == 0u {
            break;
        }
        if lane < stride {
            let next = lane + stride;
            shared_sum[lane] = shared_sum[lane] + shared_sum[next];
            let left = shared_aux[lane];
            let right = shared_aux[next];
            shared_aux[lane] = vec4<f32>(left.x + right.x, min(left.y, right.y), 0.0, 0.0);
        }
        workgroupBarrier();
        stride = stride >> 1u;
    }

    if lane == 0u {
        let out_idx = block * 2u;
        red_partials[out_idx] = shared_sum[0];
        red_partials[out_idx + 1u] = shared_aux[0];
    }
}
