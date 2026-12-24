//! Moteur de peinture CPU (`PaintAtlas`) : rejeu, étalement, prélèvement, checkpoints et composition.
use crate::domain::{FlowEvent, Layer, MakeupLook, Product, Stroke, require};
use crate::flow;
use crate::paint_engine::{
    BrushTransferReport, FILM_HZ, FilmProfile, FiniteBrushPlan, FxProfile, KmCoefficients,
    LayerGrid, LayerTile, MaterialTotals, PaintLayout, PigmentModel, PlannedStamp, RegionGridEntry,
    RegionGridMeta, SEAM_NEIGHBOURS, SparkleProfile, Stamp,
    brush_transfer::SurfaceGridRef,
    build_paint_layout, clean_tool,
    contact::{BrushContactSpec, ResolvedContact},
    film,
    film::{film_profile, flow_events, flow_spans, wet_fraction},
    find_region_grid,
    fx::{
        MAKEUP_FX_POWER_SCALE, MAKEUP_FX_SIZE_SCALE, brow_gel_coverage, fx_profile, has_fx,
        is_brow_gel_layer, is_fuzz_coating, sparkle_profile,
    },
    grain_noise,
    optics::{km_coefficients, km_layer, km_over},
    pickup::{PickupModel, PickupSurface, pickup_duration, pickup_stamp, pickup_surface_stamp},
    region_code, stroke_stamps, subzone_cells,
};
use serde_json::Value;

#[derive(Clone, Copy, Debug)]
struct PaintBounds {
    left: usize,
    top: usize,
    right: usize,
    bottom: usize,
}

fn paint_bounds(
    field: Option<&[f32]>,
    material: Option<&[f32]>,
    grid: &LayerGrid,
    size: usize,
    uniform: bool,
    direct: bool,
) -> Option<PaintBounds> {
    if field.is_none() && material.is_none() {
        return None;
    }
    let mut left = grid.width;
    let mut right = 0usize;
    let mut top = grid.height;
    let mut bottom = None;
    for y in 0..grid.height {
        let row = y * grid.width;
        for x in 0..grid.width {
            let index = row + x;
            let film_at = index * 4;
            let has_f = field.is_some_and(|f| f[index] != 0.0);
            let has_m = material.is_some_and(|m| {
                m[film_at] != 0.0 || m[film_at + 1] != 0.0 || m[film_at + 2] != 0.0
            });
            if !has_f && !has_m {
                continue;
            }
            if x < left {
                left = x;
            }
            if x > right {
                right = x;
            }
            if y < top {
                top = y;
            }
            bottom = Some(y);
        }
    }
    let bottom = bottom?;
    if uniform {
        return Some(PaintBounds {
            left,
            top,
            right,
            bottom,
        });
    }
    let scale = size as f64 / grid.resolution as f64;
    let b_left = if !direct && left <= 1 {
        0
    } else {
        (((grid.x0 + left) as isize - 2) as f64 * scale)
            .floor()
            .max(0.0) as usize
    };
    let b_right = if !direct && right + 2 >= grid.width {
        size - 1
    } else {
        (((grid.x0 + right + 2) as f64) * scale)
            .ceil()
            .min((size - 1) as f64) as usize
    };
    let b_top = if !direct && top <= 1 {
        0
    } else {
        (((grid.y0 + top) as isize - 2) as f64 * scale)
            .floor()
            .max(0.0) as usize
    };
    let b_bottom = if !direct && bottom + 2 >= grid.height {
        size - 1
    } else {
        (((grid.y0 + bottom + 2) as f64) * scale)
            .ceil()
            .min((size - 1) as f64) as usize
    };
    Some(PaintBounds {
        left: b_left,
        top: b_top,
        right: b_right,
        bottom: b_bottom,
    })
}

#[inline]
fn visual_byte(value: f64) -> u8 {
    (value.clamp(0.0, 1.0) * 255.0).round() as u8
}

#[inline]
fn round_byte(value: f64) -> u8 {
    (value * 255.0).round() as u8
}

#[derive(Clone, Debug)]
pub struct PaintCheckpoint {
    pub format: &'static str,
    pub layout: PaintLayout,
    pub tick: u32,
    pub stroke_count: usize,
    pub scalar: Vec<f32>,
    pub material: Vec<f32>,
    pub tools: Vec<f32>,
}

#[derive(Clone, Debug)]
pub struct ComposedFx {
    pub duo: Vec<u8>,
    pub glow: Vec<u8>,
    pub params: Vec<u8>,
    pub tint: Vec<u8>,
}

#[derive(Clone, Debug)]
pub struct ComposedAtlas {
    pub color: Vec<u8>,
    pub surface: Vec<u8>,
    pub transmit: Vec<u8>,
    pub brows: Vec<u8>,
    pub fuzz: Vec<u8>,
    pub finish: Vec<u8>,
    pub fx: Option<ComposedFx>,
}

fn has_cosmetic_surface(look: &MakeupLook) -> bool {
    look.strokes.iter().any(|stroke| {
        stroke
            .attributes
            .get("surface")
            .and_then(|s| s.get("response"))
            .and_then(Value::as_str)
            == Some("cosmetic-surface-v1")
    })
}

struct LayerState {
    id: String,
    grid_idx: Option<usize>,
    flow_tile: Option<LayerTile>,
    field: Option<Vec<f32>>,
    material: Option<Vec<f32>>,
    material_product: Option<Product>,
}

pub struct PaintAtlas {
    pub size: usize,
    uniform: LayerGrid,
    region_grids: Vec<RegionGridEntry>,
    subzone_cache: Vec<(Option<usize>, Vec<u32>)>,
    layers: Vec<LayerState>,
    surface_layers: Vec<Layer>,
    brush_fields: Vec<(String, [f32; 8])>,
    flow_config: Vec<FlowEvent>,
    flow_scratch: Vec<f32>,
    brush_plan: Option<FiniteBrushPlan>,
    pub tick: u32,
    pub last_transfer: Option<BrushTransferReport>,
}

impl PaintAtlas {
    pub fn new(
        size: usize,
        mask: Vec<u8>,
        region_grids: Vec<RegionGridEntry>,
    ) -> Result<Self, String> {
        require(mask.len() == size * size, "Taille du masque incompatible")?;
        Ok(Self {
            size,
            uniform: LayerGrid::uniform(size, mask),
            region_grids,
            subzone_cache: Vec::new(),
            layers: Vec::new(),
            surface_layers: Vec::new(),
            brush_fields: Vec::new(),
            flow_config: Vec::new(),
            flow_scratch: Vec::new(),
            brush_plan: None,
            tick: 0,
            last_transfer: None,
        })
    }

    pub fn mask(&self) -> &[u8] {
        &self.uniform.mask
    }

    pub fn reset(&mut self) {
        self.layers.clear();
        self.brush_fields.clear();
        self.brush_plan = None;
        self.last_transfer = None;
        self.tick = 0;
    }

