#!/usr/bin/env bash
# Switch SDDM back from the mak login screen to the theme you had before (e.g. glyph).
#
#   sudo bash scripts/uninstall-login.sh           deactivate (theme files and settings stay, re-install any time)
#   sudo bash scripts/uninstall-login.sh --purge   also delete /usr/share/sddm/themes/mak, /var/lib/mak-login and
#                                                  /usr/local/bin/mak-login-sync (~/.config/mak/login.conf is kept)
set -euo pipefail

say()  { printf '\033[1;34m::\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run with sudo:  sudo bash $0"
PURGE=0
case "${1:-}" in
    --purge) PURGE=1 ;;
    "") ;;
    *) die "unknown option: $1" ;;
esac

DROPIN=/etc/sddm.conf.d/zzz-mak.conf
MAINCONF=/etc/sddm.conf
MARK="# disabled by mak install-login.sh:"

if [[ -e "$DROPIN" ]]; then
    rm -f "$DROPIN"
    say "removed $DROPIN"
else
    say "$DROPIN was not present"
fi

# restore the [Theme] Current= line the installer commented out in /etc/sddm.conf
if [[ -f "$MAINCONF" ]] && grep -qF "$MARK" "$MAINCONF"; then
    tmp="$(mktemp /etc/.sddm.conf.XXXXXX)"
    awk -v mark="$MARK " 'index($0, mark) == 1 { print substr($0, length(mark) + 1); next } { print }' "$MAINCONF" > "$tmp"
    chmod --reference="$MAINCONF" "$tmp"
    chown --reference="$MAINCONF" "$tmp"
    mv -f "$tmp" "$MAINCONF"
    say "restored the theme line in $MAINCONF"
fi

if (( PURGE )); then
    rm -rf /usr/share/sddm/themes/mak /var/lib/mak-login
    rm -f /usr/local/bin/mak-login-sync
    say "deleted the mak theme, /var/lib/mak-login and mak-login-sync"
fi

current="$(cat /etc/sddm.conf.d/*.conf "$MAINCONF" 2>/dev/null | awk -F= '/^[[:space:]]*Current[[:space:]]*=/ { v = $2 } END { gsub(/[[:space:]]/, "", v); print v }')"
say "SDDM theme from the next start: ${current:-SDDM default}"
