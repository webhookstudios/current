"""Generate clock media or audit exported files from export-projects.js.

Usage: python3 tests/check-export-projects.py <test-output-directory> [--prepare]
"""
import argparse
from array import array
import json
from math import ceil, cos, pi, sin, sqrt
import os
from pathlib import Path
import subprocess
import wave

FFMPEG = os.environ.get("CURRENT_FFMPEG", "ffmpeg")
FFPROBE = os.environ.get("CURRENT_FFPROBE", "ffprobe")
# Newer FFmpeg removed -vsync; FFmpeg 4.x does not have -fps_mode.
KEEP_FRAMES = (("-fps_mode", "passthrough") if "-fps_mode" in subprocess.run(
    [FFMPEG, "-hide_banner", "-h", "long"], capture_output=True, text=True, errors="replace").stdout
    else ("-vsync", "0"))
PULSES = (0.5, 1.25, 1.7)


def prepare(out):
    out.mkdir(parents=True, exist_ok=True)
    tone = out / "clock-audio.wav"
    with wave.open(str(tone), "wb") as wav:
        wav.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
        wav.writeframes(array("h", (
            round(12000 * sin(2 * pi * i / 24))
            if any(s * 48000 <= i < (s + 0.08) * 48000 for s in PULSES) else 0
            for i in range(96000)
        )).tobytes())

    for title, w, h, delay in (
        ("portrait", 180, 320, 0), ("landscape", 320, 180, 0), ("delayed", 320, 180, 0.15)
    ):
        pixels = bytearray()
        for n in range(60):
            top = bytearray([88] * w)
            for i in range(6):
                x0, x1 = (i + 2) * w // 10, (i + 3) * w // 10
                top[x0:x1] = bytes([218 if n & (1 << i) else 36]) * (x1 - x0)
            for y in range(h):
                if h // 5 <= y < h * 2 // 5:
                    pixels.extend(top)
                else:
                    pixels.extend(bytes([148 if y >= h * 3 // 5 else 88]) * w)
        subprocess.run([
            FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pixel_format", "gray",
            "-video_size", f"{w}x{h}", "-framerate", "30", "-i", "pipe:0",
            "-itsoffset", str(delay), "-i", str(tone), "-c:v", "libx264", "-preset", "fast",
            "-pix_fmt", "yuv420p", "-threads", "2", "-g", "30", "-c:a", "aac", "-b:a", "192k",
            str(out / f"clock-{title}.mp4"),
        ], input=pixels, check=True)


def probe(s, *args):
    return json.loads(subprocess.check_output([FFPROBE, "-v", "error", *args, "-of", "json", str(s)]))


def read_frames(path):
    data = subprocess.check_output([
        FFMPEG, "-v", "error", "-threads", "2", "-i", str(path), "-map", "0:v:0",
        "-vf", "scale=60:60", "-filter_threads", "1", *KEEP_FRAMES, "-pix_fmt", "gray",
        "-threads", "1", "-f", "rawvideo", "-"
    ])
    return [data[i:i + 3600] for i in range(0, len(data), 3600)]


def timecode(frame):
    def area(x, y):
        return sum(frame[row * 60 + col] for row in range(y - 1, y + 2) for col in range(x - 1, x + 2)) / 9
    if not 130 < area(30, 45) < 170:
        return None
    return sum(1 << bit for bit in range(6) if area(15 + 6 * bit, 17) > 145)


def audio_pulses(path):
    samples = array("f")
    samples.frombytes(subprocess.check_output([
        FFMPEG, "-v", "error", "-i", str(path), "-map", "0:a:0", "-ac", "1",
        "-ar", "48000", "-f", "f32le", "-"
    ]))
    window = 240  # 5 ms and ten periods of the sync tone.
    sine = [sin(2 * pi * i / 24) for i in range(window)]
    cosine = [cos(2 * pi * i / 24) for i in range(window)]
    onsets = []
    previous = False
    for offset in range(0, len(samples) - window, window):
        segment = samples[offset:offset + window]
        real = sum(a * b for a, b in zip(segment, cosine))
        imaginary = sum(a * b for a, b in zip(segment, sine))
        active = sqrt(real * real + imaginary * imaginary) * 2 / window > 0.095
        if active and not previous:
            onsets.append(offset / 48000)
        previous = active
    return onsets


def audit(out):
    failed = False
    # The delayed shot is trimmed to end at 28.6 s, before its third tone at 28.65 s.
    long_audio = [9 + t for t in PULSES] + [26.95 + t for t in PULSES[:2]] + [48.6 + t for t in PULSES]
    for name, width, height, fps, count, ranges, audio in (
        ("portrait", 432, 768, 60, 781, [(9, 2, 0, False), (11, 2, 1.2, True)],
         [9 + t for t in PULSES]),
        # The next dissolve starts 0.15 s before each of the first two cuts.
        ("long", 640, 360, 30, 1519, [(9, 1.85, 0, False), (27, 1.45, 0.2, False), (48.6, 2, 0, False)],
         long_audio),
    ):
        path = out / f"audit-{name}.mp4"
        if not path.is_file() or path.stat().st_size == 0:
            print(f"{name}: no encoded file")
            failed = True
            continue
        issues = []
        video, sound = probe(path, "-show_streams")["streams"]
        shape = (video["width"], video["height"], video["avg_frame_rate"])
        if shape != (width, height, f"{fps}/1"):
            issues.append(f"wrong video format {shape}")
        times = [float(frame["best_effort_timestamp_time"]) for frame in
                 probe(path, "-select_streams", "v:0", "-show_frames", "-show_entries",
                       "frame=best_effort_timestamp_time")["frames"]]
        if len(times) != count or any(abs(i / fps - t) > 0.000002 for i, t in enumerate(times)):
            issues.append(f"expected {count} uniformly timed frames, got {len(times)}")
        pictures = read_frames(path)
        for start, length, offset, still in ranges:
            begin, end = round(start * fps), ceil((start + length) * fps - 1e-7)
            measured = [timecode(frame) for frame in pictures[begin:end]]
            expected = [round(offset * 30) + (0 if still else i * 30 // fps) for i in range(end - begin)]
            wrong = [(begin + i, a, b) for i, (a, b) in enumerate(zip(measured, expected)) if a != b]
            if wrong or len(measured) != len(expected):
                issues.append(f"frame order at {start}s: {len(wrong)} wrong, first {wrong[:5]}")
        if not pictures or sum(pictures[-1]) / 3600 < 220:
            issues.append("last partial-frame shot was not rendered")
        luminance = [sum(frame) / len(frame) for frame in pictures]
        flicker = [i for i in range(1, len(luminance) - 1)
                   if luminance[i] < 0.4 * min(luminance[i - 1], luminance[i + 1])]
        if flicker:
            issues.append(f"isolated dark frames {flicker[:12]}")
        if abs(float(video["duration"]) - float(sound["duration"])) > 0.001:
            issues.append(f"stream duration mismatch {video['duration']}s picture, {sound['duration']}s audio")
        found = audio_pulses(path)
        if len(found) != len(audio) or any(abs(a - b) > 0.012 for a, b in zip(found, audio)):
            issues.append(f"audio pulses {found}, expected {audio}")
        timing = max((abs(a - b) for a, b in zip(found, audio)), default=0)
        print(f"{name}: {len(pictures)} frames, {len(found)} audio markers, largest timing error {timing * 1000:.1f} ms")
        for issue in issues:
            print(f"  FAIL {issue}")
        failed |= bool(issues)
    return int(failed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--prepare", action="store_true")
    args = parser.parse_args()
    if args.prepare:
        prepare(args.out)
    else:
        raise SystemExit(audit(args.out))
