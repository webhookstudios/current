const MAX_TRACKS = 8;
const MAX_LAYERS = 16;

struct Layer {
    source: vec4<u32>, // width, height, pixel offset, premultiply flag
    u: vec4<f32>, // inverse transform row and horizontal flip flag
    v: vec4<f32>, // inverse transform row and vertical flip flag
    crop: vec4<f32>,
    opacity: vec4<f32>,
    grade: vec4<f32>, // exposure, brightness, contrast, enabled
    color: array<vec4<f32>, 5>,
    chroma: array<vec4<f32>, 2>,
    effects: array<vec4<f32>, 8>,
}

struct Track {
    layers_and_modes: vec4<u32>, // layer A, layer B, blend mode, transition
    progress: vec4<f32>,
}

struct Frame {
    size_and_count: vec4<u32>,
    background: vec4<f32>,
    tracks: array<Track, MAX_TRACKS>,
    layers: array<Layer, MAX_LAYERS>,
}

@group(0) @binding(0) var<storage, read> source: array<u32>;
@group(0) @binding(1) var<storage, read_write> output: array<u32>;
@group(0) @binding(2) var<uniform> frame: Frame;

fn at(layer: Layer, position: vec2<i32>) -> vec4<f32> {
    let size = vec2<i32>(layer.source.xy);
    let p = vec2<u32>(clamp(position, vec2<i32>(0), size - vec2<i32>(1)));
    let pixel = unpack4x8unorm(source[layer.source.z + p.y * layer.source.x + p.x]);
    if layer.source.w == 0u { return pixel; }
    // Template canvases are premultiplied before filtering in WebGL.
    return unpack4x8unorm(pack4x8unorm(vec4<f32>(pixel.rgb * pixel.a, pixel.a)));
}

fn rgba8(color: vec4<f32>) -> vec4<f32> {
    return unpack4x8unorm(pack4x8unorm(color));
}

fn luma(rgb: vec3<f32>) -> f32 {
    return dot(rgb, vec3<f32>(0.299, 0.587, 0.114));
}

fn cbcr(rgb: vec3<f32>) -> vec2<f32> {
    return vec2<f32>(
        dot(rgb, vec3<f32>(-0.168736, -0.331264, 0.5)),
        dot(rgb, vec3<f32>(0.5, -0.418688, -0.081312)));
}

fn key_color(pixel: vec4<f32>, layer: Layer) -> vec4<f32> {
    let key = layer.chroma[0];
    if key.w < 0.5 || pixel.a <= 0.0 { return pixel; }
    let settings = layer.chroma[1];
    var rgb = pixel.rgb / pixel.a;
    let d = distance(cbcr(rgb), cbcr(key.rgb));
    let alpha = smoothstep(settings.x, settings.x + settings.y, d) * pixel.a;
    let spill = (1.0 - smoothstep(settings.x, settings.x + settings.y + 0.25, d)) * settings.z;
    if key.g >= key.r && key.g >= key.b {
        rgb.g = mix(rgb.g, min(rgb.g, max(rgb.r, rgb.b)), spill * 2.0);
    } else if key.b >= key.r {
        rgb.b = mix(rgb.b, min(rgb.b, max(rgb.r, rgb.g)), spill * 2.0);
    } else {
        rgb = mix(rgb, vec3<f32>(luma(rgb)), spill);
    }
    return vec4<f32>(rgb * alpha, alpha);
}

fn grade_color(pixel: vec4<f32>, layer: Layer, center: vec3<f32>) -> vec4<f32> {
    if layer.grade.w <= 0.5 || pixel.a <= 0.0 { return pixel; }
    let tone = layer.color[0];
    let saturation = layer.color[1];
    let shadow = layer.color[2];
    let highlight = layer.color[3];
    let fade = layer.color[4].x;
    let vignette = layer.color[4].y;

    var rgb = pixel.rgb / pixel.a * exp2(layer.grade.x) + layer.grade.y * 0.5;
    rgb += vec3<f32>(tone.x * 0.12, tone.y * 0.1, -tone.x * 0.12);
    var l = luma(rgb);
    rgb += vec3<f32>(tone.z * 0.4 * smoothstep(0.5, 1.0, l) +
        tone.w * 0.4 * (1.0 - smoothstep(0.0, 0.5, l)));
    rgb = (rgb - 0.5) * (1.0 + layer.grade.z) + 0.5;
    let range = max(rgb.r, max(rgb.g, rgb.b)) - min(rgb.r, min(rgb.g, rgb.b));
    rgb = mix(vec3<f32>(luma(rgb)), rgb, 1.0 + saturation.x + saturation.y * (1.0 - range));
    if saturation.z != 0.0 {
        let axis = vec3<f32>(0.57735);
        let a = saturation.z * 3.14159;
        let ca = cos(a);
        rgb = rgb * ca + cross(axis, rgb) * sin(a) + axis * dot(axis, rgb) * (1.0 - ca);
    }
    l = clamp(luma(rgb), 0.0, 1.0);
    rgb = mix(rgb, rgb + shadow.rgb * (1.0 - l) + highlight.rgb * l, saturation.w);
    rgb = mix(rgb, vec3<f32>(luma(rgb)), shadow.w);
    rgb = mix(rgb, luma(rgb) * vec3<f32>(1.12, 0.98, 0.78), highlight.w);
    rgb = rgb * (1.0 - fade * 0.25) + fade * 0.12;
    let xy = center.xy / vec2<f32>(frame.size_and_count.xy);
    rgb *= 1.0 - smoothstep(0.4, 1.05, length((xy - 0.5) * 1.42)) * vignette;
    return rgba8(vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)) * pixel.a, pixel.a));
}

