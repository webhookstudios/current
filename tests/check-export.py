"""Run after tests/make-media.sh to check the encoded 30 -> 60 fps export."""
from pathlib import Path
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


def check(path):
    video = frames(path, 0, 91)
    source = frames(root / 'tests/media/test1.mp4', 5, 45)
    if len(video) != 90 or len(source) != 45:
        raise ValueError(f'Frame counts: {len(video)} output, {len(source)} input')
    for i, frame in enumerate(video):
        expected = source[i // 2]
        if distance(frame, expected) > 5:
            raise ValueError(f'Frame {i} differs from the expected test pattern')
        if i % 2 and distance(frame, video[i - 1]) > 0.5:
            raise ValueError(f'Frame {i} did not repeat the preceding picture')
        if i and not i % 2 and distance(frame, video[i - 1]) < 0.5:
            raise ValueError(f'Frame {i} did not advance')
    print('Verified all 90 frames including 45 pairs and six preview updates')


if __name__ == '__main__':
    result = subprocess.run([binary, '--selftest=tests/export-native.js'], cwd=root,
                            stdout=subprocess.PIPE, text=True, timeout=120)
    print(result.stdout)
    result.check_returncode()
    match = re.search(r'\[test\] output (.+\.mp4) seconds ', result.stdout)
    if not match or '[test] ALL OK' not in result.stdout:
        raise RuntimeError('Export self-test failed')
    check(Path(match.group(1)))
