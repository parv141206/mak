#!/bin/bash
# Install the mak Hyprland session for the current user (no root needed):
#   ~/.local/share/mak-hypr/{compositor,bin,plugins,shell}   and   ~/.local/bin/mak-hyprland
# The login-screen entry needs root once:  sudo bash hypr/install.sh --session
# Nothing here touches ~/.config/hypr, GNOME or the GNOME mak extension.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)

session_entry() { # $1 = user home
    local launcher="$1/.local/bin/mak-hyprland"
    sed "s|@LAUNCHER@|$launcher|" "$HERE/session/mak-hyprland.desktop" > /usr/share/wayland-sessions/mak-hyprland.desktop
    chmod 644 /usr/share/wayland-sessions/mak-hyprland.desktop
    echo ":: installed /usr/share/wayland-sessions/mak-hyprland.desktop (Exec=$launcher)"
}

if [ "$(id -u)" = 0 ]; then
    # Root only installs the session entry, for the user who ran sudo.
    user=${SUDO_USER:-}
    [ -n "$user" ] && [ "$user" != root ] || { echo "run as: sudo bash $0 --session (from your user account)" >&2; exit 1; }
    home=$(getent passwd "$user" | cut -d: -f6)
    [ -x "$home/.local/bin/mak-hyprland" ] || echo "note: run 'bash $0' as $user too (installs the per-user files)" >&2
    session_entry "$home"
    exit 0
fi

DEST=${MAK_HYPR_DIR:-$HOME/.local/share/mak-hypr}
mkdir -p "$DEST"/{compositor,bin,plugins} "$HOME/.local/bin"

echo ":: compositor config -> $DEST/compositor"
install -m644 "$HERE"/compositor/*.lua "$HERE"/compositor/*.conf "$DEST/compositor/"

echo ":: helpers -> $DEST/bin"
for f in "$HERE"/bin/*; do install -m755 "$f" "$DEST/bin/"; done
ln -sfn "$DEST/bin/mak-hyprland" "$HOME/.local/bin/mak-hyprland"

if [ -d "$HERE/shell" ] && [ -f "$HERE/shell/shell.qml" ]; then
    echo ":: shell -> $DEST/shell"
    mkdir -p "$DEST/shell"
    if command -v rsync >/dev/null; then rsync -a --delete "$HERE/shell/" "$DEST/shell/"
    else rm -rf "$DEST/shell"; cp -a "$HERE/shell" "$DEST/shell"; fi
fi

want=$(pkg-config --modversion hyprland 2>/dev/null || Hyprland --version 2>/dev/null | awk 'NR==1{print $2}')
built=$(cat "$DEST/plugins/.built-for" 2>/dev/null || true)
if [ ! -f "$DEST/plugins/hyprglass.so" ] || [ ! -f "$DEST/plugins/hyprbars.so" ] || [ "$built" != "$want" ] || [ "${1:-}" = "--rebuild" ]; then
    echo ":: building plugins (hyprglass, hyprbars) for Hyprland $want"
    if ! bash "$HERE/plugins/build.sh" "$DEST/plugins"; then
        echo "warning: plugin build failed: the session still works, without glass/title bars" >&2
    fi
else
    echo ":: plugins up to date (Hyprland $built)"
fi

echo
echo "Done. Per-user files are in $DEST."
if [ -f /usr/share/wayland-sessions/mak-hyprland.desktop ]; then
    echo "The 'Mak (Hyprland)' login entry is already installed."
else
    echo "One root step adds 'Mak (Hyprland)' to the login screen's session list:"
    echo "    sudo bash $HERE/install.sh --session"
fi
echo "Then log out, pick 'Mak (Hyprland)' on the login screen. GNOME stays as it was."
echo "Logs: ~/.local/state/mak-hypr/hyprland.log, \$XDG_RUNTIME_DIR/mak-hypr-*.log"