fn apply_effects(pixel: vec4<f32>, layer: Layer, center: vec3<f32>) -> vec4<f32> {
    var color = pixel;
    for (var i = 0u; i < 8u; i++) {
        let effect = layer.effects[i];
        if effect.x == 0.0 { break; }
        let amount = effect.y;
        var rgb = color.rgb;
        switch u32(effect.x) {
            case 1u: { rgb = mix(rgb, color.a - rgb, amount); }
            case 2u: {
                let levels = mix(16.0, 3.0, amount);
                rgb = floor(rgb * levels + 0.5) / levels;
            }
            case 3u: {
                let size = vec2<f32>(frame.size_and_count.xy);
                let d = length((center.xy / size - 0.5) * vec2<f32>(1.0, size.y / size.x) * 1.4);
                rgb *= 1.0 - smoothstep(0.35, 1.0, d) * amount;
            }
            default: {}
        }
        color = rgba8(vec4<f32>(rgb, color.a));
    }
    return color;
}

fn place(id: u32, center: vec3<f32>) -> vec4<f32> {
    if id >= u32(MAX_LAYERS) { return vec4<f32>(0.0); }
    let layer = frame.layers[id];
    let local = vec2<f32>(dot(layer.u.xyz, center), dot(layer.v.xyz, center));
    if any(local < layer.crop.xy) || any(local >= vec2<f32>(1.0) - layer.crop.zw) {
        return vec4<f32>(0.0);
    }
    let uv = select(local, vec2<f32>(1.0) - local, vec2<f32>(layer.u.w, layer.v.w) > vec2<f32>(0.5));
    let sample_pos = uv * vec2<f32>(layer.source.xy) - vec2<f32>(0.5);
    let p = vec2<i32>(floor(sample_pos));
    let f = fract(sample_pos);
    let top = mix(at(layer, p), at(layer, p + vec2<i32>(1, 0)), f.x);
    let bottom = mix(at(layer, p + vec2<i32>(0, 1)), at(layer, p + vec2<i32>(1, 1)), f.x);
    let pixel = mix(top, bottom, f.y);
    let premultiplied = vec4<f32>(select(pixel.rgb * pixel.a, pixel.rgb, layer.source.w != 0u), pixel.a);
    let placed = rgba8(key_color(premultiplied, layer) * layer.opacity.x);
    return apply_effects(grade_color(placed, layer, center), layer, center);
}

fn track_color(track: Track, center: vec3<f32>) -> vec4<f32> {
    let modes = track.layers_and_modes;
    if modes.w == 0u { return place(modes.x, center); }
    let p = clamp(track.progress.x, 0.0, 1.0);
    switch modes.w {
        case 2u: {
            if p < 0.5 { return rgba8(place(modes.x, center) * (1.0 - p * 2.0)); }
            return rgba8(place(modes.y, center) * (p * 2.0 - 1.0));
        }
        case 3u: {
            let white = vec4<f32>(1.0);
            if p < 0.5 { return rgba8(mix(place(modes.x, center), white, p * 2.0)); }
            return rgba8(mix(white, place(modes.y, center), p * 2.0 - 1.0));
        }
        case 4u, 5u, 6u, 7u, 8u: {
            let xy = center.xy / vec2<f32>(frame.size_and_count.xy);
            var axis = xy.x;
            switch modes.w {
                case 5u: { axis = 1.0 - xy.x; }
                case 6u: { axis = 1.0 - xy.y; }
                case 7u: { axis = xy.y; }
                default: {}
            }
            let feather = select(0.02, 0.25, modes.w == 8u);
            let a = smoothstep(axis - feather, axis + feather, p * (1.0 + 2.0 * feather) - feather);
            return rgba8(mix(place(modes.x, center), place(modes.y, center), a));
        }
        default: { return rgba8(mix(place(modes.x, center), place(modes.y, center), p)); }
    }
}

fn overlay(base: vec3<f32>, top: vec3<f32>) -> vec3<f32> {
    return select(2.0 * base * top, 1.0 - 2.0 * (1.0 - base) * (1.0 - top), base >= vec3<f32>(0.5));
}

fn blend(base: vec3<f32>, layer: vec4<f32>, mode: u32) -> vec3<f32> {
    if layer.a <= 0.0 { return base; }
    let top = layer.rgb / layer.a;
    var color = top;
    switch mode {
        case 1u: { color = base * top; }
        case 2u: { color = 1.0 - (1.0 - base) * (1.0 - top); }
        case 3u: { color = overlay(base, top); }
        case 4u: { color = min(base + top, vec3<f32>(1.0)); }
        case 5u: { color = min(base, top); }
        case 6u: { color = max(base, top); }
        case 7u: { color = abs(base - top); }
        case 8u: { color = overlay(top, base); }
        default: {}
    }
    return rgba8(vec4<f32>(color * layer.a + base * (1.0 - layer.a), 1.0)).rgb;
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) grid: vec3<u32>) {
    let i = gid.x + gid.y * grid.x * 256u;
    let width = frame.size_and_count.x;
    let height = frame.size_and_count.y;
    if i >= width * height { return; }

    // The decoder supplies top-first pixels and the encoder expects bottom-first pixels.
    let center = vec3<f32>(f32(i % width) + 0.5, f32(height - 1u - i / width) + 0.5, 1.0);
    var rgb = rgba8(vec4<f32>(frame.background.rgb, 1.0)).rgb;
    for (var t = 0u; t < frame.size_and_count.z; t++) {
        let track = frame.tracks[t];
        rgb = blend(rgb, track_color(track, center), track.layers_and_modes.z);
    }
    output[i] = pack4x8unorm(vec4<f32>(rgb, 1.0));
}
