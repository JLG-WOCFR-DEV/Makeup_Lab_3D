//! Archives .makeup. Le masque canonique de l’appelant est vérifié avant de rendre le projet.
use crate::domain::{MakeupLook, REGIONS, require};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    io::{Cursor, Read, Write},
};
use zip::{CompressionMethod, ZipArchive, ZipWriter, write::FileOptions};
pub const MAX_BYTES: usize = 96 * 1024 * 1024;
const FILES: [&str; 3] = ["look.json", "paint.json", "paint.bin"];
const CHANNELS: [&str; 5] = ["legacy", "pigment", "binder", "vehicle", "vehicle+released"];
const TOOL: [&str; 8] = [
    "legacy",
    "pigment",
    "binder",
    "vehicle",
    "removedLegacy",
    "removedPigment",
    "removedBinder",
    "removedVehicle",
];
const CONTROLS: [&str; 26] = [
    "faceWidth",
    "faceLength",
    "jawWidth",
    "cheekVolume",
    "eyeSize",
    "eyeSpacing",
    "eyeTilt",
    "noseWidth",
    "noseLength",
    "mouthWidth",
    "lipVolume",
    "eyeRoundness",
    "upperLidDrop",
    "lidHood",
    "eyeProjection",
    "lipFullness",
    "headWidth",
    "headHeight",
    "headDepth",
    "templeWidth",
    "cheekboneHeight",
    "chinWidth",
    "chinLength",
    "chinProjection",
    "noseProjection",
    "noseTip",
];

pub fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn keys(v: &Value, names: &[&str]) -> Result<(), String> {
    require(
        v.as_object()
            .is_some_and(|o| o.len() == names.len() && names.iter().all(|k| o.contains_key(*k))),
        "Structure du projet inconnue",
    )
}
fn number(v: &Value) -> Result<usize, String> {
    v.as_f64()
        .filter(|x| *x >= 0. && x.fract() == 0. && *x <= u32::MAX as f64)
        .map(|x| x as usize)
        .ok_or("Entier de projet invalide".into())
}
fn face(v: &Value) -> Result<(), String> {
    keys(v, &["model", "parameters"])?;
    let count = match v["model"].as_str() {
        Some("local-face-shape-v1") => 11,
        Some("local-face-shape-v2") => 16,
        Some("local-face-shape-v3") => 26,
        _ => return Err("Modèle de visage inconnu".into()),
    };
    keys(&v["parameters"], &CONTROLS[..count])?;
    require(
        CONTROLS[..count]
            .iter()
            .all(|k| v["parameters"][k].as_f64().is_some_and(|x| x.abs() <= 1.)),
        "Réglage du visage hors limites",
    )
}
fn limit(look: &MakeupLook) -> usize {
    if look.minor() >= 15 {
        MAX_BYTES
    } else {
        MAX_BYTES / 2
    }
}