    fn grid_by_idx(&self, idx: Option<usize>) -> &LayerGrid {
        match idx {
            Some(i) => &self.region_grids[i].grid,
            None => &self.uniform,
        }
    }

    fn layer_index(&self, layer_id: &str) -> Option<usize> {
        self.layers.iter().position(|l| l.id == layer_id)
    }

    fn ensure_layer_entry(&mut self, layer_id: &str) -> usize {
        if let Some(idx) = self.layer_index(layer_id) {
            idx
        } else {
            self.layers.push(LayerState {
                id: layer_id.to_owned(),
                grid_idx: None,
                flow_tile: None,
                field: None,
                material: None,
                material_product: None,
            });
            self.layers.len() - 1
        }
    }

    fn ensure_subzones(&mut self, grid_idx: Option<usize>) {
        if !self.subzone_cache.iter().any(|(k, _)| *k == grid_idx) {
            let cells = subzone_cells(self.grid_by_idx(grid_idx));
            self.subzone_cache.push((grid_idx, cells));
        }
    }

    fn subzones_for(&self, grid_idx: Option<usize>) -> Option<&[u32]> {
        self.subzone_cache
            .iter()
            .find(|(k, _)| *k == grid_idx)
            .map(|(_, v)| v.as_slice())
    }

    fn ensure_field(&mut self, idx: usize) {
        if self.layers[idx].field.is_none() {
            let g = self.grid_by_idx(self.layers[idx].grid_idx);
            let len = g.width * g.height;
            self.layers[idx].field = Some(vec![0.0; len]);
        }
    }

    fn ensure_material(&mut self, idx: usize, product: &Product) {
        if self.layers[idx].material.is_none() {
            let g = self.grid_by_idx(self.layers[idx].grid_idx);
            let len = g.width * g.height * 4;
            self.layers[idx].material = Some(vec![0.0; len]);
            self.layers[idx].material_product = Some(product.clone());
        }
    }

    fn tool_index(&mut self, product_id: &str) -> usize {
        if let Some(idx) = self
            .brush_fields
            .iter()
            .position(|(id, _)| id == product_id)
        {
            idx
        } else {
            self.brush_fields.push((product_id.to_owned(), [0.0; 8]));
            self.brush_fields.len() - 1
        }
    }

    pub fn tool_values(&self, product_id: &str) -> Option<&[f32; 8]> {
        self.brush_fields
            .iter()
            .find(|(id, _)| id == product_id)
            .map(|(_, v)| v)
    }

    pub fn field(&self, layer_id: &str) -> Option<&[f32]> {
        self.layer_index(layer_id)
            .and_then(|i| self.layers[i].field.as_deref())
    }

    pub fn material_field(&self, layer_id: &str) -> Option<&[f32]> {
        self.layer_index(layer_id)
            .and_then(|i| self.layers[i].material.as_deref())
    }

    pub fn clean_tool(&mut self, product_id: &str) {
        let idx = self.tool_index(product_id);
        clean_tool(&mut self.brush_fields[idx].1);
    }

    pub fn configure_simulation(&mut self, look: &MakeupLook) -> Result<(), String> {
        self.surface_layers = look.layers.clone();
        self.flow_config = flow_events(look);
        let has_density = look.density_model().is_some();
        let layout = if !self.flow_config.is_empty() || has_density {
            Some(build_paint_layout(
                self.size,
                &self.uniform.mask,
                look,
                &look.layers,
                &self.region_grids,
            )?)
        } else {
            None
        };
        for layer in &look.layers {
            self.ensure_layer_entry(&layer.id);
        }
        for state in &mut self.layers {
            state.flow_tile = None;
            state.grid_idx = None;
        }
        if let Some(ref l) = layout {
            for tile in &l.tiles {
                let idx = self.ensure_layer_entry(&tile.id);
                if !self.flow_config.is_empty() {
                    self.layers[idx].flow_tile = Some(tile.clone());
                }
                if let Some(res) = tile.resolution {
                    self.layers[idx].grid_idx =
                        find_region_grid(&self.region_grids, tile.region_code, res);
                }
            }
        }
        Ok(())
    }

    pub fn replay(&mut self, look: &MakeupLook) -> Result<(), String> {
        self.reset();
        self.configure_simulation(look)?;
        let cleans = if look.minor() >= 5 {
            look.tool_clean_events.as_deref().unwrap_or_default()
        } else {
            &[]
        };
        let mut next_clean = film::boundary_clean_count(look, 0);
        while let Some(c) = cleans.get(next_clean) {
            if c.after_stroke_id.is_some() {
                break;
            }
            self.advance_to_tick(c.tick)?;
            self.clean_tool(&c.product_id);
            next_clean += 1;
        }
        for stroke in &look.strokes {
            let layer = look
                .layers
                .iter()
                .find(|l| l.id == stroke.layer_id)
                .ok_or("Calque de geste absent")?;
            let product = look
                .products
                .iter()
                .find(|p| p.id == layer.product_id)
                .ok_or("Produit de calque absent")?;
            let contact = BrushContactSpec::from_stroke(stroke);
            let stamps = stroke_stamps(&stroke.samples, stroke.radius_uv, contact.as_ref());
            let has_material = stroke
                .attributes
                .get("material")
                .is_some_and(|v| !v.is_null());
            if !has_material {
                self.apply_batch(stroke, product, layer, &stamps, 0, stamps.len(), None)?;
            } else {
                let mut from = 0usize;
                while from < stamps.len() {
                    let tick = stamps[from]
                        .simulation_tick
                        .ok_or("Tick de simulation absent")?;
                    let mut end = from + 1;
                    while end < stamps.len() && stamps[end].simulation_tick == Some(tick) {
                        end += 1;
                    }
                    self.advance_to_tick(tick)?;
                    self.apply_batch(stroke, product, layer, &stamps, from, end, None)?;
                    from = end;
                }
            }
            while let Some(c) = cleans.get(next_clean) {
                if c.after_stroke_id.as_deref() != Some(stroke.id.as_str()) {
                    break;
                }
                self.advance_to_tick(c.tick)?;
                self.clean_tool(&c.product_id);
                next_clean += 1;
            }
        }
        if let Some(sim) = &look.simulation {
            self.advance_to_tick(sim.tick)?;
        }
        Ok(())
    }

    pub fn advance_to_tick(&mut self, tick: u32) -> Result<(), String> {
        require(
            tick >= self.tick && tick <= 108_000,
            "Temps matière invalide ou décroissant",
        )?;
        if !self.layers.iter().any(|l| l.material.is_some()) {
            self.tick = tick;
            return Ok(());
        }
        let spans = flow_spans(self.tick, tick, &self.flow_config);
        for span in spans {
            let elapsed = span.tick - self.tick;
            if span.flow {
                self.advance_flow(elapsed as usize)?;
            } else {
                self.dry(f64::from(elapsed) / FILM_HZ);
            }
            self.tick = span.tick;
        }
        Ok(())
    }

