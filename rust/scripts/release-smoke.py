"""Run Current's native editor and verify the editing and MP4 export workflows."""
import argparse
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
CASES = ("release-fixture", "everyday-editing", "export-projects", "transition-categories")


def prepare(work, audit):
    for folder in ("src", "mcp"):
        shutil.copytree(ROOT / folder, work / folder)
    tests = work / "tests"
    out = tests / "out"
    out.mkdir(parents=True)
    for case in CASES:
        shutil.copyfile(ROOT / "tests" / f"{case}.js", tests / f"{case}.js")
    photo = out / "smoke-photo.jpg"
    shutil.copyfile(ROOT / "src/img/previews/coast.jpg", photo)
    dimensions = audit["probe"](photo, "-select_streams", "v:0", "-show_entries", "stream=width,height")["streams"][0]
    (out / "release-fixture.json").write_text(json.dumps({
        "photoWidth": dimensions["width"], "photoHeight": dimensions["height"],
    }), encoding="utf-8")
    ffmpeg = [audit["FFMPEG"], "-v", "error", "-y", "-threads", "2", "-f", "lavfi", "-i"]
    subprocess.run([*ffmpeg, "testsrc2=s=320x180:r=30:d=5", "-c:v", "libx264", "-threads", "2",
                    "-pix_fmt", "yuv420p", str(out / "smoke-video.mp4")], check=True)
    subprocess.run([*ffmpeg, "sine=f=440:r=48000:d=51", "-af", "volume=0.55",
                    str(out / "smoke-music.wav")], check=True)
    audit["prepare"](out)
    # A separate entry point records the JS result even on Windows GUI binaries
    # when the process stdout is unavailable.
    (tests / "runner.js").write_text("""
const here = new URL('out/result.json', import.meta.url);
const path = decodeURIComponent(here.pathname).replace(/^\\/([A-Za-z]:\\/)/, '$1');
const scenario = await window.native.readText(path.replace('result.json', 'scenario.txt'));
const done = window.native.selftestDone.bind(window.native);
const logs = [];
for (const level of ['log', 'error', 'warn']) {
  const write = console[level].bind(console);
  console[level] = (...args) => { logs.push(args.map(String).join(' ')); write(...args); };
}
window.native.selftestDone = async (code) => {
  await window.native.writeText(path, JSON.stringify({ code, logs }));
  return done(code);
};
try { await import('./' + scenario.trim() + '.js'); }
catch (error) { console.error('[test] FAILED', error.message, error.stack); await window.native.selftestDone(1); }
""", encoding="utf-8")
    return out


def run_suite(binary, work, out, report):
    env = {**os.environ, "CURRENT_ROOT": str(work), "CURRENT_ASSISTANT_SOCKET": str(work / "assistant.sock")}
    if sys.platform.startswith("linux"):
        for name in ("CONFIG", "CACHE", "DATA", "RUNTIME"):
            path = work / "profile" / name.lower()
            path.mkdir(parents=True, mode=0o700)
            env[f"XDG_{name}_HOME" if name != "RUNTIME" else "XDG_RUNTIME_DIR"] = str(path)
    runner = [str(binary), f"--selftest={work / 'tests/runner.js'}"]
    if sys.platform.startswith("linux"):
        env.update(GDK_BACKEND="x11", LIBGL_ALWAYS_SOFTWARE="1", LP_NUM_THREADS="2")
        env.pop("WAYLAND_DISPLAY", None)
        if not env.get("DISPLAY"):
            runner = ["xvfb-run", "-a", "-s", "-screen 0 1680x1050x24 -nolisten tcp", *runner]
    for case in CASES:
        (out / "result.json").unlink(missing_ok=True)
        (out / "scenario.txt").write_text(case, encoding="utf-8")
        print(f"Running {case}", flush=True)
        with (report / f"{case}.log").open("wb") as log:
            result = subprocess.run(runner, cwd=work, env=env, stdout=log, stderr=subprocess.STDOUT, timeout=240)
        result_path = out / "result.json"
        marker = json.loads(result_path.read_text(encoding="utf-8")) if result_path.exists() else {}
        logs = marker.get("logs", [])
        if logs:
            (report / f"{case}-page.log").write_text("\n".join(logs) + "\n", encoding="utf-8")
        if result.returncode or marker.get("code") != 0 or not any("[test] ALL OK" in line for line in logs):
            print((report / f"{case}.log").read_text(encoding="utf-8", errors="replace")[-10000:])
            print("\n".join(logs[-35:]))
            raise RuntimeError(f"{case} failed or exited without completing the requested checks")
        print(next(line for line in reversed(logs) if "[test] ALL OK" in line), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--report", type=Path, default=ROOT / "tests/out/release-smoke")
    args = parser.parse_args()
    binary, report = args.binary.resolve(strict=True), args.report.resolve()
    report.mkdir(parents=True, exist_ok=True)
    audit = runpy.run_path(str(ROOT / "tests/check-export-projects.py"))
    with tempfile.TemporaryDirectory(prefix="current-release-") as temp:
        work = Path(temp).resolve()
        out = prepare(work, audit)
        try:
            run_suite(binary, work, out, report)
            everyday = audit["probe"](out / "everyday-editing.mp4", "-show_entries",
                                     "stream=codec_name,width,height,duration,nb_frames")["streams"]
            video, audio = everyday
            assert (video["codec_name"], video["width"], video["height"], int(video["nb_frames"])) == ("h264", 640, 360, 108), everyday
            assert audio["codec_name"] == "aac" and abs(float(audio["duration"]) - 9) < 0.002, everyday
            if audit["audit"](out):
                raise RuntimeError("Encoded frame or audio timing audit failed")
        finally:
            for file in ("everyday-editing.mp4", "audit-portrait.mp4", "audit-long.mp4", "transition-categories.mp4"):
                if (out / file).exists():
                    shutil.copyfile(out / file, report / file)
    print("Release smoke tests passed", flush=True)


if __name__ == "__main__":
    main()
