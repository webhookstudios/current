//! Native GPU image processing and export composition.
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, OnceLock, Weak},
};

const SHADER: &str = r#"
struct Params { count: u32, exposure: f32, brightness: f32, contrast: f32 }
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> p: Params;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) grid: vec3<u32>) {
  let i = gid.x + gid.y * grid.x * 256u;
  if (i >= p.count) { return; }
  let v = src[i];
  let a = (v >> 24u) & 255u;
  let gain = exp2(p.exposure);
  let c = f32(v & 255u) / 255.0;
  let g = f32((v >> 8u) & 255u) / 255.0;
  let b = f32((v >> 16u) & 255u) / 255.0;
  let k = 1.0 + p.contrast;
  let r2 = clamp(((c * gain + p.brightness * 0.5 - 0.5) * k + 0.5), 0.0, 1.0);
  let g2 = clamp(((g * gain + p.brightness * 0.5 - 0.5) * k + 0.5), 0.0, 1.0);
  let b2 = clamp(((b * gain + p.brightness * 0.5 - 0.5) * k + 0.5), 0.0, 1.0);
  dst[i] = u32(round(r2 * 255.0)) | (u32(round(g2 * 255.0)) << 8u) |
           (u32(round(b2 * 255.0)) << 16u) | (a << 24u);
}
"#;

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    count: u32,
    exposure: f32,
    brightness: f32,
    contrast: f32,
}

struct Gpu {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::ComputePipeline,
    compose: wgpu::ComputePipeline,
    hardware: bool,
    buffers: Option<FrameBuffers>,
    preview_buffers: Option<FrameBuffers>,
    images: HashMap<u32, Arc<[u8]>>,
}
static GPU: OnceLock<Result<Mutex<Gpu>, String>> = OnceLock::new();

fn gpu() -> Result<&'static Mutex<Gpu>, String> {
    GPU.get_or_init(|| {
        pollster::block_on(async {
            let instance =
                wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
            let adapter = instance
                .request_adapter(&wgpu::RequestAdapterOptions {
                    power_preference: wgpu::PowerPreference::HighPerformance,
                    force_fallback_adapter: false,
                    compatible_surface: None,
                    apply_limit_buckets: false,
                })
                .await
                .map_err(|e| format!("GPU adapter unavailable: {e}"))?;
            let hardware = adapter.get_info().device_type != wgpu::DeviceType::Cpu;
            let (device, queue) = adapter
                .request_device(&wgpu::DeviceDescriptor::default())
                .await
                .map_err(|e| format!("GPU device unavailable: {e}"))?;
            let pipeline = create_pipeline(&device, SHADER, "Current color pass").await?;
            let compose = create_pipeline(
                &device,
                include_str!("compose.wgsl"),
                "Current export compositor",
            )
            .await?;
            Ok(Mutex::new(Gpu {
                device,
                queue,
                pipeline,
                compose,
                hardware,
                buffers: None,
                preview_buffers: None,
                images: HashMap::new(),
            }))
        })
    })
    .as_ref()
    .map_err(Clone::clone)
}

/// Grade a tightly packed RGBA8 image. The returned bytes preserve alpha.
pub fn grade_rgba(
    input: &[u8],
    exposure: f32,
    brightness: f32,
    contrast: f32,
) -> Result<Vec<u8>, String> {
    if input.is_empty() || input.len() % 4 != 0 || input.len() > 64 * 1024 * 1024 {
        return Err("Invalid RGBA image buffer".into());
    }
    let lock = match gpu() {
        Ok(lock) => lock,
        Err(_) => return Ok(grade_cpu(input, exposure, brightness, contrast)),
    };
    let gpu = lock.lock().map_err(|_| "GPU context lock poisoned")?;
    let device = &gpu.device;
    if input.len() as u64 > device.limits().max_storage_buffer_binding_size as u64 {
        return Ok(grade_cpu(input, exposure, brightness, contrast));
    }
    let params = Params {
        count: (input.len() / 4) as u32,
        exposure,
        brightness,
        contrast,
    };
    let mut buffers = None;
    dispatch(
        &gpu,
        &gpu.pipeline,
        &mut buffers,
        &[PixelBytes::Packet(input)],
        input.len(),
        bytemuck::bytes_of(&params),
        |bytes| bytes.to_vec(),
    )
}

