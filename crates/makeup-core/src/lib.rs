#![forbid(unsafe_code)]
pub mod domain;
pub mod flow;
pub mod geometry;
pub mod paint_engine;
pub mod project_io;
pub mod scoring;
#[cfg(all(target_arch = "wasm32", feature = "wasm"))]
mod wasm;