    fn advance_flow(&mut self, steps: usize) -> Result<(), String> {
        for idx in 0..self.layers.len() {
            if self.layers[idx].material.is_none() {
                continue;
            }
            let tile = self.layers[idx]
                .flow_tile
                .as_ref()
                .ok_or("Tuile d'étalement absente")?;
            let product = self.layers[idx]
                .material_product
                .as_ref()
                .ok_or("Produit matière absent")?;
            let grid = match self.layers[idx].grid_idx {
                Some(i) => &self.region_grids[i].grid,
                None => &self.uniform,
            };
            let coeff = flow::coefficients(product, grid.resolution);
            if coeff.k == 0.0 && coeff.decay == 1.0 {
                continue;
            }
            let patch = flow::Patch {
                width: grid.width,
                height: grid.height,
                left: tile.x - grid.x0,
                top: tile.y - grid.y0,
                right: tile.x - grid.x0 + tile.width,
                bottom: tile.y - grid.y0 + tile.height,
                region: tile.region_code,
            };
            let mask = &grid.mask;
            let data = self.layers[idx].material.as_mut().unwrap();
            let data_len = data.len();
            if self.flow_scratch.len() < data_len {
                self.flow_scratch.resize(data_len, 0.0);
            }
            flow::advance(
                data,
                &mut self.flow_scratch[..data_len],
                mask,
                patch,
                coeff,
                steps,
            )?;
        }
        Ok(())
    }