async fn create_pipeline(
    device: &wgpu::Device,
    shader: &str,
    label: &str,
) -> Result<wgpu::ComputePipeline, String> {
    let errors = device.push_error_scope(wgpu::ErrorFilter::Validation);
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(label),
        source: wgpu::ShaderSource::Wgsl(shader.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(label),
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    if let Some(error) = errors.pop().await {
        return Err(error.to_string());
    }
    Ok(pipeline)
}

const MAX_TRACKS: usize = 8;
const MAX_LAYERS: usize = 2 * MAX_TRACKS;
const NO_LAYER: u32 = MAX_LAYERS as u32;

#[derive(serde::Deserialize)]
struct ExportFrame {
    tracks: Vec<ExportTrack>,
    size: [u32; 2],
    background: [f32; 3],
    preview: bool,
}

#[derive(serde::Deserialize)]
struct ExportTrack {
    left: Option<ExportLayer>,
    right: Option<ExportLayer>,
    blend: u32,
    transition: u32,
    progress: f32,
}

#[derive(serde::Deserialize)]
struct ExportLayer {
    source: LayerSource,
    placement: [[f32; 4]; 5],
    #[serde(default)]
    color: [[f32; 4]; 5],
    #[serde(default)]
    chroma: [[f32; 4]; 2],
    #[serde(default)]
    effects: Vec<[f32; 4]>,
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum LayerSource {
    Video(crate::decoder::Request),
    Pixels {
        width: u32,
        height: u32,
        offset: Option<usize>,
        image: Option<u32>,
        #[serde(default)]
        premultiply: bool,
    },
}

impl LayerSource {
    fn size(&self) -> [u32; 2] {
        match self {
            Self::Video(source) => [source.width, source.height],
            Self::Pixels { width, height, .. } => [*width, *height],
        }
    }
}

enum PixelBytes<'a> {
    Video(Arc<Vec<u8>>),
    Packet(&'a [u8]),
    Still(Arc<[u8]>),
}

impl AsRef<[u8]> for PixelBytes<'_> {
    fn as_ref(&self) -> &[u8] {
        match self {
            Self::Video(bytes) => bytes.as_slice(),
            Self::Packet(bytes) => bytes,
            Self::Still(bytes) => bytes,
        }
    }
}

fn packet_pixels(packet: &[u8], offset: Option<usize>, len: usize) -> Result<&[u8], ExportError> {
    if let Some(offset) = offset
        && let Some(end) = offset.checked_add(len)
        && let Some(bytes) = packet.get(offset..end)
    {
        return Ok(bytes);
    }
    Err(ExportError::Unsupported(
        "Invalid native image payload".into(),
    ))
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Layer {
    source: [u32; 4],
    placement: [[f32; 4]; 5],
    color: [[f32; 4]; 5],
    chroma: [[f32; 4]; 2],
    effects: [[f32; 4]; 8],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Track {
    layers_and_modes: [u32; 4],
    progress: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Composition {
    size_and_count: [u32; 4],
    background: [f32; 4],
    tracks: [Track; MAX_TRACKS],
    layers: [Layer; MAX_LAYERS],
}

#[derive(Debug)]
pub enum ExportError {
    Unsupported(String),
    Unavailable(String),
    Failed(String),
}

pub fn hardware_available() -> bool {
    gpu().is_ok_and(|gpu| gpu.lock().is_ok_and(|gpu| gpu.hardware))
}

pub fn export(body: &[u8]) -> Result<Vec<u8>, ExportError> {
    render_frame(body, false)
}

pub fn preview(body: &[u8]) -> Result<Vec<u8>, ExportError> {
    render_frame(body, true)
}

fn render_frame(body: &[u8], preview: bool) -> Result<Vec<u8>, ExportError> {
    use ExportError::{Failed, Unavailable, Unsupported};
    use bytemuck::Zeroable;

    // A little-endian metadata length precedes JSON and the optional packed RGBA planes.
    let (prefix, body) = body
        .split_at_checked(4)
        .ok_or_else(|| Unsupported("Missing native frame header".into()))?;
    let header_len = u32::from_le_bytes(prefix.try_into().unwrap()) as usize;
    if header_len > 64 * 1024 {
        return Err(Unsupported("Native frame header is too large".into()));
    }
    let (header, pixel_packet) = body
        .split_at_checked(header_len)
        .ok_or_else(|| Unsupported("Incomplete native frame header".into()))?;
    if pixel_packet.len() > 64 * 1024 * 1024 {
        return Err(Unsupported("Native image payload is too large".into()));
    }
    let frame: ExportFrame =
        serde_json::from_slice(header).map_err(|e| Unsupported(e.to_string()))?;
    let [width, height] = frame.size;
    let output_len = rgba_len(width, height).map_err(Unsupported)?;
    if preview
        && (u64::from(width) * u64::from(height) > 1920 * 1080
            || frame.tracks.len() != 1
            || !pixel_packet.is_empty())
    {
        return Err(Unsupported("Frame exceeds native preview limits".into()));
    }
    if frame.tracks.len() > MAX_TRACKS {
        return Err(Unsupported(
            "Too many tracks for the native compositor".into(),
        ));
    }
    let layers = frame
        .tracks
        .iter()
        .flat_map(|t| [&t.left, &t.right])
        .flatten();
    let input_len = layers
        .clone()
        .try_fold(0, |total, layer| {
            let [width, height] = layer.source.size();
            rgba_len(width, height).map(|len| total + len)
        })
        .map_err(Unsupported)?;
    let context = gpu().map_err(Unavailable)?;
    let mut gpu = if preview {
        context
            .try_lock()
            .map_err(|_| Unsupported("GPU is busy".into()))?
    } else {
        context
            .lock()
            .map_err(|_| Unavailable("GPU context lock poisoned".into()))?
    };
    if !gpu.hardware {
        return Err(Unavailable("Hardware GPU unavailable".into()));
    }
    let limit = gpu.device.limits().max_storage_buffer_binding_size as usize;
    if input_len > limit || output_len > limit {
        return Err(Unsupported("Frame exceeds GPU buffer limits".into()));
    }

    let mut params = Composition::zeroed();
    params.size_and_count = [width, height, frame.tracks.len() as u32, 0];
    params.background[..3].copy_from_slice(&frame.background);
    let mut inputs = Vec::with_capacity(layers.count());
    let mut offset = 0;
    let mut images = HashMap::new();
    for (index, track) in frame.tracks.iter().enumerate() {
        let mut layer_ids = [NO_LAYER; 2];
        for (side, layer) in [&track.left, &track.right].into_iter().enumerate() {
            let Some(layer) = layer else { continue };
            if layer.effects.len() > 8
                || (preview && !matches!(layer.source, LayerSource::Video(_)))
            {
                return Err(Unsupported("Layer exceeds native compositor limits".into()));
            }
            let [width, height] = layer.source.size();
            let len = rgba_len(width, height).map_err(Unsupported)?;
            let (bytes, premultiply) = match &layer.source {
                LayerSource::Video(source) => (
                    PixelBytes::Video(crate::decoder::decode(source, true).map_err(Failed)?),
                    false,
                ),
                LayerSource::Pixels {
                    offset,
                    image,
                    premultiply,
                    ..
                } => {
                    let bytes = if let Some(image) = image {
                        let bytes = if let Some(bytes) = images.get(image) {
                            Arc::clone(bytes)
                        } else if let Some(offset) = offset {
                            Arc::from(packet_pixels(pixel_packet, Some(*offset), len)?)
                        } else {
                            Arc::clone(
                                gpu.images
                                    .get(image)
                                    .ok_or_else(|| Unsupported("Missing cached still".into()))?,
                            )
                        };
                        images.insert(*image, Arc::clone(&bytes));
                        PixelBytes::Still(bytes)
                    } else {
                        PixelBytes::Packet(packet_pixels(pixel_packet, *offset, len)?)
                    };
                    (bytes, *premultiply)
                }
            };
            if bytes.as_ref().len() != len {
                return Err(Unsupported(
                    "Native source dimensions do not match its pixels".into(),
                ));
            }
            let id = inputs.len();
            layer_ids[side] = id as u32;
            params.layers[id] = Layer {
                source: [width, height, offset, u32::from(premultiply)],
                placement: layer.placement,
                color: layer.color,
                chroma: layer.chroma,
                effects: [[0.; 4]; 8],
            };
            params.layers[id].effects[..layer.effects.len()].copy_from_slice(&layer.effects);
            offset += (len / 4) as u32;
            inputs.push(bytes);
        }
        params.tracks[index] = Track {
            layers_and_modes: [layer_ids[0], layer_ids[1], track.blend, track.transition],
            progress: [track.progress, 0., 0., 0.],
        };
    }
    let mut buffers = if preview {
        gpu.preview_buffers.take()
    } else {
        gpu.buffers.take()
    };
    let result = dispatch(
        &gpu,
        &gpu.compose,
        &mut buffers,
        &inputs,
        output_len,
        bytemuck::bytes_of(&params),
        |bytes| {
            if !preview {
                crate::encoder::export_frame(bytes)?;
            }
            Ok(if preview || frame.preview {
                bytes.to_vec()
            } else {
                Vec::new()
            })
        },
    );
    if matches!(&result, Ok(Ok(_))) {
        if preview {
            gpu.preview_buffers = buffers;
        } else {
            gpu.buffers = buffers;
            gpu.images = images;
        }
    }
    // An encoder error must abort because part of the frame may have been written.
    result.map_err(Unavailable)?.map_err(Failed)
}

pub fn clear_export() {
    if let Some(Ok(gpu)) = GPU.get()
        && let Ok(mut gpu) = gpu.lock()
    {
        gpu.buffers = None;
        gpu.images.clear();
    }
}

fn rgba_len(width: u32, height: u32) -> Result<usize, String> {
    let pixels = u64::from(width) * u64::from(height);
    if !(1..=4096 * 4096).contains(&pixels) {
        return Err("Frame dimensions exceed native compositor limits".into());
    }
    Ok(pixels as usize * 4)
}

struct FrameBuffers {
    input_len: usize,
    output_len: usize,
    src: wgpu::Buffer,
    dst: wgpu::Buffer,
    readback: wgpu::Buffer,
    params: wgpu::Buffer,
    bind: wgpu::BindGroup,
    uploaded_stills: HashMap<u64, Weak<[u8]>>,
}

fn dispatch<T>(
    gpu: &Gpu,
    pipeline: &wgpu::ComputePipeline,
    cache: &mut Option<FrameBuffers>,
    inputs: &[PixelBytes<'_>],
    output_len: usize,
    params: &[u8],
    consume: impl FnOnce(&[u8]) -> T,
) -> Result<T, String> {
    let device = &gpu.device;
    let groups = (output_len as u32 / 4).div_ceil(256);
    let max_groups = device.limits().max_compute_workgroups_per_dimension;
    let columns = groups.min(max_groups);
    let input_len = inputs
        .iter()
        .map(|bytes| bytes.as_ref().len())
        .sum::<usize>()
        .max(4);
    if cache
        .as_ref()
        .is_none_or(|b| b.input_len != input_len || b.output_len != output_len)
    {
        *cache = None;
        let buffer = |label, size, usage| {
            device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(label),
                size: size as u64,
                usage,
                mapped_at_creation: false,
            })
        };
        use wgpu::BufferUsages as U;
        let src = buffer("Current source pixels", input_len, U::STORAGE | U::COPY_DST);
        let dst = buffer(
            "Current output pixels",
            output_len,
            U::STORAGE | U::COPY_SRC,
        );
        let readback = buffer("Current readback", output_len, U::COPY_DST | U::MAP_READ);
        let uniforms = buffer("Current uniforms", params.len(), U::UNIFORM | U::COPY_DST);
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Current image buffers"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: src.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: dst.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: uniforms.as_entire_binding(),
                },
            ],
        });
        *cache = Some(FrameBuffers {
            input_len,
            output_len,
            src,
            dst,
            readback,
            params: uniforms,
            bind,
            uploaded_stills: HashMap::new(),
        });
    }
    let b = cache.as_mut().unwrap();
    let previous_stills = std::mem::take(&mut b.uploaded_stills);
    let mut offset = 0;
    for source in inputs {
        let bytes = source.as_ref();
        // Reuse only the same immutable pixels at the same byte range. New
        // frame ranges never overlap, so other writes cannot invalidate it.
        let mut needs_upload = true;
        if let PixelBytes::Still(still) = source {
            needs_upload = !previous_stills
                .get(&offset)
                .and_then(Weak::upgrade)
                .is_some_and(|previous| Arc::ptr_eq(&previous, still));
            b.uploaded_stills.insert(offset, Arc::downgrade(still));
        }
        if needs_upload {
            gpu.queue.write_buffer(&b.src, offset, bytes);
        }
        offset += bytes.len() as u64;
    }
    gpu.queue.write_buffer(&b.params, 0, params);
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, &b.bind, &[]);
        pass.dispatch_workgroups(columns, groups.div_ceil(columns), 1);
    }
    encoder.copy_buffer_to_buffer(&b.dst, 0, &b.readback, 0, output_len as u64);
    let submission = gpu.queue.submit([encoder.finish()]);
    let slice = b.readback.slice(..);
    let (tx, rx) = std::sync::mpsc::channel();
    slice.map_async(wgpu::MapMode::Read, move |r| {
        let _ = tx.send(r);
    });
    device
        .poll(wgpu::PollType::Wait {
            submission_index: Some(submission),
            timeout: Some(std::time::Duration::from_secs(10)),
        })
        .map_err(|e| format!("GPU readback: {e}"))?;
    rx.try_recv()
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let result = {
        let mapped = slice.get_mapped_range().map_err(|e| e.to_string())?;
        consume(&mapped)
    };
    b.readback.unmap();
    Ok(result)
}

fn grade_cpu(input: &[u8], exposure: f32, brightness: f32, contrast: f32) -> Vec<u8> {
    let gain = 2.0_f32.powf(exposure);
    let k = 1.0 + contrast;
    let mut out = input.to_vec();
    for pixel in out.chunks_exact_mut(4) {
        for channel in &mut pixel[..3] {
            let c = f32::from(*channel) / 255.0;
            let value = ((c * gain + brightness * 0.5 - 0.5) * k + 0.5).clamp(0.0, 1.0);
            *channel = (value * 255.0).round() as u8;
        }
    }
    out
}
