#[cfg(not(target_arch = "wasm32"))]
fn main() -> Result<(), String> {
    let start = std::time::Instant::now();
    let frame = pollster::block_on(makeup_rust_spike::draw(wgpu::Instance::default(), None))?;
    println!(
        "pixels={} premiere_image_ms={:.3}",
        frame.covered,
        start.elapsed().as_secs_f64() * 1000.
    );
    #[cfg(feature = "ui")]
    makeup_rust_spike::ui::open(frame, std::env::args().any(|arg| arg == "--window"));
    Ok(())
}

#[cfg(target_arch = "wasm32")]
fn main() {}
