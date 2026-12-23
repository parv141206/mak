// SPDX-License-Identifier: GPL-3.0-or-later
// Mak: "Keep Awake" tile in the Control Center (quick settings), like Caffeine/Amphetamine.
// Click toggles; the arrow opens durations. While on, the system can't idle, blank or
// suspend, and a small cup shows in the top bar. State survives shell restarts.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

const _uid = Math.floor(Math.random() * 10000000);
const REASON = 'mak keep awake';
const STATE = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'mak-keep-awake.json']);
const DURATIONS = [[0, 'Indefinitely'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [480, '8 hours']];

function fmtLeft(sec) {
    if (sec <= 0) return '';
    const m = Math.ceil(sec / 60);
    if (m < 60) return `${m} min left`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${r} min left` : `${h} h left`;
}

const CaffeineQuickToggle = GObject.registerClass(
    { GTypeName: `MakCaffeineQuickToggle_${_uid}` },
    class CaffeineQuickToggle extends QuickSettings.QuickMenuToggle {
        _init(indicator, iconOn, iconOff) {
            super._init({ title: 'Keep Awake', gicon: iconOff, toggleMode: false });
            this._indicator = indicator;
            this._iconOn = iconOn;
            this._iconOff = iconOff;
            this.menu.setHeader(iconOn, 'Keep Awake', 'No dimming, locking or sleep');
            this._items = [];
            for (const [min, label] of DURATIONS) {
                const item = new PopupMenu.PopupMenuItem(label);
                item.connect('activate', () => indicator.activate(min));
                this.menu.addMenuItem(item);
                this._items.push([min, item]);
            }
            this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            this._offItem = this.menu.addAction('Turn Off', () => indicator.deactivate());
            this.connect('clicked', () => (indicator.active ? indicator.deactivate() : indicator.activate(indicator.lastDuration)));
        }

        sync(active, duration, left) {
            this.checked = active;
            this.gicon = active ? this._iconOn : this._iconOff;
            this.subtitle = !active ? null : duration === 0 ? 'Indefinitely' : fmtLeft(left);
            for (const [min, item] of this._items)
                item.setOrnament(active && min === duration ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            this._offItem.visible = active;
        }
    });

export const CaffeineIndicator = GObject.registerClass(
    { GTypeName: `MakCaffeineIndicator_${_uid}` },
    class CaffeineIndicator extends QuickSettings.SystemIndicator {
        _init(extension) {
            super._init();
            this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
            const iconOn = Gio.icon_new_for_string(`${extension.path}/icons/caffeine-on-symbolic.svg`);
            const iconOff = Gio.icon_new_for_string(`${extension.path}/icons/caffeine-off-symbolic.svg`);

            this._panelIcon = this._addIndicator();
            this._panelIcon.gicon = iconOn;
            this._panelIcon.visible = false;

            this.active = false;
            this.duration = 0;
            this.lastDuration = Math.max(0, this._settings.get_int('caffeine-duration'));
            this._expireAt = 0;
            this._timerId = 0;

            this._toggle = new CaffeineQuickToggle(this, iconOn, iconOff);
            this.quickSettingsItems.push(this._toggle);
            this._sync();

            // Restore after a shell restart / extension reload.
            if (this._settings.get_boolean('caffeine-active'))
                this.activate(this.lastDuration, true);
        }

        // The inhibitor lives in a small gnome-session-inhibit process, recorded in a state
        // file, so it survives the lock screen (GNOME disables extensions while locked).
        _state() {
            try {
                const [, bytes] = GLib.file_get_contents(STATE);
                const st = JSON.parse(new TextDecoder().decode(bytes));
                const cmd = new TextDecoder().decode(GLib.file_get_contents(`/proc/${st.pid}/cmdline`)[1]);
                return cmd.includes('gnome-session-inhibit') && cmd.includes(REASON) ? st : null;
            } catch (_e) {
                return null;
            }
        }

        activate(minutes, restoring = false) {
            let st = this._state();
            if (restoring && !st) {          // the helper is gone (logout / crash): off
                this.deactivate();
                return;
            }
            if (restoring && st.expire && st.expire <= Date.now() / 1000) {
                this.deactivate();
                return;
            }
            if (!st) {
                try {
                    const proc = Gio.Subprocess.new(['gnome-session-inhibit', '--inhibit', 'idle', '--inhibit', 'suspend',
                        '--reason', REASON, '--inhibit-only'], Gio.SubprocessFlags.NONE);
                    st = { pid: Number(proc.get_identifier()) };
                } catch (e) {
                    console.warn('[Mak KeepAwake] could not start inhibitor:', e.message);
                    return;
                }
            }
            if (!restoring) st.expire = minutes > 0 ? Math.round(Date.now() / 1000) + minutes * 60 : 0;
            st.duration = restoring ? (st.duration ?? minutes) : minutes;
            GLib.file_set_contents(STATE, JSON.stringify(st));
            this.duration = st.duration;
            this.lastDuration = st.duration;
            this._expireAt = st.expire || 0;
            this.active = true;
            if (!restoring) {
                this._settings.set_int('caffeine-duration', st.duration);
                this._settings.set_boolean('caffeine-active', true);
            }
            this._startTimer();
            this._sync();
        }

        deactivate() {
            const st = this._state();
            if (st) {
                try { Gio.Subprocess.new(['kill', String(st.pid)], Gio.SubprocessFlags.NONE); } catch (_e) {}
            }
            try { GLib.unlink(STATE); } catch (_e) {}
            this.active = false;
            this._expireAt = 0;
            this._stopTimer();
            this._settings.set_boolean('caffeine-active', false);
            this._sync();
        }

        _left() {
            return this._expireAt ? Math.max(0, this._expireAt - Date.now() / 1000) : 0;
        }

        _startTimer() {
            this._stopTimer();
            this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
                if (this._expireAt && this._left() <= 0) {
                    this._timerId = 0;
                    this.deactivate();
                    return GLib.SOURCE_REMOVE;
                }
                this._sync();
                return GLib.SOURCE_CONTINUE;
            });
        }

        _stopTimer() {
            if (this._timerId) GLib.source_remove(this._timerId);
            this._timerId = 0;
        }

        _sync() {
            this._panelIcon.visible = this.active;
            this._toggle.sync(this.active, this.duration, this._left());
        }

        destroy() {
            // Leave the helper running: the extension is also torn down for the lock screen
            // and on reloads, and Keep Awake must hold through those. Turning the tile off
            // (or the session ending) is what stops it.
            this._stopTimer();
            this.quickSettingsItems.forEach(i => i.destroy());
            super.destroy();
        }
    });
