#!/bin/bash
# Remove the mak Hyprland session. As root it only removes the login entry.
set -eu
if [ "$(id -u)" = 0 ]; then
    rm -f /usr/share/wayland-sessions/mak-hyprland.desktop
    echo ":: removed /usr/share/wayland-sessions/mak-hyprland.desktop"
    exit 0
fi
DEST=${MAK_HYPR_DIR:-$HOME/.local/share/mak-hypr}
[ "$(readlink "$HOME/.local/bin/mak-hyprland" 2>/dev/null)" = "$DEST/bin/mak-hyprland" ] && rm -f "$HOME/.local/bin/mak-hyprland"
rm -rf "$DEST"
echo ":: removed $DEST and ~/.local/bin/mak-hyprland"
echo "   (build cache: rm -rf ~/.cache/mak-hypr-build)"
if [ -f /usr/share/wayland-sessions/mak-hyprland.desktop ]; then
    echo "   login entry still present; remove it with: sudo bash $(cd "$(dirname "$0")" && pwd)/uninstall.sh"
fi