    fn dry(&mut self, duration: f64) {
        for layer in &mut self.layers {
            let (Some(data), Some(product)) = (&mut layer.material, &layer.material_product) else {
                continue;
            };
            let decay = (-film_profile(product).drying_rate * duration).exp();
            if decay == 1.0 {
                continue;
            }
            for chunk in data.chunks_exact_mut(4) {
                chunk[2] = (f64::from(chunk[2]) * decay) as f32;
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn apply_batch(
        &mut self,
        stroke: &Stroke,
        product: &Product,
        layer: &Layer,
        stamps: &[Stamp],
        from: usize,
        end: usize,
        planned: Option<&[PlannedStamp]>,
    ) -> Result<(), String> {
        let surface_val = stroke.attributes.get("surface").filter(|v| !v.is_null());
        let pickup_val = stroke.attributes.get("pickup").filter(|v| !v.is_null());
        let transfer_val = stroke.attributes.get("transfer").filter(|v| !v.is_null());
        let contact = BrushContactSpec::from_stroke(stroke);
        let needs_subzones = contact
            .as_ref()
            .is_some_and(|c| crate::paint_engine::face_target_bits(&c.target) != 0);

        if let Some(surface) = surface_val
            && planned.is_none()
        {
            let layer_ids = surface["layerIds"]
                .as_array()
                .ok_or("Calques de surface absents")?;
            let mut layers = Vec::with_capacity(layer_ids.len());
            for id_val in layer_ids {
                let id = id_val.as_str().ok_or("Identifiant de calque invalide")?;
                let entry = self
                    .surface_layers
                    .iter()
                    .find(|l| l.id == id)
                    .ok_or("Calque absent de la surface continue")?
                    .clone();
                layers.push(entry);
            }
            let continuation = surface
                .get("continuation")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let mut layer_indices = Vec::with_capacity(layers.len());
            for entry in &layers {
                let lidx = self.ensure_layer_entry(&entry.id);
                if needs_subzones {
                    self.ensure_subzones(self.layers[lidx].grid_idx);
                }
                layer_indices.push(lidx);
            }
            if let Some(pickup) = pickup_val {
                let model =
                    PickupModel::parse(pickup["model"].as_str().unwrap_or("brush-pickup-v1"));
                let mut extracted = Vec::with_capacity(layers.len());
                for (&lidx, entry) in layer_indices.iter().zip(&layers) {
                    self.ensure_field(lidx);
                    self.ensure_material(lidx, product);
                    let leg = self.layers[lidx].field.take().unwrap();
                    let mat = self.layers[lidx].material.take().unwrap();
                    let grid_idx = self.layers[lidx].grid_idx;
                    extracted.push((lidx, leg, mat, region_code(&entry.region), grid_idx));
                }
                let tidx = self.tool_index(&product.id);
                let mut tool = self.brush_fields[tidx].1;
                {
                    let mut surf_refs: Vec<PickupSurface<'_>> = extracted
                        .iter_mut()
                        .map(|(_, leg, mat, region, grid_idx)| PickupSurface {
                            legacy: leg.as_mut_slice(),
                            material: mat.as_mut_slice(),
                            region: *region,
                            grid: self.grid_by_idx(*grid_idx),
                            subzones: if needs_subzones {
                                self.subzones_for(*grid_idx)
                            } else {
                                None
                            },
                        })
                        .collect();
                    let start = from.max(usize::from(continuation));
                    for i in start..end {
                        pickup_surface_stamp(
                            &mut surf_refs,
                            &mut tool,
                            &stamps[i],
                            stroke.radius_uv,
                            product,
                            pickup_duration(stamps, i),
                            contact.as_ref(),
                            model,
                        );
                    }
                }
                self.brush_fields[tidx].1 = tool;
                for (lidx, leg, mat, _, _) in extracted {
                    self.layers[lidx].field = Some(leg);
                    self.layers[lidx].material = Some(mat);
                }
                self.last_transfer = None;
                return Ok(());
            }
            if transfer_val.is_some() {
                if from == 0 {
                    self.brush_plan = Some(FiniteBrushPlan::new(stroke, product)?);
                }
                let uniform = &self.uniform;
                let region_grids = &self.region_grids;
                let subzone_cache = &self.subzone_cache;
                let surf_refs: Vec<SurfaceGridRef<'_>> = layer_indices
                    .iter()
                    .zip(&layers)
                    .map(|(&lidx, entry)| {
                        let grid_idx = self.layers[lidx].grid_idx;
                        let grid = match grid_idx {
                            Some(i) => &region_grids[i].grid,
                            None => uniform,
                        };
                        let subzones = if needs_subzones {
                            subzone_cache
                                .iter()
                                .find(|(k, _)| *k == grid_idx)
                                .map(|(_, v)| v.as_slice())
                        } else {
                            None
                        };
                        SurfaceGridRef {
                            region: region_code(&entry.region),
                            grid,
                            subzones,
                        }
                    })
                    .collect();
                let transfers = self
                    .brush_plan
                    .as_mut()
                    .unwrap()
                    .append(&surf_refs, stamps, from, end)?;
                for entry in &layers {
                    let mut child = stroke.clone();
                    child.layer_id = entry.id.clone();
                    self.apply_batch(&child, product, entry, stamps, from, end, Some(&transfers))?;
                }
                self.last_transfer = self.brush_plan.as_ref().map(FiniteBrushPlan::report);
            } else {
                let start = from.max(usize::from(continuation));
                for entry in &layers {
                    let mut child = stroke.clone();
                    child.layer_id = entry.id.clone();
                    child.attributes.remove("surface");
                    self.apply_batch(&child, product, entry, stamps, start, end, None)?;
                }
            }
            return Ok(());
        }

        if pickup_val.is_some() {
            let region = region_code(&layer.region);
            if !product.allows(&layer.region) {
                return Ok(());
            }
            let tidx = self.tool_index(&product.id);
            let mut tool = self.brush_fields[tidx].1;
            let lidx = self.ensure_layer_entry(&layer.id);
            if tool[0] > 0.0 {
                self.ensure_field(lidx);
            }
            if f64::from(tool[1]) + f64::from(tool[2]) + f64::from(tool[3]) > 0.0 {
                self.ensure_material(lidx, product);
            }
            let grid_idx = self.layers[lidx].grid_idx;
            if needs_subzones {
                self.ensure_subzones(grid_idx);
            }
            let mut leg = self.layers[lidx].field.take();
            let mut mat = self.layers[lidx].material.take();
            let grid = self.grid_by_idx(grid_idx);
            let subzones = if needs_subzones {
                self.subzones_for(grid_idx)
            } else {
                None
            };
            for i in from..end {
                pickup_stamp(
                    leg.as_deref_mut(),
                    mat.as_deref_mut(),
                    &mut tool,
                    grid,
                    region,
                    &stamps[i],
                    stroke.radius_uv,
                    product,
                    pickup_duration(stamps, i),
                    contact.as_ref(),
                    subzones,
                )?;
            }
            self.layers[lidx].field = leg;
            self.layers[lidx].material = mat;
            self.brush_fields[tidx].1 = tool;
            self.last_transfer = None;
            return Ok(());
        }

        let region = region_code(&layer.region);
        if region == 0 || !product.allows(&layer.region) {
            return Ok(());
        }
        let has_material = stroke
            .attributes
            .get("material")
            .is_some_and(|v| !v.is_null());
        let lidx = self.ensure_layer_entry(&layer.id);
        if !has_material {
            self.ensure_field(lidx);
        }
        if has_material && stroke.mode == "deposit" {
            self.ensure_material(lidx, product);
        }
        let grid_idx = self.layers[lidx].grid_idx;
        if needs_subzones {
            self.ensure_subzones(grid_idx);
        }
        let owned_transfers = if transfer_val.is_some() && planned.is_none() {
            if from == 0 {
                self.brush_plan = Some(FiniteBrushPlan::new(stroke, product)?);
            }
            let grid = match grid_idx {
                Some(i) => &self.region_grids[i].grid,
                None => &self.uniform,
            };
            let subzones = if needs_subzones {
                self.subzone_cache
                    .iter()
                    .find(|(k, _)| *k == grid_idx)
                    .map(|(_, v)| v.as_slice())
            } else {
                None
            };
            let surf = [SurfaceGridRef {
                region,
                grid,
                subzones,
            }];
            Some(
                self.brush_plan
                    .as_mut()
                    .unwrap()
                    .append(&surf, stamps, from, end)?,
            )
        } else {
            None
        };
        let transfers = planned.or(owned_transfers.as_deref());
        let profile = film_profile(product);
        let powder = product.family == "powder";
        let has_transfer = transfer_val.is_some();
        let is_erase = stroke.mode == "erase";
        let is_smudge = stroke.mode == "smudge";
        let grain_param = product.parameters.grain;

        let mut field_vec = self.layers[lidx].field.take();
        let mut mat_vec = if has_material {
            self.layers[lidx].material.take()
        } else {
            None
        };
        let g = self.grid_by_idx(grid_idx);
        let subzones = if needs_subzones {
            self.subzones_for(grid_idx)
        } else {
            None
        };
        let resolution = g.resolution as f64;
        let radius = stroke.radius_uv * resolution;

        for (offset_idx, stamp) in stamps[from..end].iter().enumerate() {
            let cx = stamp.uv.u * resolution;
            let cy = (1.0 - stamp.uv.v) * resolution;
            let x0 = (cx - radius).floor().max(g.x0 as f64) as usize;
            let x1_f = (cx + radius).ceil().min((g.x0 + g.width - 1) as f64);
            let y0 = (cy - radius).floor().max(g.y0 as f64) as usize;
            let y1_f = (cy + radius).ceil().min((g.y0 + g.height - 1) as f64);
            if x1_f < x0 as f64 || y1_f < y0 as f64 {
                continue;
            }
            let x1 = x1_f as usize;
            let y1 = y1_f as usize;

            if is_smudge {
                for y in y0..=y1 {
                    let row = (y - g.y0) * g.width;
                    let dy_px = y as f64 + 0.5 - cy;
                    for x in x0..=x1 {
                        let i = row + (x - g.x0);
                        if g.mask[i] != region || (x as f64 + 0.5 - cx).hypot(dy_px) > radius {
                            continue;
                        }
                        let right = if x < g.x0 + g.width - 1 { i + 1 } else { i };
                        let down = if y < g.y0 + g.height - 1 {
                            i + g.width
                        } else {
                            i
                        };
                        for j in [right, down] {
                            if g.mask[j] != region {
                                continue;
                            }
                            if let Some(ref mut f) = field_vec {
                                let transfer =
                                    (f64::from(f[i]) - f64::from(f[j])) * 0.24 * stamp.pressure;
                                f[i] = (f64::from(f[i]) - transfer) as f32;
                                f[j] = (f64::from(f[j]) + transfer) as f32;
                            }
                            if let Some(ref mut m) = mat_vec {
                                let a = i * 4;
                                let b = j * 4;
                                let total = f64::from(m[a])
                                    + f64::from(m[a + 1])
                                    + f64::from(m[a + 2])
                                    + f64::from(m[b])
                                    + f64::from(m[b + 1])
                                    + f64::from(m[b + 2]);
                                let wet = wet_fraction(
                                    f64::from(m[a + 2]) + f64::from(m[b + 2]),
                                    total,
                                    profile.vehicle,
                                );
                                let mobility = profile.smudge_mobility
                                    * if powder { 1.0 } else { 0.1 + 0.9 * wet };
                                for c in 0..3 {
                                    let transfer = (f64::from(m[a + c]) - f64::from(m[b + c]))
                                        * 0.24
                                        * stamp.pressure
                                        * mobility;
                                    m[a + c] = (f64::from(m[a + c]) - transfer) as f32;
                                    m[b + c] = (f64::from(m[b + c]) + transfer) as f32;
                                    if c == 2 {
                                        m[a + 3] = (f64::from(m[a + 3]) - transfer) as f32;
                                        m[b + 3] = (f64::from(m[b + 3]) + transfer) as f32;
                                    }
                                }
                            }
                        }
                    }
                }
                continue;
            }

            let resolved_contact = contact
                .as_ref()
                .map(|spec| ResolvedContact::new(spec, stamp, stroke.radius_uv, g, subzones));
            let stamp_scale = transfers
                .and_then(|t| t.get(offset_idx))
                .map_or(stroke.load, |p| p.scale);

            for y in y0..=y1 {
                let row = (y - g.y0) * g.width;
                let dy_px = y as f64 + 0.5 - cy;
                for x in x0..=x1 {
                    let i = row + (x - g.x0);
                    if g.mask[i] != region {
                        continue;
                    }
                    let d = (x as f64 + 0.5 - cx).hypot(dy_px) / radius;
                    if d >= 1.0 {
                        continue;
                    }
                    let falloff = match &resolved_contact {
                        Some(k) => k.eval(x, y),
                        None => (1.0 - d * d).powf(if powder { 2.8 } else { 0.7 }),
                    };
                    if falloff <= 0.0 {
                        continue;
                    }
                    let grain = if powder {
                        if has_transfer {
                            1.0 - grain_param
                                + 2.0 * grain_param * grain_noise(x as u32, y as u32, stroke.seed)
                        } else {
                            0.65 + 0.7 * grain_noise(x as u32, y as u32, stroke.seed)
                        }
                    } else {
                        1.0
                    };
                    let amount = falloff * stamp.pressure * stamp_scale * 0.18 * grain;
                    let retention = (1.0 - falloff * stamp.pressure * 0.55).max(0.0);
                    if let Some(ref mut f) = field_vec
                        && (!has_material || is_erase)
                    {
                        let cur = f64::from(f[i]);
                        f[i] = if is_erase {
                            (cur * retention) as f32
                        } else {
                            (cur + amount) as f32
                        };
                    }
                    if let Some(ref mut m) = mat_vec {
                        let offset = i * 4;
                        if is_erase {
                            let mut removed = 0.0;
                            for c in 0..3 {
                                let old = f64::from(m[offset + c]);
                                let next = (old * retention) as f32;
                                m[offset + c] = next;
                                if c < 2 {
                                    removed += old - f64::from(next);
                                }
                            }
                            m[offset + 3] = (f64::from(m[offset + 3]) + removed) as f32;
                        } else {
                            m[offset] = (f64::from(m[offset]) + amount * profile.pigment) as f32;
                            m[offset + 1] =
                                (f64::from(m[offset + 1]) + amount * profile.binder) as f32;
                            m[offset + 2] =
                                (f64::from(m[offset + 2]) + amount * profile.vehicle) as f32;
                            m[offset + 3] =
                                (f64::from(m[offset + 3]) + amount * profile.vehicle) as f32;
                        }
                    }
                }
            }
        }

        self.layers[lidx].field = field_vec;
        if has_material {
            self.layers[lidx].material = mat_vec;
        }
        self.last_transfer = if owned_transfers.is_some() {
            self.brush_plan.as_ref().map(FiniteBrushPlan::report)
        } else {
            None
        };
        Ok(())
    }

    pub fn checkpoint(&self, look: &MakeupLook) -> Result<PaintCheckpoint, String> {
        require(
            u64::from(self.tick) == look.tick(),
            "Horloge du checkpoint incohérente",
        )?;
        let layout = build_paint_layout(
            self.size,
            &self.uniform.mask,
            look,
            &look.layers,
            &self.region_grids,
        )?;
        let mut scalar = vec![0.0_f32; layout.count];
        let mut material = vec![0.0_f32; layout.count * 4];
        for tile in &layout.tiles {
            let state = self.layer_index(&tile.id).map(|i| &self.layers[i]);
            let source = state.and_then(|s| s.field.as_deref());
            let film_buf = state.and_then(|s| s.material.as_deref());
            for y in 0..tile.height {
                for x in 0..tile.width {
                    let a = if tile.resolution.is_none() {
                        (tile.y + y) * self.size + tile.x + x
                    } else {
                        y * tile.width + x
                    };
                    let b = tile.offset + y * tile.width + x;
                    if let Some(s) = source {
                        scalar[b] = s[a];
                    }
                    if let Some(f) = film_buf {
                        let a4 = a * 4;
                        let b4 = b * 4;
                        material[b4..b4 + 4].copy_from_slice(&f[a4..a4 + 4]);
                    }
                }
            }
        }
        let has_pickup = look.minor() >= 5;
        let mut tools = if has_pickup {
            vec![0.0_f32; look.products.len() * 8]
        } else {
            Vec::new()
        };
        if has_pickup {
            for (i, product) in look.products.iter().enumerate() {
                if let Some(vals) = self.tool_values(&product.id) {
                    tools[i * 8..i * 8 + 8].copy_from_slice(vals);
                }
            }
        }
        Ok(PaintCheckpoint {
            format: if has_pickup {
                "paint-f32-v2"
            } else {
                "paint-f32-v1"
            },
            layout,
            tick: self.tick,
            stroke_count: look.strokes.len(),
            scalar,
            material,
            tools,
        })
    }

    pub fn material_totals(&self) -> MaterialTotals {
        let mut groups: Vec<(usize, MaterialTotals)> = Vec::new();
        for layer in &self.layers {
            let Some(data) = layer.material.as_deref() else {
                continue;
            };
            let res = self.grid_by_idx(layer.grid_idx).resolution;
            let entry = if let Some(pos) = groups.iter().position(|(r, _)| *r == res) {
                &mut groups[pos].1
            } else {
                groups.push((res, MaterialTotals::default()));
                &mut groups.last_mut().unwrap().1
            };
            for c in data.chunks_exact(4) {
                entry.pigment += f64::from(c[0]);
                entry.binder += f64::from(c[1]);
                entry.vehicle += f64::from(c[2]);
                entry.released += f64::from(c[3]) - f64::from(c[2]);
            }
        }
        let mut result = MaterialTotals::default();
        for (res, g) in groups {
            let area = (res as f64) * (res as f64);
            result.pigment += g.pigment / area;
            result.binder += g.binder / area;
            result.vehicle += g.vehicle / area;
            result.released += g.released / area;
        }
        result.released = result.released.max(0.0);
        result
    }

    pub fn mass(&self, layer_id: Option<&str>) -> f64 {
        let mut groups: Vec<(usize, f64)> = Vec::new();
        let mut add = |res: usize, val: f64| {
            if let Some(pos) = groups.iter().position(|(r, _)| *r == res) {
                groups[pos].1 += val;
            } else {
                groups.push((res, val));
            }
        };
        for layer in &self.layers {
            if layer_id.is_some_and(|target| target != layer.id) {
                continue;
            }
            let res = self.grid_by_idx(layer.grid_idx).resolution;
            if let Some(field) = layer.field.as_deref() {
                let mut sum = 0.0;
                for &v in field {
                    sum += f64::from(v);
                }
                add(res, sum);
            }
            if let Some(mat) = layer.material.as_deref() {
                let mut sum = 0.0;
                for c in mat.chunks_exact(4) {
                    sum += f64::from(c[0]) + f64::from(c[1]) + f64::from(c[2]);
                }
                add(res, sum);
            }
        }
        groups
            .into_iter()
            .map(|(res, sum)| sum / ((res as f64) * (res as f64)))
            .sum()
    }

    pub fn compose(
        &self,
        look: &MakeupLook,
        base: [f64; 3],
        lip: [f64; 3],
        overlay: bool,
        model: PigmentModel,
    ) -> ComposedAtlas {
        let size = self.size;
        let byte_count = size * size * 4;
        let km = model == PigmentModel::PigmentKmV1;
        let cosmetic = has_cosmetic_surface(look);

        let mut color = vec![0u8; byte_count];
        let mut surface = vec![0u8; byte_count];
        let mut transmit = vec![0u8; byte_count];
        let mut brows = vec![0u8; byte_count];
        let mut fuzz = vec![0u8; byte_count];
        let mut finish = vec![255u8; byte_count];

        let mut visible_layers: Vec<&Layer> = look.layers.iter().filter(|l| l.visible).collect();
        visible_layers.sort_by_key(|l| l.order);

        struct Prepared<'a> {
            opacity: f64,
            field: Option<&'a [f32]>,
            material: Option<&'a [f32]>,
            grid: &'a LayerGrid,
            is_uniform: bool,
            region: u8,
            direct: bool,
            use_filter: bool,
            scale: f64,
            fuzz_coating: bool,
            brow_gel: bool,
            is_powder: bool,
            is_gloss: bool,
            roughness: f64,
            specular: f64,
            tint: [f64; 3],
            bounds: PaintBounds,
            sparkle: SparkleProfile,
            fx: FxProfile,
            profile: FilmProfile,
            optics: Option<KmCoefficients>,
        }

        let mut prepared = Vec::with_capacity(visible_layers.len());
        let mut km_cache: Vec<(&str, KmCoefficients)> = Vec::new();
        for layer in visible_layers {
            let Some(product) = look.products.iter().find(|p| p.id == layer.product_id) else {
                continue;
            };
            let state = self.layer_index(&layer.id).map(|i| &self.layers[i]);
            let field = state.and_then(|s| s.field.as_deref());
            let material = state.and_then(|s| s.material.as_deref());
            let grid_idx = state.and_then(|s| s.grid_idx);
            let is_uniform = grid_idx.is_none();
            let grid = self.grid_by_idx(grid_idx);
            let fuzz_coating = is_fuzz_coating(product);
            let brow_gel = is_brow_gel_layer(product, &layer.region);
            let direct = fuzz_coating || brow_gel;
            let Some(bounds) = paint_bounds(field, material, grid, size, is_uniform, direct) else {
                continue;
            };
            let region = region_code(&layer.region);
            let scale = grid.resolution as f64 / size as f64;
            let optics = if km {
                if let Some((_, c)) = km_cache.iter().find(|(id, _)| *id == product.id) {
                    Some(*c)
                } else {
                    let c = km_coefficients(product);
                    km_cache.push((product.id.as_str(), c));
                    Some(c)
                }
            } else {
                None
            };
            prepared.push(Prepared {
                opacity: layer.opacity,
                field,
                material,
                grid,
                is_uniform,
                region,
                direct,
                use_filter: !direct && !is_uniform && grid.resolution < size,
                scale,
                fuzz_coating,
                brow_gel,
                is_powder: product.family == "powder",
                is_gloss: product.family == "gloss",
                roughness: product.parameters.roughness,
                specular: product.parameters.specular,
                tint: product.parameters.optical_tint_linear,
                bounds,
                sparkle: sparkle_profile(product),
                fx: fx_profile(product),
                profile: film_profile(product),
                optics,
            });
        }

        let mut fx_out = if prepared.iter().any(|p| has_fx(&p.fx)) {
            Some(ComposedFx {
                duo: vec![0u8; byte_count],
                glow: vec![0u8; byte_count],
                params: vec![0u8; byte_count],
                tint: vec![0u8; byte_count],
            })
        } else {
            None
        };

        let blank_base: [u8; 3] = [
            visual_byte(if km {
                km_over(0.0, 0.0, base[0])
            } else {
                base[0]
            }),
            visual_byte(if km {
                km_over(0.0, 0.0, base[1])
            } else {
                base[1]
            }),
            visual_byte(if km {
                km_over(0.0, 0.0, base[2])
            } else {
                base[2]
            }),
        ];
        let blank_lip: [u8; 3] = [
            visual_byte(if km {
                km_over(0.0, 0.0, lip[0])
            } else {
                lip[0]
            }),
            visual_byte(if km {
                km_over(0.0, 0.0, lip[1])
            } else {
                lip[1]
            }),
            visual_byte(if km {
                km_over(0.0, 0.0, lip[2])
            } else {
                lip[2]
            }),
        ];
        let outside: [u8; 3] = [
            (base[0] * 255.0).round() as u8,
            (base[1] * 255.0).round() as u8,
            (base[2] * 255.0).round() as u8,
        ];
        let opacity_byte = if overlay { 0u8 } else { 255u8 };
        let blank_color_out = [
            if overlay { 0 } else { outside[0] },
            if overlay { 0 } else { outside[1] },
            if overlay { 0 } else { outside[2] },
            opacity_byte,
        ];
        let blank_color_base = [
            if overlay { 0 } else { blank_base[0] },
            if overlay { 0 } else { blank_base[1] },
            if overlay { 0 } else { blank_base[2] },
            opacity_byte,
        ];
        let blank_color_lip = [
            if overlay { 0 } else { blank_lip[0] },
            if overlay { 0 } else { blank_lip[1] },
            if overlay { 0 } else { blank_lip[2] },
            opacity_byte,
        ];
        let blank_surface_base = [
            0u8,
            if overlay { 0 } else { 148 },
            if overlay { 255 } else { 0 },
            0u8,
        ];
        let blank_surface_lip = [
            0u8,
            if overlay { 0 } else { 128 },
            if overlay { 255 } else { 0 },
            0u8,
        ];
        let blank_transmit = [255u8, 255, 255, 0];

        let mut row_layers: Vec<usize> = Vec::with_capacity(prepared.len());
        let mut taps = [0usize; 4];
        let mut weights = [0.0_f64; 4];

        for y in 0..size {
            row_layers.clear();
            let mut left = size;
            let mut right = 0usize;
            let mut has_row = false;
            for (idx, p) in prepared.iter().enumerate() {
                if y >= p.bounds.top && y <= p.bounds.bottom {
                    row_layers.push(idx);
                    left = left.min(p.bounds.left);
                    right = right.max(p.bounds.right);
                    has_row = true;
                }
            }
            let row_pixel = y * size;
            for x in 0..size {
                let i = row_pixel + x;
                let offset = i * 4;
                let code = self.uniform.mask[i];
                let is_lip = code == 3 || code == 4;
                brows[offset + 3] = 255;

                if code == 0 || !has_row || x < left || x > right {
                    let bc = if code == 0 {
                        blank_color_out
                    } else if is_lip {
                        blank_color_lip
                    } else {
                        blank_color_base
                    };
                    color[offset..offset + 4].copy_from_slice(&bc);
                    surface[offset..offset + 4].copy_from_slice(if is_lip {
                        &blank_surface_lip
                    } else {
                        &blank_surface_base
                    });
                    transmit[offset..offset + 4].copy_from_slice(&blank_transmit);
                    finish[offset + 1] = 0;
                    finish[offset + 2] = 0;
                    continue;
                }

                let mut fuzz_pixel = [0.0_f64; 4];
                let background = if is_lip { lip } else { base };
                let mut rgb = if overlay { [0.0; 3] } else { background };
                let mut roughness = if overlay {
                    0.0
                } else if is_lip {
                    0.5
                } else {
                    0.58
                };
                let mut gloss = 0.0_f64;
                let mut transmittance = 1.0_f64;
                let mut roughness_transmittance = 1.0_f64;
                let mut specular = 1.0_f64;
                let mut glitter = 0.0_f64;
                let mut pearl = 0.0_f64;
                let mut strength = 0.0_f64;
                let mut power = 0.0_f64;
                let mut sparkle_density = 0.0_f64;
                let mut sparkle_size = 0.0_f64;
                let mut shift = [0.0_f64; 3];
                let mut fluor = [0.0_f64; 3];
                let mut sparkle_tint = [0.0_f64; 3];
                let mut k = [0.0_f64; 3];
                let mut s = [0.0_f64; 3];
                let mut pore_fill = 0.0_f64;
                let mut powder_cov = 0.0_f64;
                let mut uncovered = 1.0_f64;
                let mut brow_uncovered = 1.0_f64;
                let mut any_touched = false;

                for &idx in &row_layers {
                    let p = &prepared[idx];
                    if x < p.bounds.left || x > p.bounds.right {
                        continue;
                    }
                    let j: isize = if p.is_uniform {
                        i as isize
                    } else if p.direct {
                        let gx = ((x as f64 + 0.5) * p.scale - 1e-3).floor() as isize
                            - p.grid.x0 as isize;
                        let gy = ((y as f64 + 0.5) * p.scale - 1e-3).floor() as isize
                            - p.grid.y0 as isize;
                        if gx < 0
                            || gy < 0
                            || gx >= p.grid.width as isize
                            || gy >= p.grid.height as isize
                        {
                            -1
                        } else {
                            gy * p.grid.width as isize + gx
                        }
                    } else if code != p.region {
                        -1
                    } else {
                        let gx = (((x as f64 + 0.5) * p.scale - 1e-3).floor() as isize
                            - p.grid.x0 as isize)
                            .clamp(0, p.grid.width as isize - 1);
                        let gy = (((y as f64 + 0.5) * p.scale - 1e-3).floor() as isize
                            - p.grid.y0 as isize)
                            .clamp(0, p.grid.height as isize - 1);
                        let mut found = -1isize;
                        for &(dx, dy) in &SEAM_NEIGHBOURS {
                            let nx = gx + dx;
                            let ny = gy + dy;
                            if nx >= 0
                                && ny >= 0
                                && nx < p.grid.width as isize
                                && ny < p.grid.height as isize
                            {
                                let cell = ny as usize * p.grid.width + nx as usize;
                                if p.grid.mask[cell] == p.region {
                                    found = cell as isize;
                                    break;
                                }
                            }
                        }
                        found
                    };
                    if j < 0 {
                        continue;
                    }
                    let ju = j as usize;

                    let (mut amount, mut pigment, mut binder, mut vehicle) = (
                        p.field.map_or(0.0, |f| f64::from(f[ju])),
                        p.material.map_or(0.0, |m| f64::from(m[ju * 4])),
                        p.material.map_or(0.0, |m| f64::from(m[ju * 4 + 1])),
                        p.material.map_or(0.0, |m| f64::from(m[ju * 4 + 2])),
                    );

                    if p.use_filter {
                        let fx_coord = (x as f64 + 0.5) * p.scale - 0.5 - p.grid.x0 as f64;
                        let fy_coord = (y as f64 + 0.5) * p.scale - 0.5 - p.grid.y0 as f64;
                        let fx0 = fx_coord.floor() as isize;
                        let fy0 = fy_coord.floor() as isize;
                        let wx = fx_coord - fx0 as f64;
                        let wy = fy_coord - fy0 as f64;
                        let mut count = 0usize;
                        let mut sum = 0.0_f64;
                        for corner in 0..4usize {
                            let dx = corner & 1;
                            let dy = corner >> 1;
                            let cx = fx0 + dx as isize;
                            let cy = fy0 + dy as isize;
                            if cx < 0
                                || cy < 0
                                || cx >= p.grid.width as isize
                                || cy >= p.grid.height as isize
                            {
                                continue;
                            }
                            let cell = cy as usize * p.grid.width + cx as usize;
                            if p.grid.mask[cell] != p.region {
                                continue;
                            }
                            let w = (if dx != 0 { wx } else { 1.0 - wx })
                                * (if dy != 0 { wy } else { 1.0 - wy });
                            taps[count] = cell;
                            weights[count] = w;
                            sum += w;
                            count += 1;
                        }
                        if sum > 1e-6 {
                            amount = 0.0;
                            pigment = 0.0;
                            binder = 0.0;
                            vehicle = 0.0;
                            for t in 0..count {
                                let w = weights[t] / sum;
                                let c = taps[t];
                                if let Some(f) = p.field {
                                    amount += w * f64::from(f[c]);
                                }
                                if let Some(m) = p.material {
                                    let c4 = c * 4;
                                    pigment += w * f64::from(m[c4]);
                                    binder += w * f64::from(m[c4 + 1]);
                                    vehicle += w * f64::from(m[c4 + 2]);
                                }
                            }
                        }
                    }

                    if p.fuzz_coating {
                        let alpha = (1.0 - (-amount * 2.3 - pigment * p.profile.absorption).exp())
                            * p.opacity;
                        if alpha != 0.0 {
                            any_touched = true;
                            for (dst, &tint) in fuzz_pixel.iter_mut().zip(&p.tint) {
                                *dst = *dst * (1.0 - alpha) + tint * alpha;
                            }
                            fuzz_pixel[3] += (1.0 - fuzz_pixel[3]) * alpha;
                        }
                        continue;
                    }
                    if p.brow_gel {
                        let cov = brow_gel_coverage(amount, binder, p.opacity);
                        if cov != 0.0 {
                            any_touched = true;
                            brow_uncovered *= 1.0 - cov;
                        }
                        continue;
                    }
                    let thickness = pigment + binder + vehicle;
                    let total = amount + thickness;
                    if total == 0.0 {
                        continue;
                    }
                    any_touched = true;
                    let alpha =
                        (1.0 - (-amount * 2.3 - pigment * p.profile.absorption).exp()) * p.opacity;
                    let coverage = (1.0 - (-total * 2.3).exp()) * p.opacity;
                    let wet = wet_fraction(vehicle, thickness, p.profile.vehicle);
                    let fraction = thickness / total.max(1e-12);
                    let target_roughness = if thickness > 0.0 {
                        (p.roughness + p.profile.dry_roughness * (1.0 - wet) * fraction).min(0.98)
                    } else {
                        p.roughness
                    };
                    glitter += (p.sparkle.glitter - glitter) * coverage;
                    pearl += (p.sparkle.pearl - pearl) * coverage;
                    if fx_out.is_some() {
                        for c in 0..3 {
                            shift[c] += (p.fx.shift[c] * p.fx.strength - shift[c]) * coverage;
                            fluor[c] += (p.fx.fluorescence[c] - fluor[c]) * coverage;
                            sparkle_tint[c] +=
                                (p.fx.tint[c] * p.fx.glitter - sparkle_tint[c]) * coverage;
                        }
                        strength += (p.fx.strength - strength) * coverage;
                        power += (p.fx.power * p.fx.strength - power) * coverage;
                        sparkle_density += (p.fx.glitter - sparkle_density) * coverage;
                        sparkle_size += (p.fx.size_mm * p.fx.glitter - sparkle_size) * coverage;
                    }
                    roughness_transmittance *= 1.0 - coverage;
                    roughness += (target_roughness - roughness) * coverage;
                    if cosmetic {
                        specular += (p.specular - specular) * coverage;
                        if !p.is_gloss {
                            gloss *= 1.0 - coverage;
                        }
                    }
                    if p.is_powder {
                        powder_cov = powder_cov.max(coverage);
                    } else {
                        pore_fill = pore_fill.max(coverage);
                    }
                    if !p.is_gloss {
                        uncovered *= 1.0 - alpha;
                    }
                    if p.is_gloss {
                        gloss = gloss.max(
                            coverage * (1.0 - fraction * (1.0 - p.specular * (0.35 + 0.65 * wet))),
                        );
                    } else if let Some(ref optics) = p.optics {
                        let depth = (amount * 2.3 + pigment * p.profile.absorption) * p.opacity;
                        for c in 0..3 {
                            k[c] += depth * optics.absorption[c];
                            s[c] += depth * optics.scattering[c];
                        }
                    } else {
                        transmittance *= 1.0 - alpha;
                        for (dst, &tint) in rgb.iter_mut().zip(&p.tint) {
                            *dst = *dst * (1.0 - alpha) + tint * alpha;
                        }
                    }
                }

                if !any_touched {
                    color[offset..offset + 4].copy_from_slice(if is_lip {
                        &blank_color_lip
                    } else {
                        &blank_color_base
                    });
                    surface[offset..offset + 4].copy_from_slice(if is_lip {
                        &blank_surface_lip
                    } else {
                        &blank_surface_base
                    });
                    transmit[offset..offset + 4].copy_from_slice(&blank_transmit);
                    finish[offset + 1] = 0;
                    finish[offset + 2] = 0;
                    if let Some(ref mut fx_o) = fx_out {
                        fx_o.params[offset + 3] = 255;
                        fx_o.tint[offset..offset + 4].copy_from_slice(&[255, 255, 255, 0]);
                    }
                    continue;
                }

                for c in 0..4 {
                    fuzz[offset + c] = visual_byte(fuzz_pixel[c]);
                }
                if km {
                    for c in 0..3 {
                        if k[c] == 0.0 && s[c] == 0.0 {
                            if overlay {
                                rgb[c] = 0.0;
                                transmit[offset + c] = 255;
                            }
                        } else if overlay {
                            let layer_km = km_layer(k[c], s[c]);
                            rgb[c] = layer_km.reflectance;
                            transmit[offset + c] =
                                round_byte(layer_km.transmittance * layer_km.transmittance);
                        } else {
                            rgb[c] = km_over(k[c], s[c], rgb[c]);
                        }
                    }
                } else {
                    let tb = round_byte(transmittance);
                    transmit[offset] = tb;
                    transmit[offset + 1] = tb;
                    transmit[offset + 2] = tb;
                }
                transmit[offset + 3] = round_byte(powder_cov);
                for c in 0..3 {
                    color[offset + c] = visual_byte(rgb[c]);
                }
                color[offset + 3] = if overlay {
                    round_byte(1.0 - uncovered)
                } else {
                    255
                };
                finish[offset] = round_byte(specular);
                finish[offset + 1] = round_byte(glitter);
                finish[offset + 2] = round_byte(pearl);
                if let Some(ref mut fx_o) = fx_out {
                    for c in 0..3 {
                        fx_o.duo[offset + c] = visual_byte(if strength > 1e-6 {
                            shift[c] / strength
                        } else {
                            0.0
                        });
                        fx_o.glow[offset + c] = visual_byte(fluor[c]);
                        fx_o.tint[offset + c] = visual_byte(if sparkle_density > 1e-6 {
                            sparkle_tint[c] / sparkle_density
                        } else {
                            1.0
                        });
                    }
                    fx_o.duo[offset + 3] = visual_byte(strength);
                    // Densité sur 16 bits (OP-13) : octet haut ici, reste dans `tint.a`.
                    let density = (sparkle_density.clamp(0.0, 1.0) * 65025.0).round() as u32;
                    fx_o.glow[offset + 3] = (density / 255) as u8;
                    fx_o.params[offset] = visual_byte(if strength > 1e-6 {
                        power / strength / MAKEUP_FX_POWER_SCALE
                    } else {
                        0.0
                    });
                    // Taille elle-même (G) et présence (B), comme `PaintAtlas.compose` depuis le 10 décembre.
                    if sparkle_density > 1e-6 {
                        fx_o.params[offset + 1] =
                            visual_byte(sparkle_size / sparkle_density / MAKEUP_FX_SIZE_SCALE);
                        fx_o.params[offset + 2] = 255;
                    }
                    fx_o.params[offset + 3] = 255;
                    fx_o.tint[offset + 3] = (density % 255) as u8;
                }
                surface[offset] = round_byte(gloss);
                surface[offset + 1] = round_byte(roughness);
                surface[offset + 2] = if overlay {
                    round_byte(roughness_transmittance)
                } else {
                    0
                };
                surface[offset + 3] = round_byte(pore_fill);
                brows[offset] = round_byte(1.0 - brow_uncovered);
            }
        }

        ComposedAtlas {
            color,
            surface,
            transmit,
            brows,
            fuzz,
            finish,
            fx: fx_out,
        }
    }
}

/// Construit les grilles régionales depuis un jeu de descripteurs et un tampon d'octets concaténé.
pub fn unpack_region_grids(
    metas: &[RegionGridMeta],
    blob: &[u8],
) -> Result<Vec<RegionGridEntry>, String> {
    let mut entries = Vec::with_capacity(metas.len());
    let mut offset = 0usize;
    for meta in metas {
        let code = region_code(&meta.region);
        require(code > 0, "Région inconnue dans les grilles")?;
        let len = meta
            .width
            .checked_mul(meta.height)
            .ok_or("Dimensions de grille régionale invalides")?;
        require(
            offset.checked_add(len).is_some_and(|end| end <= blob.len()),
            "Tampon de grilles régionales tronqué",
        )?;
        entries.push(RegionGridEntry {
            region_code: code,
            grid: LayerGrid {
                resolution: meta.resolution,
                x0: meta.x0,
                y0: meta.y0,
                width: meta.width,
                height: meta.height,
                mask: blob[offset..offset + len].to_vec(),
            },
        });
        offset += len;
    }
    require(
        offset == blob.len(),
        "Octets excédentaires dans les grilles régionales",
    )?;
    Ok(entries)
}
