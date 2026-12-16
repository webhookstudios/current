"""Run after tests/make-media.sh to check the encoded 30 -> 60 fps export."""
from pathlib import Path
import json
import sys
import os
import re
import subprocess

root = Path(__file__).resolve().parents[1]
binary = root / 'rust/app/target/release/current'
ffmpeg = os.getenv('CURRENT_FFMPEG', 'ffmpeg')


def frames(path, start, limit):
    data = subprocess.check_output([
        ffmpeg, '-v', 'error', '-ss', str(start), '-i', path,
        '-vf', 'scale=64:36', '-frames:v', str(limit), '-pix_fmt', 'gray',
        '-f', 'rawvideo', '-',
    ])
    size = 64 * 36
    return [data[i:i + size] for i in range(0, len(data), size)]


def distance(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def check(path, count=45, repeat=2):
    video = frames(path, 0, count * repeat + 1)
    source = frames(root / 'tests/media/test1.mp4', 5, count)
    if len(video) != count * repeat or len(source) != count:
        raise ValueError(f'Frame counts: {len(video)} output, {len(source)} input')
    for i, frame in enumerate(video):
        expected = source[i // repeat]
        if distance(frame, expected) > 5:
            raise ValueError(f'Frame {i} differs from the expected test pattern')
        if i % repeat and distance(frame, video[i - 1]) > 0.5:
            raise ValueError(f'Frame {i} did not repeat the preceding picture')
        if i and not i % repeat and distance(frame, video[i - 1]) < 0.5:
            raise ValueError(f'Frame {i} did not advance')
    print(f'{path.name}: verified {len(video)} frames')


def check_matrix():
    for height in (1080, 2160):
        for fps in (30, 60):
            path = root / f'tests/media/stage8-{height}-{fps}.mp4'
            metadata = subprocess.check_output([
                os.getenv('CURRENT_FFPROBE', 'ffprobe'), '-v', 'error', '-select_streams', 'v:0',
                '-show_entries', 'stream=width,height,avg_frame_rate', '-of', 'json', path,
            ])
            stream = json.loads(metadata)['streams'][0]
            if (stream['width'], stream['height'], stream['avg_frame_rate']) != (height * 16 // 9, height, f'{fps}/1'):
                raise ValueError(f'{path}: unexpected format {stream}')
            check(path, 36, fps // 30)


if __name__ == '__main__':
    if sys.argv[1:] == ['--matrix']:
        check_matrix()
        sys.exit(0)
    result = subprocess.run([binary, '--selftest=tests/export-native.js'], cwd=root,
                            stdout=subprocess.PIPE, text=True, timeout=120)
    print(result.stdout)
    result.check_returncode()
    match = re.search(r'\[test\] output (.+\.mp4) seconds ', result.stdout)
    if not match or '[test] ALL OK' not in result.stdout:
        raise RuntimeError('Export self-test failed')
    check(Path(match.group(1)))
