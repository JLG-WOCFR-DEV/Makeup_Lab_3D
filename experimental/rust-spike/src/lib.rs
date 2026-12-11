use wgpu::*;

#[cfg(feature = "ui")]
pub mod ui;

pub const SIDE: u32 = 256;
const FORMAT: TextureFormat = TextureFormat::Rgba8Unorm;

pub struct Frame {
    pub rgba: Vec<u8>,
    pub covered: usize,
}

pub async fn draw(instance: Instance, surface: Option<Surface<'_>>) -> Result<Frame, String> {
    let adapter = instance
        .request_adapter(&RequestAdapterOptions {
            compatible_surface: surface.as_ref(),
            ..Default::default()
        })
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_arch = "wasm32"))]
    println!(
        "adaptateur={:?} cache_wgpu={}",
        adapter.get_info().name,
        adapter.features().contains(Features::PIPELINE_CACHE)
    );
    let (device, queue) = adapter
        .request_device(&DeviceDescriptor::default())
        .await
        .map_err(|e| e.to_string())?;
    let size = Extent3d {
        width: SIDE,
        height: SIDE,
        depth_or_array_layers: 1,
    };
    let usage = TextureUsages::RENDER_ATTACHMENT | TextureUsages::COPY_SRC;
    let present = if let Some(surface) = &surface {
        let mut config = surface
            .get_default_config(&adapter, SIDE, SIDE)
            .ok_or("surface incompatible")?;
        config.format = FORMAT;
        config.usage = usage;
        config.view_formats.clear();
        surface.configure(&device, &config);
        match surface.get_current_texture() {
            CurrentSurfaceTexture::Success(frame) | CurrentSurfaceTexture::Suboptimal(frame) => {
                Some(frame)
            }
            other => return Err(format!("surface indisponible : {other:?}")),
        }
    } else {
        None
    };
    let target = present
        .as_ref()
        .map(|frame| frame.texture.clone())
        .unwrap_or_else(|| {
            device.create_texture(&TextureDescriptor {
                label: Some("couleur hors écran"),
                size,
                mip_level_count: 1,
                sample_count: 1,
                dimension: TextureDimension::D2,
                format: FORMAT,
                usage,
                view_formats: &[],
            })
        });
    let vertices = device.create_buffer(&BufferDescriptor {
        label: Some("sommets projetés"),
        size: 9 * 32,
        usage: BufferUsages::STORAGE | BufferUsages::VERTEX,
        mapped_at_creation: false,
    });
    let staging = device.create_buffer(&BufferDescriptor {
        label: Some("lecture des pixels"),
        size: u64::from(SIDE * SIDE * 4),
        usage: BufferUsages::MAP_READ | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    #[cfg(not(target_arch = "wasm32"))]
    let start = std::time::Instant::now();
    let module = device.create_shader_module(ShaderModuleDescriptor {
        label: Some("tétraèdre"),
        source: ShaderSource::Wgsl(include_str!("scene.wgsl").into()),
    });
    let compute = device.create_compute_pipeline(&ComputePipelineDescriptor {
        label: Some("projection"),
        layout: None,
        module: &module,
        entry_point: Some("project"),
        compilation_options: Default::default(),
        cache: None,
    });
    let bindings = device.create_bind_group(&BindGroupDescriptor {
        label: None,
        layout: &compute.get_bind_group_layout(0),
        entries: &[BindGroupEntry {
            binding: 0,
            resource: vertices.as_entire_binding(),
        }],
    });
    let render = device.create_render_pipeline(&RenderPipelineDescriptor {
        label: Some("faces"),
        layout: None,
        vertex: VertexState {
            module: &module,
            entry_point: Some("vertex"),
            compilation_options: Default::default(),
            buffers: &[Some(VertexBufferLayout {
                array_stride: 32,
                step_mode: VertexStepMode::Vertex,
                attributes: &vertex_attr_array![0 => Float32x4, 1 => Float32x4],
            })],
        },
        fragment: Some(FragmentState {
            module: &module,
            entry_point: Some("fragment"),
            compilation_options: Default::default(),
            targets: &[Some(FORMAT.into())],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    #[cfg(not(target_arch = "wasm32"))]
    println!(
        "creation_pipelines_ms={:.3}",
        start.elapsed().as_secs_f64() * 1000.
    );
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&compute);
        pass.set_bind_group(0, &bindings, &[]);
        pass.dispatch_workgroups(1, 1, 1);
    }
    {
        let view = target.create_view(&Default::default());
        let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
            color_attachments: &[Some(RenderPassColorAttachment {
                view: &view,
                resolve_target: None,
                depth_slice: None,
                ops: Operations {
                    load: LoadOp::Clear(Color::BLACK),
                    store: StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&render);
        pass.set_vertex_buffer(0, vertices.slice(..));
        pass.draw(0..9, 0..1);
    }
    encoder.copy_texture_to_buffer(
        target.as_image_copy(),
        TexelCopyBufferInfo {
            buffer: &staging,
            layout: TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(SIDE * 4),
                rows_per_image: None,
            },
        },
        size,
    );
    queue.submit([encoder.finish()]);
    if let Some(frame) = present {
        queue.present(frame);
    }
    let (sender, receiver) = futures_channel::oneshot::channel();
    staging.map_async(MapMode::Read, .., move |r| {
        let _ = sender.send(r);
    });
    #[cfg(not(target_arch = "wasm32"))]
    device
        .poll(PollType::wait_indefinitely())
        .map_err(|e| e.to_string())?;
    receiver
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let rgba = staging
        .get_mapped_range(..)
        .map_err(|e| e.to_string())?
        .to_vec();
    let covered = rgba
        .as_chunks::<4>()
        .0
        .iter()
        .filter(|pixel| pixel[0] != 0)
        .count();
    let center = 4 * (SIDE * SIDE / 2 + SIDE / 2) as usize;
    if !(16_000..19_000).contains(&covered)
        || rgba[center..center + 4] != [255, 102, 128, 255]
        || rgba[..4] != [0, 0, 0, 255]
    {
        return Err(format!(
            "pixels inattendus : {covered} couverts, centre {:?}",
            &rgba[center..center + 4]
        ));
    }
    Ok(Frame { rgba, covered })
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub async fn render_canvas(canvas: web_sys::HtmlCanvasElement) -> Result<u32, String> {
    canvas.set_width(SIDE);
    canvas.set_height(SIDE);
    let instance = Instance::default();
    let surface = instance
        .create_surface(SurfaceTarget::Canvas(canvas))
        .map_err(|e| e.to_string())?;
    Ok(draw(instance, Some(surface)).await?.covered as u32)
}
