#!/bin/bash
# Linux integration test. Pass an optional video file of at least 3 seconds.
# Requires Xvfb, xauth, DBus, ffprobe and the release build.
set -eu
repo=$(cd "$(dirname "$0")/../.." && pwd)
binary="$repo/rust/app/target/release/current"
footage="${1:-$repo/tests/media/test1.mp4}"
test -x "$binary"
test -f "$footage"
dir=$(mktemp -d "${TMPDIR:-/tmp}/current-recovery.XXXXXX")
install -d "$dir/work/tests/media" "$dir/work/tests/out" "$dir/profile/config" "$dir/profile/run"
chmod 700 "$dir/profile/run"
cp -r "$repo/src" "$repo/mcp" "$dir/work/"
cp "$repo"/tests/recovery-{save,reopen}.js "$dir/work/tests/"
cp "$footage" "$dir/work/tests/media/recovery-footage.mp4"
touch "$dir/work/tests/out/recovery-crash-mode"
printf 'Recovery test files and logs in %s\n' "$dir"
unit="current-recovery-${dir##*.}"
launch() {
  systemd-run --user --unit="$1" --wait --pipe --collect \
    -p MemoryMax=2600M -p MemorySwapMax=0 -p CPUQuota=220% -p TasksMax=320 -p RuntimeMaxSec=90 \
    --working-directory="$dir/work" /usr/bin/env -u WAYLAND_DISPLAY -u DISPLAY -u XAUTHORITY \
    -u WAYLAND_SOCKET -u DBUS_SESSION_BUS_ADDRESS \
    HOME="$dir/profile" XDG_CONFIG_HOME="$dir/profile/config" XDG_CACHE_HOME="$dir/profile/cache" \
    XDG_DATA_HOME="$dir/profile/data" XDG_RUNTIME_DIR="$dir/profile/run" XDG_SESSION_TYPE=x11 \
    GDK_BACKEND=x11 PATH="$PATH" CURRENT_ROOT="$dir/work" CURRENT_ASSISTANT_SOCKET="$dir/work/tests/out/assistant.sock" \
    LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=2 VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json \
    PULSE_SERVER=unix:$dir/profile/no-audio xvfb-run -a -s '-screen 0 1680x1050x24 -nolisten tcp' \
    dbus-run-session -- nice -n 10 "$binary" --selftest="tests/$2.js" >"$dir/$2.log" 2>&1
}
launch "$unit" recovery-save &
runner=$!
cleanup() {
  if kill -0 "$runner" 2>/dev/null; then
    systemctl --user kill --signal=SIGKILL --kill-whom=all "$unit.service" 2>/dev/null || true
  fi
}
trap cleanup EXIT
for _ in $(seq 1 240); do
  if [[ -s "$dir/work/tests/out/recovery-ready.json" ]]; then break; fi
  if ! kill -0 "$runner" 2>/dev/null; then break; fi
  sleep .25
done
rg '\[test\]|SyntaxError|SELFTEST LOAD' "$dir/recovery-save.log" || true
test -s "$dir/work/tests/out/recovery-ready.json"
systemctl --user kill --signal=SIGKILL --kill-whom=all "$unit.service"
rc=0
wait "$runner" || rc=$?
test "$rc" -ne 0
launch "$unit-reopen" recovery-reopen
rg '\[test\]|SyntaxError|SELFTEST LOAD' "$dir/recovery-reopen.log"
rg -q '\[test\] ALL OK' "$dir/recovery-reopen.log"
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of compact "$dir/work/tests/out/recovery-export.mp4"
