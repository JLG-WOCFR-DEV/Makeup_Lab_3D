//! Modèle de film de surface `surface-film-v1` : fractions P/B/V/W, séchage et chronologie de rejeu.
use crate::domain::{FlowEvent, MakeupLook, Product};

pub const FILM_HZ: f64 = 30.0;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MaterialTotals {
    pub pigment: f64,
    pub binder: f64,
    pub vehicle: f64,
    pub released: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FilmProfile {
    pub pigment: f64,
    pub binder: f64,
    pub vehicle: f64,
    pub drying_rate: f64,
    pub absorption: f64,
    pub dry_roughness: f64,
    pub smudge_mobility: f64,
}

/// Fractions et constantes gelées de `surface-film-v1`.
#[inline]
pub fn film_profile(product: &Product) -> FilmProfile {
    let powder = product.family == "powder";
    let gloss = product.family == "gloss";
    let p = &product.parameters;
    let pigment = if gloss {
        0.0
    } else {
        p.pigment_strength * if powder { 1.0 } else { 0.45 }
    };
    let vehicle = if powder {
        0.0
    } else {
        (1.0 - pigment).min(p.wetness * 0.65)
    };
    FilmProfile {
        pigment,
        binder: 1.0 - pigment - vehicle,
        vehicle,
        drying_rate: if powder {
            0.0
        } else if gloss {
            0.012
        } else {
            0.035
        },
        absorption: if powder { 2.875 } else { 5.4 },
        dry_roughness: if powder {
            0.0
        } else if gloss {
            0.24
        } else {
            0.18
        },
        smudge_mobility: (if powder { 1.0 } else { 1.0 - 0.8 * p.viscosity })
            * (0.5 + 0.5 * p.spread),
    }
}

#[inline]
pub fn wet_fraction(vehicle: f64, total: f64, initial_fraction: f64) -> f64 {
    if initial_fraction > 0.0 && total > 0.0 {
        (vehicle / (total * initial_fraction)).clamp(0.0, 1.0)
    } else {
        0.0
    }
}

pub fn flow_events(look: &MakeupLook) -> Vec<FlowEvent> {
    if look.minor() >= 4 {
        look.simulation
            .as_ref()
            .and_then(|s| s.flow_events.clone())
            .unwrap_or_default()
    } else {
        Vec::new()
    }
}

pub fn flow_enabled(events: &[FlowEvent], tick: u32) -> bool {
    events
        .iter()
        .rev()
        .find(|e| e.tick <= tick)
        .is_some_and(|e| e.enabled)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FlowSpan {
    pub tick: u32,
    pub flow: bool,
}

/// Intervalles contigus de même réglage d'étalement, bornés par les événements enregistrés.
pub fn flow_spans(from: u32, target: u32, events: &[FlowEvent]) -> Vec<FlowSpan> {
    let mut spans = Vec::new();
    let mut cursor = from;
    while cursor < target {
        let next_event = events
            .iter()
            .find(|e| e.tick > cursor)
            .map_or(target, |e| e.tick);
        let end = target.min(next_event);
        spans.push(FlowSpan {
            tick: end,
            flow: flow_enabled(events, cursor),
        });
        cursor = end;
    }
    spans
}

pub fn boundary_clean_count(look: &MakeupLook, boundary: usize) -> usize {
    if look.minor() < 5 {
        return 0;
    }
    let cleans = look.tool_clean_events.as_deref().unwrap_or_default();
    let mut count = 0usize;
    while cleans
        .get(count)
        .is_some_and(|c| c.after_stroke_id.is_none())
    {
        count += 1;
    }
    for stroke in look.strokes.iter().take(boundary) {
        while cleans
            .get(count)
            .is_some_and(|c| c.after_stroke_id.as_deref() == Some(stroke.id.as_str()))
        {
            count += 1;
        }
    }
    count
}