pub struct Project {
    pub look: MakeupLook,
    pub descriptor: Value,
    pub face_profile: Option<Value>,
    pub scalar: Vec<f32>,
    pub material: Vec<f32>,
    pub tools: Vec<f32>,
}
impl Project {
    pub fn summary(&self) -> Value {
        let format = if self.face_profile.is_some() {
            "makeup-project-v2"
        } else {
            "makeup-project-v1"
        };
        json!({
            "format": format,
            "schemaVersion": self.look.schema_version,
            "paintFormat": self.descriptor["format"],
            "cells": self.scalar.len(),
            "strokes": self.look.strokes.len(),
            "maskSha256": self.descriptor["maskSha256"]
        })
    }
    fn validate_fields(&self, count: usize) -> Result<(), String> {
        require(
            self.scalar.len() == count
                && self.material.len() == 4 * count
                && self.tools.len()
                    == if self.look.minor() >= 5 {
                        self.look.products.len() * 8
                    } else {
                        0
                    },
            "Taille du checkpoint incohérente",
        )?;
        require(
            self.scalar
                .iter()
                .chain(&self.material)
                .chain(&self.tools)
                .all(|v| (0.0..=1_000_000.).contains(v)),
            "Champ Float32 invalide",
        )?;
        require(
            self.material
                .chunks_exact(4)
                .all(|m| f64::from(m[3]) + 1e-7 >= f64::from(m[2])),
            "Bilan de matière invalide",
        )?;
        for (p, tool) in self.look.products.iter().zip(self.tools.chunks_exact(8)) {
            let capacity = match p.family.as_str() {
                "powder" => 0.004,
                "cream" => 0.0025,
                _ => 0.003,
            };
            require(
                tool[..4].iter().map(|x| f64::from(*x)).sum::<f64>() <= capacity + 1e-8,
                "Capacité de l’estompeur dépassée",
            )?;
        }
        Ok(())
    }
}
fn descriptor(d: &Value, look: &MakeupLook, mask: &[u8]) -> Result<usize, String> {
    let brush = look.minor() >= 5;
    let mut names = vec![
        "format",
        "layout",
        "tick",
        "strokeCount",
        "maskSha256",
        "channels",
        "encoding",
    ];
    if brush {
        names.push("brush")
    }
    keys(d, &names)?;
    require(
        d["encoding"] == "float32-le"
            && d["format"]
                == if brush {
                    "paint-f32-v2"
                } else {
                    "paint-f32-v1"
                }
            && number(&d["tick"])? as u64 == look.tick()
            && number(&d["strokeCount"])? == look.strokes.len()
            && d["channels"] == json!(CHANNELS),
        "Format ou chronologie du checkpoint incompatible",
    )?;
    require(
        mask.len() == 1024 * 1024 && d["maskSha256"] == sha256(mask),
        "Empreinte du masque canonique incorrecte",
    )?;
    if brush {
        let b = &d["brush"];
        keys(b, &["model", "channels", "productIds", "cleanCount"])?;
        require(
            b["model"] == "brush-pickup-v1"
                && b["channels"] == json!(TOOL)
                && b["productIds"]
                    == json!(look.products.iter().map(|p| &p.id).collect::<Vec<_>>())
                && number(&b["cleanCount"])?
                    == look.tool_clean_events.as_deref().unwrap_or_default().len(),
            "Réserve du checkpoint incompatible",
        )?;
    }
    let layout = &d["layout"];
    keys(layout, &["size", "count", "tiles"])?;
    let count = number(&layout["count"])?;
    let tiles = layout["tiles"]
        .as_array()
        .ok_or("Liste de tuiles absente")?;
    require(
        number(&layout["size"])? == 1024
            && (1..=look.cell_limit()).contains(&count)
            && tiles.len() == look.layers.len(),
        "Disposition incompatible",
    )?;
    let density = look.density_model();
    let max_code = match look.atlas.region_mask_version.as_str() {
        "p0-polygons-v1" => 4,
        "p1-regions-v2" => 7,
        "p1-regions-v3" => 9,
        "p1-regions-v4" | "p1-regions-v5" => 12,
        _ => 13,
    };
    let mut offset = 0;
    for (tile, layer) in tiles.iter().zip(&look.layers) {
        let code = REGIONS
            .iter()
            .position(|name| *name == layer.region)
            .unwrap()
            + 1;
        let res = match (density, code) {
            (None, _) => 1024,
            (Some("atlas-density-v4"), 1 | 2) => 768,
            (_, 1 | 2) => 1024,
            (_, 7) => 512,
            _ => 2048,
        };
        let mut names = vec!["id", "regionCode", "x", "y", "width", "height", "offset"];
        if res != 1024 {
            names.push("resolution");
            require(
                number(&tile["resolution"])? == res,
                "Résolution de tuile incompatible",
            )?
        }
        keys(tile, &names)?;
        let w = number(&tile["width"])?;
        let h = number(&tile["height"])?;
        require(
            tile["id"] == layer.id
                && number(&tile["offset"])? == offset
                && number(&tile["regionCode"])? == code
                && code <= max_code
                && (1..=res).contains(&w)
                && (1..=res).contains(&h)
                && number(&tile["x"])? <= res - w
                && number(&tile["y"])? <= res - h,
            "Tuile de checkpoint invalide",
        )?;
        offset += w * h;
    }
    require(count == offset.max(1), "Nombre de cellules incohérent")?;
    Ok(count)
}

// Le contrat possède quatre fichiers et tient dans ZIP32. Vérifier le nombre
// d'entrées avant que le lecteur ZIP ne réserve son répertoire central.
fn check_directory(bytes: &[u8]) -> Result<(), String> {
    let start = bytes.len().saturating_sub(22 + u16::MAX as usize);
    let at = (start..=bytes.len() - 22)
        .rev()
        .find(|&at| bytes[at..].starts_with(b"PK\x05\x06"))
        .ok_or("Fin du répertoire ZIP absente")?;
    let end = &bytes[at..];
    let word = |offset| u16::from_le_bytes([end[offset], end[offset + 1]]);
    require(
        word(4) == 0
            && word(6) == 0
            && word(8) == 4
            && word(10) == 4
            && usize::from(word(20)) == end.len() - 22
            && !(at >= 20 && bytes[at - 20..].starts_with(b"PK\x06\x07")),
        "Répertoire ZIP incompatible",
    )
}

