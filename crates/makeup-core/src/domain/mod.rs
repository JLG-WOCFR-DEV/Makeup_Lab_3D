//! Contrat immuable. La désérialisation passe toujours par le schéma historique et les règles métier.
mod products;
pub(crate) mod schema;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
mod types;
pub use types::*;

pub(crate) fn require(condition: bool, message: &str) -> Result<(), String> {
    if condition {
        Ok(())
    } else {
        Err(message.into())
    }
}
/// Lit un type typé en passant par `Value` : un seul lecteur généré par type, donc un module WASM plus petit.
/// Réservé aux entiers et aux Float64 : un Float32 se lit directement, sans double arrondi.
pub(crate) fn read_json<T: serde::de::DeserializeOwned>(text: &str) -> Result<T, String> {
    let value: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    serde_json::from_value(value).map_err(|e| e.to_string())
}
#[derive(Clone, Debug, Serialize)]
#[serde(transparent)]
pub struct MakeupLook(LookData);
impl<'de> Deserialize<'de> for MakeupLook {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        Self::parse(&value.to_string()).map_err(serde::de::Error::custom)
    }
}
impl std::ops::Deref for MakeupLook {
    type Target = LookData;
    fn deref(&self) -> &LookData {
        &self.0
    }
}
pub(crate) fn array(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
pub(crate) fn field<'a>(fields: &'a Attributes, name: &str) -> &'a Value {
    fields.get(name).unwrap_or(&Value::Null)
}
pub(crate) const REGIONS: [&str; 13] = [
    "rightCheek",
    "leftCheek",
    "upperLip",
    "lowerLip",
    "rightEyelid",
    "leftEyelid",
    "faceSkin",
    "rightEyebrow",
    "leftEyebrow",
    "neck",
    "rightEyelashes",
    "leftEyelashes",
    "outerSkin",
];

