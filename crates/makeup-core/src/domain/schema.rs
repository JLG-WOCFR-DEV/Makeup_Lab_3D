//! Contraintes structurelles extraites des schémas du dépôt par build.rs.
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
    sync::LazyLock,
};

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
struct Rule {
    #[serde(rename = "$ref")]
    reference: Option<usize>,
    #[serde(rename = "type")]
    kind: Option<String>,
    #[serde(rename = "const")]
    constant: Option<Value>,
    #[serde(rename = "enum")]
    choices: Vec<Value>,
    minimum: Option<f64>,
    maximum: Option<f64>,
    exclusive_minimum: Option<f64>,
    min_length: usize,
    max_length: Option<usize>,
    pattern: Option<String>,
    format: Option<String>,
    min_items: usize,
    max_items: Option<usize>,
    unique_items: bool,
    items: Option<Child>,
    prefix_items: Vec<usize>,
    required: Vec<String>,
    properties: BTreeMap<String, usize>,
    additional_properties: Option<Child>,
    max_properties: Option<usize>,
    property_names: Option<usize>,
    any_of: Vec<usize>,
    not: Option<usize>,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum Child {
    Rule(usize),
    Allow(bool),
}
static CONTRACTS: LazyLock<(Vec<usize>, Vec<Rule>)> = LazyLock::new(|| {
    serde_json::from_str(include_str!(concat!(env!("OUT_DIR"), "/schemas.json"))).unwrap()
});

pub(super) fn validate(v: &Value, version: usize) -> Result<(), String> {
    visit(v, CONTRACTS.0[version - 1])
        .map_err(|at| format!("Schéma 0.{version}.0 invalide au chemin {at}"))
}
fn child(v: &Value, rule: Option<&Child>) -> Result<(), String> {
    match rule {
        Some(Child::Rule(i)) => visit(v, *i),
        Some(Child::Allow(false)) => Err(String::new()),
        _ => Ok(()),
    }
}
pub(crate) fn hash(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn id(s: &str) -> bool {
    !s.is_empty()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

// Préfixe YYYY-MM-DDT, heures locales, UTC et décalages de Date.parse.
fn date(s: &str) -> bool {
    if !s.is_ascii() {
        return false;
    }
    let Some((date, time)) = s.split_once('T') else {
        return false;
    };
    fn digits(s: &str, n: usize) -> Option<u32> {
        (s.len() == n && s.bytes().all(|b| b.is_ascii_digit()))
            .then(|| s.parse().ok())
            .flatten()
    }
    let parts: Vec<_> = date.split('-').collect();
    if parts.len() != 3
        || digits(parts[0], 4).is_none()
        || !matches!(digits(parts[1], 2), Some(1..=12))
        || !matches!(digits(parts[2], 2), Some(1..=31))
    {
        return false;
    }
    let mut t = time.strip_suffix(['Z', 'z']).unwrap_or(time);
    if let Some(pos) = t.find(['+', '-']) {
        if t != time {
            return false;
        }
        let z = &t[pos + 1..];
        let (h, m) = match z.len() {
            4 => z.split_at(2),
            5 if z.as_bytes()[2] == b':' => (&z[..2], &z[3..]),
            _ => return false,
        };
        if !matches!(digits(h, 2), Some(0..=23)) || !matches!(digits(m, 2), Some(0..=59)) {
            return false;
        }
        t = &t[..pos];
    }
    let fields: Vec<_> = t.split(':').collect();
    if !(2..=3).contains(&fields.len()) {
        return false;
    }
    let Some(h @ 0..=24) = digits(fields[0], 2) else {
        return false;
    };
    let Some(m @ 0..=59) = digits(fields[1], 2) else {
        return false;
    };
    let seconds = fields.get(2).copied().unwrap_or("00");
    let (sec, frac) = seconds
        .split_once('.')
        .map_or((seconds, None), |(a, b)| (a, Some(b)));
    matches!(digits(sec, 2), Some(0..=59))
        && frac.is_none_or(|f| !f.is_empty() && f.bytes().all(|b| b.is_ascii_digit()))
        && (h != 24 || (m == 0 && sec == "00" && frac.is_none_or(|f| f.bytes().all(|b| b == b'0'))))
}
fn visit(v: &Value, index: usize) -> Result<(), String> {
    let r = &CONTRACTS.1[index];
    if let Some(target) = r.reference {
        visit(v, target)?
    }
    let valid = match r.kind.as_deref() {
        None => true,
        Some("object") => v.is_object(),
        Some("array") => v.is_array(),
        Some("string") => v.is_string(),
        Some("integer") => v.as_f64().is_some_and(|x| x.fract() == 0.),
        Some("number") => v.is_number(),
        Some("null") => v.is_null(),
        Some("boolean") => v.is_boolean(),
        _ => false,
    };
    if !valid
        || r.constant.as_ref().is_some_and(|c| c != v)
        || (!r.choices.is_empty() && !r.choices.contains(v))
        || (!r.any_of.is_empty() && !r.any_of.iter().any(|i| visit(v, *i).is_ok()))
        || r.not.is_some_and(|i| visit(v, i).is_ok())
    {
        return Err(String::new());
    }
    if let Some(n) = v.as_f64()
        && (r.minimum.is_some_and(|b| n < b)
            || r.maximum.is_some_and(|b| n > b)
            || r.exclusive_minimum.is_some_and(|b| n <= b))
    {
        return Err(String::new());
    }
    if let Some(s) = v.as_str() {
        let n = s.chars().count();
        let pattern = match r.pattern.as_deref() {
            None => true,
            Some("id") => id(s) && n <= 80,
            Some("sha") => hash(s),
            Some("path") => s
                .strip_prefix("atlas/")
                .and_then(|s| s.strip_suffix(".bin"))
                .is_some_and(id),
            _ => false,
        };
        if n < r.min_length
            || r.max_length.is_some_and(|b| n > b)
            || !pattern
            || (r.format.is_some() && !date(s))
        {
            return Err(String::new());
        }
    }
    if let Some(a) = v.as_array() {
        if a.len() < r.min_items || r.max_items.is_some_and(|b| a.len() > b) {
            return Err(String::new());
        }
        let mut seen = HashSet::new();
        for (i, item) in a.iter().enumerate() {
            if r.unique_items && !seen.insert(item.to_string()) {
                return Err(format!("[{i}]"));
            }
            let result = if let Some(rule) = r.prefix_items.get(i) {
                visit(item, *rule)
            } else {
                child(item, r.items.as_ref())
            };
            result.map_err(|p| format!("[{i}]{p}"))?;
        }
    }
    if let Some(obj) = v.as_object() {
        if r.max_properties.is_some_and(|b| obj.len() > b) {
            return Err(String::new());
        }
        for k in &r.required {
            if !obj.contains_key(k) {
                return Err(format!(".{k}"));
            }
        }
        for (k, item) in obj {
            if let Some(rule) = r.property_names {
                visit(&Value::String(k.clone()), rule)?
            }
            let result = if let Some(rule) = r.properties.get(k) {
                visit(item, *rule)
            } else {
                child(item, r.additional_properties.as_ref())
            };
            result.map_err(|p| format!(".{k}{p}"))?;
        }
    }
    Ok(())
}
