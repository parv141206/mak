#!/usr/bin/env bash
# Install the mak login screen (SDDM theme "mak") and make it the active SDDM theme.
#
#   sudo bash scripts/install-login.sh
#
# What it does (safe to run again any time — it updates in place):
#   1. checks the theme in a headless greeter run (stops here, changing nothing, if it reports QML errors)
#   2. copies login/sddm/mak to /usr/share/sddm/themes/mak
#   3. creates /var/lib/mak-login owned by you (mode 755) for theme.conf.user + the wallpaper copy, and links
#      /usr/share/sddm/themes/mak/theme.conf.user to it — so `mak-login-sync` can restyle the login screen without root
#   4. installs mak-login-sync to /usr/local/bin and runs it as you (copies your current GNOME wallpaper)
#   5. checks the installed theme once more with your settings, then writes /etc/sddm.conf.d/zzz-mak.conf
#      ([Theme] Current=mak). If /etc/sddm.conf itself sets a theme (it wins over sddm.conf.d), that one line is
#      commented out, with a one-time backup at /etc/sddm.conf.mak-backup.
#
# Nothing else is touched: other themes (glyph, ...) and drop-ins stay. Undo with: sudo bash scripts/uninstall-login.sh
set -euo pipefail

say()  { printf '\033[1;34m::\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run with sudo:  sudo bash $0"
USER_NAME="${SUDO_USER:-}"
[[ -n "$USER_NAME" && "$USER_NAME" != root ]] || die "run it through sudo from your own account (SUDO_USER is not set)"
USER_HOME="$(getent passwd "$USER_NAME" | cut -d: -f6)"
USER_GROUP="$(id -gn "$USER_NAME")"
USER_UID="$(id -u "$USER_NAME")"
[[ -d "$USER_HOME" ]] || die "home directory of $USER_NAME not found"

REPO="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
SRC="$REPO/login/sddm/mak"
SYNC_SRC="$REPO/scripts/mak-login-sync"
THEMES=/usr/share/sddm/themes
DEST="$THEMES/mak"
STATE=/var/lib/mak-login
CONFD=/etc/sddm.conf.d
DROPIN="$CONFD/zzz-mak.conf"
MAINCONF=/etc/sddm.conf
MARK="# disabled by mak install-login.sh:"

# ---------------------------------------------------------------- preflight
GREETER="$(command -v sddm-greeter-qt6 || true)"
[[ -n "$GREETER" ]] || die "sddm-greeter-qt6 not found — install sddm (Qt 6 build)"
for f in Main.qml metadata.desktop theme.conf components/InputPill.qml assets/background.svg; do
    [[ -f "$SRC/$f" ]] || die "theme file missing: $SRC/$f"
done
grep -q '^QtVersion=6' "$SRC/metadata.desktop" || die "metadata.desktop must declare QtVersion=6"
[[ -f "$SYNC_SRC" ]] || die "missing $SYNC_SRC"
QML_DIR="$(dirname "$(dirname "$(readlink -f "$GREETER")")")/lib/qt6/qml"
[[ -d "$QML_DIR/QtQuick/Effects" ]] || [[ -d /usr/lib/qt6/qml/QtQuick/Effects ]] \
    || die "QtQuick.Effects is missing — install qt6-declarative"

# Run the greeter headless in test mode for a few seconds as the invoking user and look for QML errors.
# Prints the log on failure. Returns 0 when clean, 1 on errors, 2 when the check could not run.
check_theme() {
    local dir="$1" log rc
    command -v script >/dev/null 2>&1 && command -v timeout >/dev/null 2>&1 || return 2
    log="$(mktemp)"
    chmod 644 "$log"
    set +e
    runuser -u "$USER_NAME" -- env -i HOME="$USER_HOME" PATH=/usr/bin:/bin QT_QPA_PLATFORM=offscreen LANG="${LANG:-C.UTF-8}" \
        timeout 8 script -qec "$GREETER --test-mode --theme '$dir'" /dev/null >"$log" 2>&1
    rc=$?
    set -e
    if ! grep -q "Loading file:.*Main.qml" "$log"; then
        rm -f "$log"
        return 2
    fi
    if grep -qE "Fallback to embedded theme|Syntax error|is not a type|is not installed|unavailable|ReferenceError|TypeError|Cannot assign|Binding loop|Cannot open: file://$dir" "$log"; then
        echo "---- greeter log ----" >&2
        tr -d '\r' <"$log" | grep -vE '^Reading from|^$' >&2
        echo "---------------------" >&2
        rm -f "$log"
        return 1
    fi
    rm -f "$log"
    [[ $rc -eq 124 || $rc -eq 0 ]] && return 0
    return 2
}

# ---------------------------------------------------------------- 1. check the source theme in a staging copy
STAGE="$(mktemp -d "$THEMES/.mak-staging.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT
cp -a "$SRC/." "$STAGE/"
rm -f "$STAGE/theme.conf.user"
chown -R root:root "$STAGE"
chmod -R u=rwX,go=rX "$STAGE"

say "checking the theme (headless greeter run)"
set +e; check_theme "$STAGE"; rc=$?; set -e
case $rc in
    0) say "theme OK" ;;
    1) die "the theme reported QML errors — nothing was changed" ;;
    *) warn "could not run the headless check here (continuing with the file checks only)" ;;