fn integer_numbers(v: &mut Value) {
    match v {
        Value::Array(a) => a.iter_mut().for_each(integer_numbers),
        Value::Object(o) => o.values_mut().for_each(integer_numbers),
        Value::Number(n) if n.is_f64() => {
            let x = n.as_f64().unwrap();
            if x.fract() == 0. && x.abs() <= 9_007_199_254_740_991. {
                *v = (x as i64).into()
            }
        }
        _ => {}
    }
}
impl MakeupLook {
    pub fn parse(text: &str) -> Result<Self, String> {
        require(
            text.len() <= 20_000_000 && text.encode_utf16().count() <= 5_000_000,
            "Look supérieur à 5 Mo",
        )?;
        let mut v: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let minor = (1..=26)
            .find(|n| v["schemaVersion"] == format!("0.{n}.0"))
            .ok_or("Version de look inconnue")?;
        integer_numbers(&mut v);
        schema::validate(&v, minor)?;
        let look = Self(serde_json::from_value(v).map_err(|e| e.to_string())?);
        look.validate(minor)?;
        Ok(look)
    }
    pub fn minor(&self) -> usize {
        self.schema_version
            .split('.')
            .nth(1)
            .unwrap()
            .parse()
            .unwrap()
    }
    pub fn tick(&self) -> u64 {
        self.simulation.as_ref().map_or(0, |s| u64::from(s.tick))
    }
    pub fn density_model(&self) -> Option<&str> {
        self.atlas_density.as_ref().map(|d| d.model.as_str())
    }
    pub fn cell_limit(&self) -> usize {
        if self.minor() >= 15 {
            4_000_000
        } else {
            2_000_000
        }
    }
    fn mask(&self, v: usize) -> Result<usize, String> {
        let a = &self.atlas;
        let mask = a.region_mask_version.as_str();
        let d = self.density_model();
        let expected = match v {
            1..=5 => 1,
            6 | 7 => 2,
            8 if mask == "p0-polygons-v1" => 1,
            8 => 2,
            9 => 3,
            10 => 4,
            11..=18 if d == Some("atlas-density-v4") => 5,
            11..=18 if d == Some("atlas-density-v3") => 4,
            11..=18 => 3,
            19 => 6,
            20 => 7,
            24 if mask == "p1-regions-v9" => 9,
            25 if self
                .paint_mapping
                .as_ref()
                .is_some_and(|m| m.model == "skin-uv1-repair-v1")
                && mask == "p1-regions-v9" =>
            {
                9
            }
            26 => 9,
            _ => 8,
        };
        let name = if expected == 1 {
            "p0-polygons-v1".into()
        } else {
            format!("p1-regions-v{expected}")
        };
        require(
            mask == name
                && a.id == "mediapipe-canonical-468"
                && a.atlas_version == "1.0.0"
                && a.topology_version == "468-v1"
                && a.handedness == "subject"
                && a.width == 1024
                && a.height == 1024
                && (expected >= 2 || d.is_none()),
            "Atlas canonique incompatible",
        )?;
        Ok(expected)
    }
    fn validate(&self, v: usize) -> Result<(), String> {
        let mask = self.mask(v)?;
        require(self.checkpoints.is_empty(), "Checkpoint dans le journal")?;
        require(
            self.layers.len() <= if v < 15 { 32 } else { 64 }
                && self.strokes.len() <= 2000
                && self.strokes.iter().map(|s| s.samples.len()).sum::<usize>() <= 50_000,
            "Limite de rejeu dépassée",
        )?;
        let products: HashMap<_, _> = self.products.iter().map(|p| (p.id.as_str(), p)).collect();
        let layers: HashMap<_, _> = self.layers.iter().map(|l| (l.id.as_str(), l)).collect();
        let strokes: HashMap<_, _> = self
            .strokes
            .iter()
            .enumerate()
            .map(|(i, s)| (s.id.as_str(), i))
            .collect();
        require(
            products.len() == self.products.len()
                && layers.len() == self.layers.len()
                && strokes.len() == self.strokes.len(),
            "Identifiant dupliqué",
        )?;
        for p in &self.products {
            p.validate()?;
            require(
                v >= 25 || !p.attributes.contains_key("fx"),
                "Fini FX incompatible avec le format",
            )?;
            require(
                !(v >= 11 && mask < 4 && p.extended()),
                "Masque incompatible avec le produit",
            )?
        }
        if v >= 2 {
            let reserves = self.brush_reserves.as_ref().ok_or("Réserves absentes")?;
            require(
                reserves.len() == products.len()
                    && products.keys().all(|id| reserves.contains_key(*id)),
                "Réserves de pinceaux incompatibles",
            )?
        }
        let mut cells = 0;
        for l in &self.layers {
            let p = products
                .get(l.product_id.as_str())
                .ok_or("Produit de calque absent")?;
            let index = REGIONS
                .iter()
                .position(|name| *name == l.region)
                .ok_or("Région inconnue")?;
            require(
                p.allows(&l.region) && (mask > 1 || index < 4),
                "Région incompatible",
            )?;
            cells += region_cells(index, mask);
        }
        require(
            v < 15 || cells <= self.cell_limit(),
            "Capacité de cellules dépassée",
        )?;
        let mut prev = None;
        for event in self
            .simulation
            .as_ref()
            .and_then(|s| s.flow_events.as_deref())
            .unwrap_or_default()
        {
            let t = u64::from(event.tick);
            require(
                prev.is_none_or(|p| t > p) && t <= self.tick(),
                "Chronologie d’étalement invalide",
            )?;
            prev = Some(t)
        }
        let mut tick = 0;
        let mut material_started = false;
        let mut grooming = 0;
        for s in &self.strokes {
            let l = layers
                .get(s.layer_id.as_str())
                .ok_or("Calque de geste absent")?;
            let p = products[l.product_id.as_str()];
            let get = |k| field(&s.attributes, k);
            let material = !get("material").is_null();
            let pickup = !get("pickup").is_null();
            let transfer = !get("transfer").is_null();
            require(
                (0.002..=0.12).contains(&s.radius_uv)
                    && s.samples.windows(2).all(|a| a[0].t_ms <= a[1].t_ms),
                "Rayon ou temps de geste invalide",
            )?;
            require(
                (!transfer || s.mode == "deposit")
                    && (!pickup || (v >= 5 && s.mode == "smudge" && material && !transfer))
                    && (get("contact").is_null() || (material && (s.mode != "smudge" || pickup))),
                "Transfert ou contact incompatible",
            )?;
            let contact = get("contact");
            let on_skin = contact["model"] == "brush-contact-v4";
            require(
                !on_skin || (v >= 26 && !get("surface").is_null()),
                "Contact en millimètres incompatible avec le geste ou le format",
            )?;
            for [uu, uv, vv] in s.samples.iter().filter_map(|sample| sample.footprint) {
                let mean = (uu + vv) / 2.;
                let gap = ((uu - vv) / 2.).hypot(uv);
                require(
                    on_skin && mean - gap >= 0.2 - 1e-3 && mean + gap <= 1.8 + 1e-3,
                    "Ovale de peau hors limites ou sans contact en millimètres",
                )?;
            }
            if contact["model"] == "brush-contact-v3" {
                require(
                    v >= 25 && !contact["stencil"].is_null() && s.mode != "smudge",
                    "Pochoir graphique incompatible avec le format",
                )?;
            } else {
                require(
                    contact["stencil"].is_null() || (on_skin && s.mode != "smudge"),
                    "Pochoir graphique sans contact v3",
                )?;
            }
            if material {
                require(
                    v >= 3 && (s.mode != "deposit" || transfer),
                    "Matière sans réserve",
                )?;
                material_started = true;
                for sample in &s.samples {
                    let t = sample.simulation_tick.ok_or("Tick absent")?;
                    require(
                        t >= tick && u64::from(t) <= self.tick(),
                        "Chronologie matière invalide",
                    )?;
                    tick = t
                }
            } else {
                require(
                    !material_started && s.samples.iter().all(|s| s.simulation_tick.is_none()),
                    "Geste historique après matière",
                )?
            }
            if let Some(model) = get("grooming")["model"].as_str() {
                let level = match model {
                    "fiber-groom-v3" => 3,
                    "fiber-groom-v2" => 2,
                    _ => 1,
                };
                require(
                    level >= grooming
                        && v >= 11
                        && s.mode == "deposit"
                        && get("contact")["brush"] == "spoolie"
                        && (p.brow() == "gel" || p.surface() == "mascara"),
                    "Coiffage incompatible",
                )?;
                grooming = level
            }
            let surface = get("surface");
            require(
                get("pickup")["model"] != "brush-pickup-v2" || (v >= 17 && !surface.is_null()),
                "Prélèvement sans surface",
            )?;
            require(
                get("transfer")["profile"].is_null()
                    || (v >= 22
                        && s.mode == "deposit"
                        && surface.is_null()
                        && p.surface() == "mascara"),
                "Profil de mascara incompatible",
            )?;
            if !surface.is_null() {
                require(
                    material
                        && v >= 16
                        && get("grooming").is_null()
                        && (s.mode != "smudge" || pickup)
                        && p.brow().is_null()
                        && p.surface().is_null()
                        && (surface["boundary"].is_null() || v >= 17)
                        && (surface["response"].is_null() || v >= 18),
                    "Surface continue incompatible",
                )?;
                let ids = array(&surface["layerIds"]);
                require(
                    ids.iter().any(|id| id == &l.id),
                    "Calque principal absent de la surface",
                )?;
                let mut regions = HashSet::new();
                for id in ids {
                    let other = layers
                        .get(id.as_str().unwrap())
                        .ok_or("Calque de surface absent")?;
                    require(
                        other.product_id == p.id
                            && products::surface_group(&other.region)
                                == products::surface_group(&l.region)
                            && regions.insert(&other.region),
                        "Calques de surface incompatibles",
                    )?
                }
            }
        }
        self.history(v, &strokes, &products)
    }
    fn history(
        &self,
        v: usize,
        strokes: &HashMap<&str, usize>,
        products: &HashMap<&str, &Product>,
    ) -> Result<(), String> {
        // L'ancre nulle vaut zéro, les indices de gestes commencent ici à un.
        let anchor = |stroke: Option<&str>| match stroke {
            None => Ok(0),
            Some(s) => strokes
                .get(s)
                .map(|i| i + 1)
                .ok_or("Ancre d’historique absente"),
        };
        let mut ids: HashSet<&str> = strokes.keys().copied().collect();
        let mut anchors = vec![];
        let mut prev = (0, 0);
        for e in self.tool_clean_events.as_deref().unwrap_or_default() {
            let a = anchor(e.after_stroke_id.as_deref())?;
            let tick = u64::from(e.tick);
            let from = a
                .checked_sub(1)
                .and_then(|i| self.strokes[i].samples.last()?.simulation_tick)
                .unwrap_or(0);
            let next = self.strokes.get(a);
            let until = next
                .and_then(|s| s.samples.first()?.simulation_tick)
                .map(u64::from)
                .unwrap_or(self.tick());
            require(
                ids.insert(e.id.as_str())
                    && products.contains_key(e.product_id.as_str())
                    && a >= prev.0
                    && tick >= prev.1
                    && tick >= u64::from(from)
                    && tick <= until.min(self.tick())
                    && next.is_none_or(|s| s.attributes.contains_key("material")),
                "Nettoyage incompatible",
            )?;
            anchors.push(a);
            prev = (a, tick)
        }
        let swaps = self.shade_swaps.as_deref().unwrap_or_default();
        let mut swap_anchors = Vec::with_capacity(swaps.len());
        let mut previous = (0, 0);
        for e in swaps {
            let a = anchor(e.after_stroke_id.as_deref())?;
            let count = e.clean_count;
            require(
                ids.insert(e.id.as_str())
                    && (a, count) >= previous
                    && count >= anchors.partition_point(|i| *i < a)
                    && count <= anchors.partition_point(|i| *i <= a),
                "Chronologie du changement de teinte invalide",
            )?;
            swap_anchors.push((a, count));
            previous = (a, count)
        }
        if !swaps.is_empty() {
            products::validate_swaps(&self.products, swaps)?
        }
        if v >= 25 {
            let gems = self.face_gems.as_deref().ok_or("Strass absents")?;
            require(gems.len() <= 400, "Trop de strass dans cette étude")?;
            let mut prev_gem = (0usize, 0usize, 0usize);
            let mut prev_group: Option<u32> = None;
            for gem in gems {
                require(
                    ids.insert(gem.id.as_str()),
                    "Identifiants d’historique dupliqués",
                )?;
                let a = anchor(gem.after_stroke_id.as_deref())?;
                let before_cleans = anchors.iter().filter(|&&at| at < a).count();
                let up_to_cleans = anchors.iter().filter(|&&at| at <= a).count();
                let before_swaps = swap_anchors
                    .iter()
                    .filter(|&&(sa, sc)| sa < a || (sa == a && sc < gem.clean_count))
                    .count();
                let up_to_swaps = swap_anchors
                    .iter()
                    .filter(|&&(sa, sc)| sa < a || (sa == a && sc <= gem.clean_count))
                    .count();
                let same_group_mismatch = prev_group == Some(gem.group)
                    && (a != prev_gem.0
                        || gem.clean_count != prev_gem.1
                        || gem.swap_count != prev_gem.2);
                require(
                    gem.clean_count >= before_cleans
                        && gem.clean_count <= up_to_cleans
                        && gem.swap_count >= before_swaps
                        && gem.swap_count <= up_to_swaps
                        && a >= prev_gem.0
                        && (a > prev_gem.0 || gem.clean_count >= prev_gem.1)
                        && gem.swap_count >= prev_gem.2
                        && prev_group.is_none_or(|pg| gem.group >= pg)
                        && !same_group_mismatch,
                    "Chronologie des strass invalide",
                )?;
                prev_gem = (a, gem.clean_count, gem.swap_count);
                prev_group = Some(gem.group);
            }
        }
        Ok(())
    }
}

fn region_cells(i: usize, mask: usize) -> usize {
    const BASE: [usize; 13] = [
        22200, 22200, 44044, 42416, 83808, 83808, 218736, 53640, 53640, 70602, 38007, 37638, 65536,
    ];
    match i {
        0 if mask >= 5 => 75744,
        1 if mask >= 5 => 75481,
        6 if mask >= 5 => 213528,
        12 if mask >= 7 => 46592,
        7 | 8 if mask >= 8 => 68251,
        2 if mask >= 9 => 44528,
        _ => BASE[i],
    }
}