pub fn decode(bytes: &[u8], mask: &[u8]) -> Result<Project, String> {
    require(
        (22..=MAX_BYTES).contains(&bytes.len()),
        "Taille ZIP invalide",
    )?;
    check_directory(bytes)?;
    let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(err)?;
    require(zip.len() == 4, "Quatre entrées ZIP attendues")?;
    let mut files = BTreeMap::new();
    let mut expanded = 0;
    for i in 0..4 {
        let f = zip.by_index(i).map_err(err)?;
        let name = f.name().to_owned();
        let size = usize::try_from(f.size()).map_err(err)?;
        let max = match name.as_str() {
            "manifest.json" | "paint.json" => 65536,
            "look.json" => 20_000_000,
            "paint.bin" => MAX_BYTES,
            _ => return Err("Entrée ZIP inconnue".into()),
        };
        require(
            !files.contains_key(&name)
                && size <= max
                && size <= MAX_BYTES - expanded
                && matches!(
                    f.compression(),
                    CompressionMethod::Stored | CompressionMethod::Deflated
                ),
            "Entrée ZIP dupliquée ou hors budget",
        )?;
        let mut data = Vec::with_capacity(size);
        f.take(size as u64 + 1)
            .read_to_end(&mut data)
            .map_err(err)?;
        require(data.len() == size, "Taille décompressée incorrecte")?;
        files.insert(name, data);
        expanded += size;
    }
    let manifest: Value = serde_json::from_slice(&files["manifest.json"]).map_err(err)?;
    let profile = match manifest["format"].as_str() {
        Some("makeup-project-v1") => {
            keys(&manifest, &["format", "files"])?;
            None
        }
        Some("makeup-project-v2") => {
            keys(&manifest, &["format", "files", "faceProfile"])?;
            face(&manifest["faceProfile"])?;
            Some(manifest["faceProfile"].clone())
        }
        _ => return Err("Version d’archive inconnue".into()),
    };
    keys(&manifest["files"], &FILES)?;
    for name in FILES {
        let reference = &manifest["files"][name];
        keys(reference, &["bytes", "sha256"])?;
        require(
            number(&reference["bytes"])? == files[name].len()
                && reference["sha256"] == sha256(&files[name]),
            &format!("Intégrité de {name} incorrecte"),
        )?
    }
    let look = MakeupLook::parse(std::str::from_utf8(&files["look.json"]).map_err(err)?)?;
    require(
        expanded.max(bytes.len()) <= limit(&look),
        "Projet hors budget de version",
    )?;
    let d: Value = serde_json::from_slice(&files["paint.json"]).map_err(err)?;
    let count = descriptor(&d, &look, mask)?;
    let bin = &files["paint.bin"];
    let tools = if look.minor() >= 5 {
        look.products.len() * 8
    } else {
        0
    };
    require(
        bin.len() == count * 20 + tools * 4,
        "Taille des champs incorrecte",
    )?;
    let floats = |bytes: &[u8]| {
        bytes
            .chunks_exact(4)
            .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
            .collect()
    };
    let project = Project {
        look,
        descriptor: d,
        face_profile: profile,
        scalar: floats(&bin[..count * 4]),
        material: floats(&bin[count * 4..count * 20]),
        tools: floats(&bin[count * 20..]),
    };
    project.validate_fields(count)?;
    Ok(project)
}
pub fn encode(project: &Project, mask: &[u8]) -> Result<Vec<u8>, String> {
    let look = &project.look;
    let count = descriptor(&project.descriptor, look, mask)?;
    project.validate_fields(count)?;
    let mut bin = Vec::with_capacity(count * 20 + project.tools.len() * 4);
    for f in project
        .scalar
        .iter()
        .chain(&project.material)
        .chain(&project.tools)
    {
        bin.extend(f.to_le_bytes())
    }
    let look_bytes = serde_json::to_vec(look).map_err(err)?;
    require(
        std::str::from_utf8(&look_bytes)
            .map_err(err)?
            .encode_utf16()
            .count()
            <= 5_000_000,
        "Journal réencodé hors budget",
    )?;
    let data = [
        look_bytes,
        serde_json::to_vec(&project.descriptor).map_err(err)?,
        bin,
    ];
    require(data[1].len() <= 65536, "Descripteur hors budget")?;
    let mut manifest = json!({"format":"makeup-project-v1","files":{}});
    if let Some(profile) = &project.face_profile {
        face(profile)?;
        manifest["format"] = "makeup-project-v2".into();
        manifest["faceProfile"] = profile.clone()
    }
    for (name, file) in FILES.iter().zip(&data) {
        manifest["files"][name] = json!({"bytes":file.len(),"sha256":sha256(file)})
    }
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let options = FileOptions::default().compression_method(CompressionMethod::Stored);
    zip.start_file("manifest.json", options).map_err(err)?;
    zip.write_all(&serde_json::to_vec(&manifest).map_err(err)?)
        .map_err(err)?;
    for (name, file) in FILES.iter().zip(data) {
        zip.start_file(*name, options).map_err(err)?;
        zip.write_all(&file).map_err(err)?
    }
    let bytes = zip.finish().map_err(err)?.into_inner();
    require(bytes.len() <= limit(look), "Archive hors budget")?;
    Ok(bytes)
}