esac

# ---------------------------------------------------------------- 2. install theme files
say "installing theme to $DEST"
if [[ -d "$DEST" ]]; then
    OLD="$(mktemp -d "$THEMES/.mak-old.XXXXXX")"
    mv "$DEST" "$OLD/mak"
    mv "$STAGE" "$DEST"
    rm -rf "$OLD"
else
    mv "$STAGE" "$DEST"
fi
trap - EXIT

# ---------------------------------------------------------------- 3. user-writable state dir
say "preparing $STATE (owned by $USER_NAME)"
install -d -m 755 -o "$USER_NAME" -g "$USER_GROUP" "$STATE"
chown "$USER_NAME:$USER_GROUP" "$STATE"
chmod 755 "$STATE"
if [[ ! -e "$STATE/theme.conf.user" ]]; then
    printf '# Generated by install-login.sh — run mak-login-sync to fill it from ~/.config/mak/login.conf\n[General]\n' \
        > "$STATE/theme.conf.user"
    chown "$USER_NAME:$USER_GROUP" "$STATE/theme.conf.user"
    chmod 644 "$STATE/theme.conf.user"
fi
ln -sfn "$STATE/theme.conf.user" "$DEST/theme.conf.user"

# ---------------------------------------------------------------- 4. mak-login-sync
install -m 755 "$SYNC_SRC" /usr/local/bin/mak-login-sync
say "applying your login settings + wallpaper (mak-login-sync as $USER_NAME)"
SYNC_ENV=(HOME="$USER_HOME" USER="$USER_NAME" LOGNAME="$USER_NAME" PATH=/usr/local/bin:/usr/bin:/bin)
if [[ -d "/run/user/$USER_UID" ]]; then
    SYNC_ENV+=(XDG_RUNTIME_DIR="/run/user/$USER_UID")
    [[ -S "/run/user/$USER_UID/bus" ]] && SYNC_ENV+=(DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$USER_UID/bus")
fi
if ! runuser -u "$USER_NAME" -- env -i "${SYNC_ENV[@]}" /usr/local/bin/mak-login-sync; then
    warn "mak-login-sync failed — the login screen uses the theme's default settings for now"
fi
chmod 644 "$STATE/theme.conf.user" 2>/dev/null || true

# ---------------------------------------------------------------- 5. check installed theme, then switch
say "checking the installed theme with your settings"
set +e; check_theme "$DEST"; rc=$?; set -e
case $rc in
    0) say "installed theme OK" ;;
    1) die "the installed theme reported errors with your settings — SDDM was NOT switched (fix ~/.config/mak/login.conf, run mak-login-sync, then run this again)" ;;
    *) warn "could not run the headless check (continuing)" ;;
esac

mkdir -p "$CONFD"
tmp="$(mktemp "$CONFD/.zzz-mak.XXXXXX")"
printf '# Written by mak install-login.sh — remove (or run uninstall-login.sh) to go back to the previous theme.\n[Theme]\nCurrent=mak\n' > "$tmp"
chmod 644 "$tmp"
mv -f "$tmp" "$DROPIN"
say "wrote $DROPIN"

# /etc/sddm.conf is read after sddm.conf.d and would override the drop-in: comment out its [Theme] Current= line.
if [[ -f "$MAINCONF" ]] && awk '
        /^[[:space:]]*\[/ { sec = $0; gsub(/[[:space:]]/, "", sec) }
        sec == "[Theme]" && /^[[:space:]]*Current[[:space:]]*=/ { found = 1 }
        END { exit !found }' "$MAINCONF"; then
    [[ -e "$MAINCONF.mak-backup" ]] || cp -a "$MAINCONF" "$MAINCONF.mak-backup"
    tmp="$(mktemp /etc/.sddm.conf.XXXXXX)"
    awk -v mark="$MARK" '
        /^[[:space:]]*\[/ { sec = $0; gsub(/[[:space:]]/, "", sec) }
        sec == "[Theme]" && /^[[:space:]]*Current[[:space:]]*=/ { print mark " " $0; next }
        { print }' "$MAINCONF" > "$tmp"
    chmod --reference="$MAINCONF" "$tmp"
    chown --reference="$MAINCONF" "$tmp"
    mv -f "$tmp" "$MAINCONF"
    say "commented out the theme line in $MAINCONF (backup: $MAINCONF.mak-backup)"
fi

cat <<EOF

Done. The mak login screen is active from the next time SDDM starts (log out, or reboot).

  Preview now (in a window):   sddm-greeter-qt6 --test-mode --theme $DEST
  Change settings:             edit ~/.config/mak/login.conf, then run: mak-login-sync
  Go back to the old theme:    sudo bash $REPO/scripts/uninstall-login.sh
EOF
