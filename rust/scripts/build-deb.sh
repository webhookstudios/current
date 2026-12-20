#!/bin/sh
# Builds dist/current_<version>_amd64.deb for the Ubuntu version used to compile Current.
#   /usr/lib/current/current          the program
#   /usr/lib/current/resources/src    the editor page (the program finds it next to itself)
#   /usr/bin/current                  launcher symlink
#   /usr/share/applications, icons, mime   apps-menu entry, icon, .splice file type
# ffmpeg and whisper-cli come from Ubuntu's archive (Depends: ffmpeg, Recommends: whisper.cpp), see ADR-016.
# CURRENT_DEB_VERSION overrides the version (for example 2.0.0~test1). Needs dpkg-deb and a release build.
set -e

APP_ID=io.github.webhookstudios.Current
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VERSION="${CURRENT_DEB_VERSION:-$(sed -n 's/^version = "\(.*\)"/\1/p' "$ROOT/rust/app/Cargo.toml" | head -1)}"
BIN="$ROOT/rust/app/target/release/current"
[ -x "$BIN" ] || (cd "$ROOT/rust/app" && cargo build --release)
LIBC_VERSION="$(readelf --wide --version-info "$BIN" | sed -n 's/.*Name: GLIBC_\([0-9.]*\) .*/\1/p' | sort -V | tail -n 1)"
if [ -z "$LIBC_VERSION" ]; then
    echo 'Could not determine the minimum glibc version from the Current binary.' >&2
    exit 1
fi
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

LIB="$STAGE/usr/lib/current"
install -d "$LIB/resources" "$STAGE/DEBIAN" "$STAGE/usr/bin" "$STAGE/usr/share/applications" \
    "$STAGE/usr/share/icons/hicolor/scalable/apps" "$STAGE/usr/share/icons/hicolor/256x256/apps" \
    "$STAGE/usr/share/mime/packages" "$STAGE/usr/share/doc/current"

install -m 755 "$BIN" "$LIB/current"
cp -r "$ROOT/src" "$LIB/resources/src"
ln -s ../lib/current/current "$STAGE/usr/bin/current"
install -m 644 "$ROOT/data/$APP_ID.svg" "$STAGE/usr/share/icons/hicolor/scalable/apps/"
install -m 644 "$ROOT/data/$APP_ID.png" "$STAGE/usr/share/icons/hicolor/256x256/apps/"
install -m 644 "$ROOT/data/current-mime.xml" "$STAGE/usr/share/mime/packages/current.xml"
sed -e 's|@EXEC@|current|' -e "s|@ICON@|$APP_ID|" "$ROOT/data/$APP_ID.desktop.in" > "$STAGE/usr/share/applications/$APP_ID.desktop"
chmod 644 "$STAGE/usr/share/applications/$APP_ID.desktop"

cat > "$STAGE/usr/share/doc/current/copyright" <<EOT
Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: Current
Source: https://github.com/webhookstudios/current

Files: *
Copyright: $(date +%Y) webhookstudios
License: GPL-2+
 On Debian systems, the full text of the GNU General Public License
 version 2 can be found in /usr/share/common-licenses/GPL-2.

Files: usr/lib/current/resources/src/fonts/*
License: OFL-1.1
 Fonts from Google Fonts via Fontsource, under the SIL Open Font License 1.1.

Files: usr/lib/current/resources/src/css/sedge/fonts/*
Copyright: 2023 The Young Serif Project Authors; 2015 The Public Sans Project Authors
License: OFL-1.1
 The full license texts are in the same folder.

Files: usr/lib/current/resources/src/img/scenes/*.jpg usr/lib/current/resources/src/img/scenes/expanded/*.jpg usr/lib/current/resources/src/img/previews/*.jpg
License: CC0-1.0
 The source pages are listed in SOURCES.md in each folder.
 https://creativecommons.org/publicdomain/zero/1.0/

Files: usr/lib/current/current
License: MIT and Apache-2.0 and others
 The program is built from Rust crates (Tauri, ureq, serde, keyring and their dependencies), each
 under its own license, mostly MIT and Apache-2.0. The list is in Cargo.lock in the source. It shows
 pages with WebKitGTK and plays and exports media with the system's GStreamer and ffmpeg.
EOT
chmod 644 "$STAGE/usr/share/doc/current/copyright"

cat > "$STAGE/DEBIAN/postinst" <<'EOT'
#!/bin/sh
set -e
if [ "$1" = configure ]; then
    update-mime-database /usr/share/mime >/dev/null 2>&1 || true
    update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi
EOT
cat > "$STAGE/DEBIAN/postrm" <<'EOT'
#!/bin/sh
set -e
if [ "$1" = remove ] || [ "$1" = purge ]; then
    update-mime-database /usr/share/mime >/dev/null 2>&1 || true
fi
EOT
chmod 755 "$STAGE/DEBIAN/postinst" "$STAGE/DEBIAN/postrm"

# Replaces/Breaks take over from the Electron build of Current (same package name) and from splice.
cat > "$STAGE/DEBIAN/control" <<EOT
Package: current
Version: $VERSION
Architecture: amd64
Maintainer: webhookstudios <354619278+webhookstudios@users.noreply.github.com>
Installed-Size: $(du -sk "$STAGE/usr" | cut -f1)
Depends: libc6 (>= $LIBC_VERSION), libwebkit2gtk-4.1-0, libgtk-3-0t64 | libgtk-3-0, libsoup-3.0-0, ffmpeg, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, gstreamer1.0-libav
Recommends: whisper.cpp, xdg-desktop-portal-gnome, gnome-keyring | kwalletd6
Suggests: ollama
Replaces: splice (<< 2~)
Breaks: splice (<< 2~)
Section: video
Priority: optional
Homepage: https://github.com/webhookstudios/current
Description: Template-rich video editor
 Current is a video editor with a library of built-in templates: animated
 titles and lower thirds, transitions, video effects, color filters,
 stickers, backgrounds, sound effects and music. It layers clips on
 multiple tracks with chroma key (green and blue screen), picture in
 picture and blend modes, and cleans up audio with noise removal, voice
 presets, equalizer, fades and normalization. Export uses ffmpeg
 (MP4, MOV, WebM, MP3). An optional Assistant edits for you, with Claude
 or with a model on your own computer.
EOT

find "$STAGE" -type d -exec chmod 755 {} +
mkdir -p "$ROOT/dist"
dpkg-deb --root-owner-group -Zxz --build "$STAGE" "$ROOT/dist/current_${VERSION}_amd64.deb"
