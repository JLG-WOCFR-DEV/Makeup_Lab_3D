use super::{Product, ShadeSwap, field, require};
use serde_json::Value;
use std::collections::BTreeMap;

const SKIN: [&str; 8] = [
    "rightCheek",
    "leftCheek",
    "rightEyelid",
    "leftEyelid",
    "faceSkin",
    "rightEyebrow",
    "leftEyebrow",
    "neck",
];
const LIPS: [&str; 2] = ["upperLip", "lowerLip"];
const LASHES: [&str; 2] = ["rightEyelashes", "leftEyelashes"];
pub(super) fn surface_group(name: &str) -> &str {
    if SKIN.contains(&name) {
        "skin"
    } else if LIPS.contains(&name) {
        "lips"
    } else {
        name
    }
}
impl Product {
    pub(crate) fn surface(&self) -> &Value {
        &field(&self.attributes, "surfaceCosmetic")["kind"]
    }
    pub(crate) fn brow(&self) -> &Value {
        &field(&self.attributes, "browCosmetic")["kind"]
    }
    pub(crate) fn brow_model(&self) -> &Value {
        &field(&self.attributes, "browCosmetic")["model"]
    }
    pub(crate) fn application(&self) -> &Value {
        field(&self.attributes, "application")
    }
    pub(crate) fn source_product_id(&self) -> &str {
        self.application()["sourceProductId"]
            .as_str()
            .unwrap_or(self.id.as_str())
    }
    pub(super) fn extended(&self) -> bool {
        !self.surface().is_null()
            || self
                .allowed_regions
                .iter()
                .any(|r| r == "neck" || LASHES.contains(&r.as_str()))
    }
    pub(crate) fn allows(&self, region: &str) -> bool {
        if region == "outerSkin" {
            return self.application()["zone"] == "skin"
                && self.surface().is_null()
                && self.brow().is_null()
                && self.allowed_regions.iter().any(|r| r == "neck");
        }
        self.allowed_regions.iter().any(|r| r == region)
    }
    pub(super) fn validate(&self) -> Result<(), String> {
        let app = self.application();
        let brow = self.brow();
        let surface = self.surface();
        let mascara = surface == "mascara";
        let regions: Vec<_> = self.allowed_regions.iter().map(String::as_str).collect();
        if !app.is_null() {
            let zone = &app["zone"];
            require(
                self.id == format!("{}-free", app["sourceProductId"].as_str().unwrap())
                    && (zone == "mascara") == mascara
                    && (zone != "lips" || (brow.is_null() && surface.is_null()))
                    && (self.family != "gloss" || !brow.is_null() || zone == "lips"),
                "Application incompatible",
            )?;
            let mut expected = if zone == "lips" {
                LIPS.to_vec()
            } else {
                SKIN.to_vec()
            };
            if mascara {
                expected.extend(LASHES)
            }
            require(
                expected.len() == regions.len() && expected.iter().all(|r| regions.contains(r)),
                "Zones d’application incompatibles",
            )?;
        }
        let has_brows = regions.iter().any(|r| r.ends_with("Eyebrow"));
        if !brow.is_null() || (has_brows && app.is_null()) {
            require(
                !brow.is_null()
                    && (!app.is_null() || regions.iter().all(|r| r.ends_with("Eyebrow")))
                    && self.family == if brow == "pencil" { "cream" } else { "gloss" },
                "Cosmétique sourcils incompatible",
            )?;
            if brow == "gel" {
                require(
                    self.parameters.pigment_strength == 0.
                        && self.parameters.optical_tint_linear == [1.; 3],
                    "Gel sourcils opaque",
                )?
            }
        }
        require(
            mascara == regions.iter().any(|r| LASHES.contains(r))
                && (!mascara
                    || (self.family == "cream"
                        && (!app.is_null() || regions.iter().all(|r| LASHES.contains(r))))),
            "Surface du mascara invalide",
        )?;
        require(
            surface != "fuzz"
                || (self.family == "powder"
                    && (!app.is_null()
                        || regions
                            .iter()
                            .all(|r| matches!(*r, "faceSkin" | "rightCheek" | "leftCheek")))),
            "Voile de duvet invalide",
        )
    }
}
pub(super) fn validate_swaps<'a>(
    products: &'a [Product],
    swaps: &'a [ShadeSwap],
) -> Result<(), String> {
    let mut kit: BTreeMap<_, _> = products.iter().map(|p| (p.id.as_str(), p)).collect();
    for event in swaps.iter().rev() {
        let to = &event.to;
        let from = &event.from;
        require(
            kit.remove(to.id.as_str()) == Some(to)
                && from.id != to.id
                && !kit.contains_key(from.id.as_str()),
            "Changement de teinte incohérent avec la trousse",
        )?;
        fn regions(p: &Product) -> Vec<&str> {
            let mut r: Vec<_> = p.allowed_regions.iter().map(String::as_str).collect();
            r.sort_unstable();
            r
        }
        require(
            from.family == to.family
                && ["surfaceCosmetic", "browCosmetic"]
                    .iter()
                    .all(|k| field(&from.attributes, k) == field(&to.attributes, k))
                && from.application()["zone"] == to.application()["zone"]
                && regions(from) == regions(to),
            "Famille ou zones de teinte incompatibles",
        )?;
        from.validate()?;
        kit.insert(&from.id, from);
    }
    Ok(())
}
