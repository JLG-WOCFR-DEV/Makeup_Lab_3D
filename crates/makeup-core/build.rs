//! Compile les 26 schémas du dépôt en un graphe acyclique commun et embarque face-subzones-v1.
//! Tout mot-clé nouveau doit recevoir une implémentation explicite.
#![forbid(unsafe_code)]
use serde_json::{Value, json};
use std::{collections::BTreeMap, env, fmt::Write as _, fs, path::Path};

#[derive(Default)]
struct Compiler {
    nodes: Vec<Value>,
    indices: BTreeMap<String, usize>,
}
impl Compiler {
    fn intern(&mut self, schema: &Value, defs: &Value) -> Value {
        if let Some(reference) = schema["$ref"].as_str() {
            let name = reference.strip_prefix("#/$defs/").unwrap();
            if schema
                .as_object()
                .unwrap()
                .keys()
                .all(|k| matches!(k.as_str(), "$ref" | "description" | "title"))
            {
                return self.intern(defs.get(name).unwrap(), defs);
            }
        }
        let mut rule = json!({});
        for (key, value) in schema.as_object().unwrap() {
            rule[key] = match key.as_str() {
                "$defs" | "$id" | "$schema" | "description" | "title" => continue,
                "$ref" => self.intern(
                    &defs[value.as_str().unwrap().strip_prefix("#/$defs/").unwrap()],
                    defs,
                ),
                "properties" => Value::Object(
                    value
                        .as_object()
                        .unwrap()
                        .iter()
                        .map(|(k, v)| (k.clone(), self.intern(v, defs)))
                        .collect(),
                ),
                "items" | "additionalProperties" if value.is_boolean() => value.clone(),
                "items" | "additionalProperties" | "propertyNames" | "not" => {
                    self.intern(value, defs)
                }
                "prefixItems" | "anyOf" => Value::Array(
                    value
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|v| self.intern(v, defs))
                        .collect(),
                ),
                "pattern" => json!(match value.as_str().unwrap() {
                    "^[A-Za-z0-9._-]{1,80}$" => "id",
                    "^[a-f0-9]{64}$" => "sha",
                    "^atlas/[A-Za-z0-9._-]+\\.bin$" => "path",
                    p => panic!("Motif inconnu {p}"),
                }),
                "type" | "format" | "minimum" | "maximum" | "exclusiveMinimum" | "minItems"
                | "maxItems" | "uniqueItems" | "maxProperties" | "required" | "const" | "enum"
                | "minLength" | "maxLength" => value.clone(),
                _ => panic!("Mot-clé inconnu {key}"),
            };
        }
        let index = *self.indices.entry(rule.to_string()).or_insert_with(|| {
            self.nodes.push(rule);
            self.nodes.len() - 1
        });
        json!(index)
    }
}
fn emit_subzones(out_dir: &Path) {
    let path = "../../packages/domain/catalog/face-subzones.v1.json";
    println!("cargo:rerun-if-changed={path}");
    let zones: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    let mut code = String::from("pub(crate) const FACE_SUBZONES: &[(&str, &[[f64; 2]])] = &[\n");
    for zone in zones.as_array().unwrap() {
        let id = zone["id"].as_str().unwrap();
        let _ = write!(code, "    ({id:?}, &[");
        for pt in zone["polygon"].as_array().unwrap() {
            let u = pt[0].as_f64().unwrap();
            let v = pt[1].as_f64().unwrap();
            let _ = write!(code, "[{u:?}, {v:?}], ");
        }
        code.push_str("]),\n");
    }
    code.push_str("];\n");
    fs::write(out_dir.join("subzones.rs"), code).unwrap();
}
fn main() {
    let mut compiler = Compiler::default();
    let mut roots = vec![];
    for minor in 1..=26 {
        let path = if minor == 1 {
            "../../02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json".into()
        } else {
            format!("../../packages/domain/schemas/makeup-look.v0.{minor}.schema.json")
        };
        println!("cargo:rerun-if-changed={path}");
        let schema: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
        roots.push(compiler.intern(&schema, &schema["$defs"]));
    }
    let out_dir = Path::new(&env::var("OUT_DIR").unwrap()).to_owned();
    fs::write(
        out_dir.join("schemas.json"),
        json!([roots, compiler.nodes]).to_string(),
    )
    .unwrap();
    emit_subzones(&out_dir);
}
