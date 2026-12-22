// Animation keys are relative to the clip start. Trimming retains keys outside
// the new edges so extending the clip again restores the same animation.
const TRANSFORM_DEFAULTS = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
const KEY_EPS = 0.00001;

export function clipKeys(clip, channel) {
  return clip.keyframes?.[channel] || [];
}

function valueAt(clip, channel, time, fallback, interpolate) {
  const keys = clipKeys(clip, channel);
  if (!keys.length) return fallback;
  const local = time - clip.start;
  const next = keys.findIndex((key) => key.at > local);
  if (next === 0) return keys[0].value;
  if (next === -1) return keys.at(-1).value;
  const a = keys[next - 1], b = keys[next];
  return interpolate(a.value, b.value, (local - a.at) / (b.at - a.at));
}

const lerp = (a, b, amount) => a + (b - a) * amount;

export function transformAt(clip, time) {
  const base = clip.transform || TRANSFORM_DEFAULTS;
  if (!clipKeys(clip, 'transform').length) return base;
  const value = valueAt(clip, 'transform', time, base, (a, b, amount) =>
    Object.fromEntries(Object.keys(TRANSFORM_DEFAULTS).map((key) => [key, lerp(a[key], b[key], amount)])));
  return { ...base, ...value };
}

export function volumeAt(clip, time) {
  return valueAt(clip, 'volume', time, clip.volume ?? 1, lerp);
}

export function keyTime(clip, time, fps, channel) {
  const local = time - clip.start;
  const existing = keyAt(clip, channel, local);
  if (existing) return existing.at;
  if (local <= KEY_EPS) return 0;
  if (local >= clip.duration - KEY_EPS) return clip.duration;
  // New keys are placed on the project frame grid.
  const frame = Math.round(time * fps) / fps;
  return Math.max(0, Math.min(clip.duration, frame - clip.start));
}

export function keyAt(clip, channel, at) {
  return clipKeys(clip, channel).find((key) => Math.abs(key.at - at) < KEY_EPS);
}

export function putKey(clip, channel, at, value) {
  const keys = ((clip.keyframes ||= {})[channel] ||= []);
  const key = keyAt(clip, channel, at);
  const saved = channel === 'transform'
    ? Object.fromEntries(Object.entries(TRANSFORM_DEFAULTS).map(([name, fallback]) => [name, value[name] ?? fallback]))
    : value;
  if (key) key.value = saved;
  else {
    keys.push({ at, value: saved });
    keys.sort((a, b) => a.at - b.at);
  }
}

export function removeKey(clip, channel, at) {
  const keys = clipKeys(clip, channel);
  const key = keyAt(clip, channel, at);
  if (!key) return;
  if (keys.length === 1) {
    if (channel === 'volume') clip.volume = key.value;
    else Object.assign(clip.transform, key.value);
  }
  keys.splice(keys.indexOf(key), 1);
}

export function setClipTransform(clip, at, attrs) {
  if (clipKeys(clip, 'transform').length)
    putKey(clip, 'transform', at, { ...transformAt(clip, clip.start + at), ...attrs });
  else Object.assign(clip.transform, attrs);
}

export function setClipVolume(clip, at, value) {
  if (clipKeys(clip, 'volume').length) putKey(clip, 'volume', at, value);
  else clip.volume = value;
}

export function shiftClipKeyframes(clip, by, source = clip.keyframes) {
  if (!source) return;
  clip.keyframes = Object.fromEntries(Object.entries(source).map(([channel, keys]) =>
    [channel, keys.map((key) => ({ ...key, at: key.at - by }))]));
}

export function retimeClipKeyframes(clip, ratio) {
  for (const keys of Object.values(clip.keyframes || {})) {
    for (const key of keys) key.at *= ratio;
  }
}

export function visibleKeys(clip, channel) {
  return clipKeys(clip, channel).filter(({ at }) => at >= -KEY_EPS && at <= clip.duration + KEY_EPS);
}
