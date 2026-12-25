#!/usr/bin/env bash
# Install the mak shell extension together with the design engine (Tahoe / Golden Gate).
#
#   scripts/install-design.sh            install for the current user
#   scripts/install-design.sh --remove   remove the autostart entry and restore any session backup
#
# Respects XDG_CONFIG_HOME / XDG_DATA_HOME, so it can be pointed at a test sandbox.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}"
EXT="$DATA/gnome-shell/extensions/mak@local"
AUTOSTART="$CONF/autostart/mak-design.desktop"

if [[ "${1:-}" == "--remove" ]]; then
    rm -f "$AUTOSTART"
    PYTHONPATH="$EXT/design" python3 -m makdesign restore || true
    echo "mak design engine removed from autostart"
    exit 0
fi

mkdir -p "$EXT" "$CONF/autostart"
rsync -a --delete --exclude 'schemas/gschemas.compiled' --exclude '/design/' \
    "$DIR/mak-extension/" "$EXT/"
glib-compile-schemas --strict "$EXT/schemas"
# The settings app reads the repo copy first when run from the checkout: keep it compiled too.
glib-compile-schemas "$DIR/mak-extension/schemas" 2>/dev/null || true
# The settings app and gsettings read the global user schema dir: keep that copy in step too.
mkdir -p "$DATA/glib-2.0/schemas"
cp "$EXT/schemas/org.gnome.shell.extensions.mak.gschema.xml" "$DATA/glib-2.0/schemas/"
glib-compile-schemas "$DATA/glib-2.0/schemas"

# Lock screen (mak-lock@local): GNOME's own ScreenShield + a macOS unlock dialog.
LOCKEXT="$DATA/gnome-shell/extensions/mak-lock@local"
mkdir -p "$LOCKEXT"
rsync -a --delete --exclude 'schemas/gschemas.compiled' "$DIR/mak-lock/" "$LOCKEXT/"
glib-compile-schemas --strict "$LOCKEXT/schemas"
cp "$LOCKEXT/schemas/org.gnome.shell.extensions.mak-lock.gschema.xml" "$DATA/glib-2.0/schemas/"
glib-compile-schemas "$DATA/glib-2.0/schemas"
if command -v gnome-extensions >/dev/null; then
    gnome-extensions enable mak-lock@local 2>/dev/null || python3 - <<'PY' || true
import subprocess, ast
cur = ast.literal_eval(subprocess.run(["gsettings", "get", "org.gnome.shell", "enabled-extensions"],
                                      capture_output=True, text=True).stdout.strip().replace("@as ", "") or "[]")
if "mak-lock@local" not in cur:
    subprocess.run(["gsettings", "set", "org.gnome.shell", "enabled-extensions", str(cur + ["mak-lock@local"])])
PY
fi

# The design engine ships inside the extension so the two always match.
mkdir -p "$EXT/design"
rsync -a --delete --exclude '__pycache__' "$DIR/mak-design/makdesign" "$DIR/mak-design/tokens" "$EXT/design/"

cat > "$AUTOSTART" <<EOF
[Desktop Entry]
Type=Application
Name=mak design engine
Comment=Applies the Tahoe / Golden Gate design to GTK, libadwaita and the shell for this GNOME session; restores the previous look at logout
Exec=env PYTHONPATH=$EXT/design python3 -m makdesign session
OnlyShowIn=GNOME;
X-GNOME-AutoRestart=false
NoDisplay=true
EOF

echo "installed: $EXT (+ design engine), autostart: $AUTOSTART"
