#!/bin/bash
# Build the compositor plugins for the installed Hyprland:
#   hyprglass  (liquid glass, GPL-3.0, github.com/hyprnux/hyprglass) + Quickintosh patches (GPL-3.0)
#   hyprbars   (title bars, BSD-3, github.com/hyprwm/hyprland-plugins) + mak "server-side only" patch
# usage: build.sh [output-dir]   (default: ~/.local/share/mak-hypr/plugins)
# Build trees live in ~/.cache/mak-hypr-build, never in the repo.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-$HOME/.local/share/mak-hypr/plugins}
WORK=${MAK_HYPR_BUILD:-$HOME/.cache/mak-hypr-build}
HYPRGLASS_REV=85b8a8ed8431d7b6f1ef8dad8ae0470d8ea7f291   # hyprglass v1.1.0, the release for Hyprland 0.57
PLUGINS_REV=v0.57.0
mkdir -p "$WORK" "$OUT"

have=$(pkg-config --modversion hyprland 2>/dev/null || true)
[ -n "$have" ] || { echo "build.sh: Hyprland headers not found (pacman -S hyprland provides them)" >&2; exit 1; }
case "$have" in 0.57.*) ;; *) echo "build.sh: warning: written for Hyprland 0.57, found $have" >&2 ;; esac

# A stale /usr/local/include/hyprland (from an old source install) shadows the packaged
# headers because GCC searches /usr/local/include first; point at the real ones.
hypr_inc=$(pkg-config --cflags-only-I hyprland | tr ' ' '\n' | sed -n 's/^-I\(.*\/hyprland\)$/\1/p' | head -1)
hypr_inc=${hypr_inc:-/usr/include/hyprland}
[ -f "$hypr_inc/src/version.h" ] || { echo "build.sh: Hyprland headers not found at $hypr_inc" >&2; exit 1; }
mkdir -p "$WORK/inc"; ln -sfn "$hypr_inc" "$WORK/inc/hyprland"
export CPLUS_INCLUDE_PATH="$WORK/inc${CPLUS_INCLUDE_PATH:+:$CPLUS_INCLUDE_PATH}"
jobs=$(nproc 2>/dev/null || echo 4)

fetch() { # dir url rev
    if [ ! -d "$1/.git" ]; then git clone -q "$2" "$1"; fi
    git -C "$1" fetch -q --tags origin 2>/dev/null || true
    git -C "$1" checkout -q --force "$3"
    git -C "$1" clean -qfdx
}

echo ":: hyprglass"
fetch "$WORK/hyprglass" https://github.com/hyprnux/hyprglass.git "$HYPRGLASS_REV"
(
    cd "$WORK/hyprglass"
    while read -r p; do
        [ -n "$p" ] || continue
        patch -p1 -s --no-backup-if-mismatch < "$HERE/patches/hyprglass/hyprglass-$p.patch"
    done < "$HERE/patches/hyprglass/series"
    sed -i -f "$HERE/patches/hyprglass/window-edge-aa.sed" src/Shaders.hpp
    grep -q 'float edgeHalfPx' src/Shaders.hpp
    sed -i 's/-std=c++23/-std=c++26/' Makefile
    make -j"$jobs" HYPRGLASS_VERSION="1.1.0-mak" \
        INCLUDES="-I$WORK/inc $(pkg-config --cflags hyprland pixman-1 libdrm)" >build.log 2>&1 \
        || { tail -30 build.log >&2; exit 1; }
    strip --strip-debug -o "$OUT/hyprglass.so.new" hyprglass.so
    mv -f "$OUT/hyprglass.so.new" "$OUT/hyprglass.so"
)

echo ":: hyprbars"
fetch "$WORK/hyprland-plugins" https://github.com/hyprwm/hyprland-plugins.git "$PLUGINS_REV"
(
    cd "$WORK/hyprland-plugins"
    patch -p1 -s --no-backup-if-mismatch < "$HERE/patches/hyprbars-ssd-only.patch"
    cd hyprbars
    make >build.log 2>&1 || { tail -30 build.log >&2; exit 1; }
    strip --strip-debug -o "$OUT/hyprbars.so.new" hyprbars.so
    mv -f "$OUT/hyprbars.so.new" "$OUT/hyprbars.so"
)
echo "$have" > "$OUT/.built-for"
echo ":: plugins built for Hyprland $have -> $OUT"
