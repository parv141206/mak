// Mak Lock Screen
//
// GNOME Shell only creates its lock screen (ScreenShield) when GDM is the
// display manager.  Under SDDM there is no lock at all: Super+L, suspend and
// `loginctl lock-session` do nothing.  This extension brings GNOME's own
// ScreenShield back (so session-mode switching, modal grabs, logind
// Lock/Unlock, idle fade, suspend inhibitor and the org.gnome.ScreenSaver
// D-Bus API all behave exactly like stock GNOME) and gives it a macOS-style
// unlock dialog that checks the password with PAM instead of GDM.
//
// Safety rules followed throughout:
//  * the shield is created once per shell process and never torn down while
//    locked; disabling the extension only stops *new* locks;
//  * every unlock path goes through ScreenShield.deactivate();
//  * `loginctl unlock-session` (from a TTY) always unlocks, as in stock GNOME.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import GnomeDesktop from 'gi://GnomeDesktop';
import Shell from 'gi://Shell';
import St from 'gi://St';
import AccountsService from 'gi://AccountsService';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as ScreenShield from 'resource:///org/gnome/shell/ui/screenShield.js';
import * as ShellEntry from 'resource:///org/gnome/shell/ui/shellEntry.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {formatDateWithCFormatString} from 'resource:///org/gnome/shell/misc/dateUtils.js';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

const AUTH_TIMEOUT_S = 30;
const PROMPT_IDLE_S = 30;
const FADE_MS = 220;

// ---------------------------------------------------------------- auth

function pamAuthenticate(helper, service, password, cancellable) {
    return new Promise(resolve => {
        let proc;
        try {
            proc = Gio.Subprocess.new(
                ['/usr/bin/python3', '-I', helper, service],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE |
                Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            logError(e, '[mak-lock] cannot start PAM helper');
            resolve({ok: false, error: true, text: 'Authentication helper missing'});
            return;
        }
        const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, AUTH_TIMEOUT_S, () => {
            proc.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        const cancelId = cancellable.connect(() => proc.force_exit());
        proc.communicate_utf8_async(`${password}\n`, null, (p, res) => {
            GLib.source_remove(timer);
            cancellable.disconnect(cancelId);
            let out = '';
            try {
                [, out] = p.communicate_utf8_finish(res);
            } catch {}
            const code = p.get_if_exited() ? p.get_exit_status() : -1;
            resolve({ok: code === 0, error: code !== 0 && code !== 1, text: (out || '').trim()});
        });
    });
}

// ---------------------------------------------------------------- dialog

const MakUnlockDialog = GObject.registerClass({
    Signals: {'failed': {}, 'wake-up-screen': {}},
}, class MakUnlockDialog extends St.Widget {
    _init(parentActor, ext, shield) {
        super._init({
            style_class: 'mak-lock',
            visible: false,
            reactive: true,
            can_focus: true,
        });
        parentActor.add_child(this);

        this._ext = ext;
        this._shield = shield;
        this._s = ext.getSettings();
        this._isModal = false;
        this._busy = false;
        this._verified = false;
        this._promptShown = false;
        this._failures = 0;
        this._cancellable = new Gio.Cancellable();
        this.allowCancel = false;

        // backgrounds
        this._bgGroup = new Clutter.Actor();
        this.add_child(this._bgGroup);
        this._bgManagers = [];
        this._updateBackgrounds();
        Main.layoutManager.connectObject('monitors-changed',
            () => this._updateBackgrounds(), this);

        // content on the primary monitor
        this._main = new St.Widget({layout_manager: new Clutter.BinLayout()});
        this._main.add_constraint(new Layout.MonitorConstraint({primary: true}));
        this.add_child(this._main);

        this._buildClock();
        this._buildUser();

        // input
        this._keys = new Clutter.KeyController();
        this._keys.connect('key-press', () => this._onKeyPress());
        this.add_action(this._keys);
        const click = new Clutter.ClickGesture();
        click.connect('recognize', () => this._showPrompt(true));
        this.add_action(click);

        this._idleMonitor = global.backend.get_core_idle_monitor();
        this._promptIdleId = this._idleMonitor.add_idle_watch(PROMPT_IDLE_S * 1000,
            () => this._onPromptIdle());

        this._s.connectObject('changed', () => this._applyStyle(), this);
        this._applyStyle();
        this._setPromptVisible(this._s.get_boolean('prompt-always'), false);

        this.connect('destroy', () => this._onDestroy());
    }

    // ---- building blocks

    _buildClock() {
        this._clockBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mak-lock-clock',
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            y_expand: true,
        });
        this._date = new St.Label({style_class: 'mak-lock-date', x_align: Clutter.ActorAlign.CENTER});
        this._time = new St.Label({style_class: 'mak-lock-time', x_align: Clutter.ActorAlign.CENTER});
        this._message = new St.Label({style_class: 'mak-lock-message', x_align: Clutter.ActorAlign.CENTER});
        this._message.clutter_text.line_wrap = true;
        this._notif = new St.Label({style_class: 'mak-lock-notifications', x_align: Clutter.ActorAlign.CENTER, visible: false});
        for (const a of [this._date, this._time, this._message, this._notif])
            this._clockBox.add_child(a);
        this._main.add_child(this._clockBox);

        this._wallClock = new GnomeDesktop.WallClock({time_only: true});
        this._wallClock.connect('notify::clock', () => this._updateClock());

        this._notifCount = 0;
        try {
            Main.messageTray.connectObject('source-added', (_t, source) => {
                source.connectObject('notification-added', () => {
                    this._notifCount++;
                    this._updateNotifications();
                }, this);
            }, this);
            for (const source of Main.messageTray.getSources?.() ?? []) {
                source.connectObject('notification-added', () => {
                    this._notifCount++;
                    this._updateNotifications();
                }, this);
            }
        } catch (e) {
            logError(e, '[mak-lock] notifications');
        }
    }

    _buildUser() {
        this._userBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mak-lock-user',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.END,
            x_expand: true,
            y_expand: true,
        });

        this._user = AccountsService.UserManager.get_default().get_user(GLib.get_user_name());
        this._avatar = new St.Bin({
            style_class: 'mak-lock-avatar',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._name = new St.Label({style_class: 'mak-lock-name', x_align: Clutter.ActorAlign.CENTER});
        this._user.connectObject('notify::is-loaded', () => this._updateUser(),
            'changed', () => this._updateUser(), this);

        this._entry = new St.Entry({
            style_class: 'mak-lock-entry',
            can_focus: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._entry.clutter_text.set_password_char('\u25cf');
        this._goIcon = new St.Icon({icon_name: 'go-next-symbolic', style_class: 'mak-lock-go'});
        this._entry.set_secondary_icon(this._goIcon);
        this._goIcon.opacity = 0;
        this._entry.connect('secondary-icon-clicked', () => this._authenticate());
        this._entry.clutter_text.connect('activate', () => this._authenticate());
        this._entry.clutter_text.connect('text-changed', () => {
            this._goIcon.ease({opacity: this._entry.text ? 255 : 0, duration: 120});
            if (this._entry.text)
                this._setStatus('');
        });
        ShellEntry.addContextMenu(this._entry, {actionMode: Shell.ActionMode.NONE});

        this._caps = new ShellEntry.CapsLockWarning({x_align: Clutter.ActorAlign.CENTER});
        this._caps.add_style_class_name('mak-lock-caps');
        this._status = new St.Label({style_class: 'mak-lock-status', x_align: Clutter.ActorAlign.CENTER, opacity: 0});
        this._hint = new St.Label({style_class: 'mak-lock-hint', x_align: Clutter.ActorAlign.CENTER,
            text: 'Click or press a key to unlock'});

        for (const a of [this._avatar, this._name, this._hint, this._entry, this._caps, this._status])
            this._userBox.add_child(a);
        this._main.add_child(this._userBox);
        this._updateUser();
    }

    _updateUser() {
        this._updateAvatar();
        const real = this._user.is_loaded ? this._user.get_real_name() : '';
        this._name.text = real || GLib.get_user_name();
    }

    _updateAvatar() {
        if (!this._s)
            return;
        const size = this._s.get_int('avatar-size');
        let file = this._user.is_loaded ? this._user.get_icon_file() : null;
        if (file && !GLib.file_test(file, GLib.FileTest.EXISTS))
            file = null;
        const base = `width: ${size}px; height: ${size}px; border-radius: ${size}px;`;
        if (file) {
            this._avatar.child = null;
            this._avatar.style = `${base} background-image: url("${file.replace(/"/g, '')}"); background-size: cover;`;
        } else {
            this._avatar.style = base;
            this._avatar.child = new St.Icon({
                icon_name: 'avatar-default-symbolic',
                icon_size: Math.round(size * 0.56),
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
        }
    }

    // ---- appearance

    _applyStyle() {
        const s = this._s;
        const font = s.get_string('font').replace(/["';{}]/g, '');
        const ff = font ? `font-family: "${font}";` : '';
        const size = s.get_int('clock-size');
        this._time.style = `${ff} font-size: ${size}px; font-weight: ${s.get_int('clock-weight')};`;
        this._date.style = `${ff} font-size: ${Math.round(Math.max(15, size * 0.19))}px;`;
        this._date.visible = s.get_boolean('show-date');
        const msg = s.get_string('message');
        this._message.text = msg;
        this._message.visible = !!msg;

        const top = s.get_string('clock-position') !== 'center';
        this._clockBox.y_align = top ? Clutter.ActorAlign.START : Clutter.ActorAlign.CENTER;
        const monH = Main.layoutManager.primaryMonitor?.height ?? 1080;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const h = monH / scale;
        this._clockBox.style = top ? `margin-top: ${Math.round(h * 0.075)}px;`
            : `margin-bottom: ${Math.round(h * 0.12)}px;`;
        this._userBox.style = `margin-bottom: ${Math.round(h * 0.085)}px;`;

        const showUser = s.get_boolean('show-user');
        this._avatar.visible = showUser;
        this._name.visible = showUser;
        this._updateAvatar();
        this._entry.hint_text = s.get_string('placeholder');

        this._updateBackgroundEffects();
        this._updateClock();
        this._updateNotifications();
    }

    _updateClock() {
        const fmt = this._s.get_string('clock-format');
        const now = GLib.DateTime.new_now_local();
        let t;
        if (fmt === '24h')
            t = now.format('%H:%M');
        else if (fmt === '12h')
            t = now.format('%-I:%M');
        else
            t = this._wallClock.clock.trim().replace(/\s*[AaPp]\.?[Mm]\.?$/, '').replace(/^\u200e|\u200e$/g, '');
        this._time.text = t;
        try {
            this._date.text = formatDateWithCFormatString(new Date(), this._s.get_string('date-format'));
        } catch {
            this._date.text = now.format('%A, %-d %B');
        }
    }

    _updateNotifications() {
        const show = this._s.get_boolean('show-notifications') && this._notifCount > 0;
        this._notif.visible = show;
        if (show)
            this._notif.text = this._notifCount === 1 ? '1 Notification' : `${this._notifCount} Notifications`;
    }

    _updateBackgrounds() {
        this._bgManagers.forEach(m => m.destroy());
        this._bgManagers = [];
        this._bgGroup.destroy_all_children();
        for (let i = 0; i < Main.layoutManager.monitors.length; i++) {
            const m = Main.layoutManager.monitors[i];
            const widget = new St.Widget({
                style_class: 'mak-lock-background',
                x: m.x, y: m.y, width: m.width, height: m.height,
                effect: new Shell.BlurEffect({name: 'blur'}),
            });
            this._bgManagers.push(new Background.BackgroundManager({
                container: widget, monitorIndex: i, controlPosition: false,
            }));
            this._bgGroup.add_child(widget);
            const dim = new St.Widget({
                name: 'mak-lock-dim',
                style: 'background-color: black;',
                x: m.x, y: m.y, width: m.width, height: m.height,
            });
            this._bgGroup.add_child(dim);
        }
        this._updateBackgroundEffects();
    }

    _updateBackgroundEffects() {
        if (!this._s)
            return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const radius = this._s.get_int('blur');
        const dim = this._s.get_int('dim');
        for (const child of this._bgGroup) {
            const blur = child.get_effect?.('blur');
            if (blur) {
                blur.set({radius: radius * scale, brightness: 1.0});
                blur.enabled = radius > 0;
            } else if (child.name === 'mak-lock-dim') {
                child.opacity = Math.round(255 * dim / 100);
            }
        }
    }

    // ---- prompt state

    _setPromptVisible(visible, animate = true) {
        this._promptShown = visible;
        const always = this._s.get_boolean('prompt-always');
        this._hint.visible = !visible && !always;
        for (const a of [this._entry]) {
            a.remove_all_transitions();
            if (visible) {
                a.show();
                a.ease({opacity: 255, duration: animate ? FADE_MS : 0, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            } else {
                a.ease({
                    opacity: 0, duration: animate ? FADE_MS : 0, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onComplete: () => a.hide(),
                });
            }
        }
        if (visible)
            this._entry.grab_key_focus();
        else
            super.grab_key_focus();
    }

    _showPrompt(focus) {
        if (!this._promptShown)
            this._setPromptVisible(true);
        else if (focus)
            this._entry.grab_key_focus();
    }

    _onKeyPress() {
        const [, keyval, , unichar] = this._keys.get_key();
        if (keyval === Clutter.KEY_Escape) {
            this._clearEntry();
            if (!this._s.get_boolean('prompt-always'))
                this._setPromptVisible(false);
            return Clutter.EVENT_STOP;
        }
        if (this._entry.clutter_text.has_key_focus())
            return Clutter.EVENT_PROPAGATE;
        if ([Clutter.KEY_Shift_L, Clutter.KEY_Shift_R, Clutter.KEY_Shift_Lock,
            Clutter.KEY_Caps_Lock, Clutter.KEY_Control_L, Clutter.KEY_Control_R,
            Clutter.KEY_Alt_L, Clutter.KEY_Alt_R, Clutter.KEY_Super_L, Clutter.KEY_Super_R].includes(keyval))
            return Clutter.EVENT_PROPAGATE;
        this._showPrompt(true);
        if (!this._busy && unichar && GLib.unichar_isprint(unichar))
            this._entry.clutter_text.insert_unichar(unichar);
        return Clutter.EVENT_STOP;
    }

    _onPromptIdle() {
        if (this._busy || this._entry.text)
            return;
        this._setStatus('');
        if (!this._s.get_boolean('prompt-always') && this._promptShown)
            this._setPromptVisible(false);
    }

    _clearEntry() {
        this._entry.text = '';
    }

    _setStatus(text) {
        this._status.remove_all_transitions();
        if (text)
            this._status.text = text;
        this._status.ease({opacity: text ? 255 : 0, duration: 160});
    }

    _setBusy(busy) {
        this._busy = busy;
        this._entry.clutter_text.editable = !busy;
        this._entry.reactive = !busy;
        this._entry.ease({opacity: busy ? 160 : 255, duration: 120});
    }

    _shake() {
        const a = this._entry;
        a.remove_transition('translation-x');
        const steps = [-14, 12, -9, 6, -3, 0];
        let i = 0;
        const next = () => {
            if (i >= steps.length || !a.get_stage())
                return;
            a.ease({
                translation_x: steps[i++],
                duration: 55,
                mode: Clutter.AnimationMode.EASE_OUT_SINE,
                onComplete: next,
            });
        };
        next();
    }

    async _authenticate() {
        if (this._busy || this._verified)
            return;
        const password = this._entry.text;
        if (!password && this._user.password_mode !== AccountsService.UserPasswordMode.NONE) {
            this._shake();
            return;
        }
        this._setBusy(true);
        this._setStatus('');
        let res;
        try {
            res = await (this._authOverride ?? pamAuthenticate)(
                GLib.build_filenamev([this._ext.path, 'helper', 'pam-auth.py']),
                this._s.get_string('pam-service') || 'login', password, this._cancellable);
        } catch (e) {
            logError(e, '[mak-lock] auth');
            res = {ok: false, error: true, text: ''};
        }
        if (this._cancellable.is_cancelled() || !this.get_stage())
            return;
        if (res.ok) {
            this._verified = true;
            this._entry.text = '';
            this._shield.deactivate(true);
            return;
        }
        this._setBusy(false);
        this._failures++;
        this._clearEntry();
        this._shake();
        let msg = res.text?.split('\n').filter(Boolean).pop() ?? '';
        if (!msg)
            msg = res.error ? 'Authentication error' : (this._failures >= 3 ? 'Incorrect password — check Caps Lock and keyboard layout' : 'Incorrect password');
        this._setStatus(msg);
        this._entry.grab_key_focus();
    }

    // ---- ScreenShield interface

    grab_key_focus() {
        if (this._promptShown)
            this._entry.grab_key_focus();
        else
            super.grab_key_focus();
    }

    navigate_focus(...args) {
        if (this._promptShown) {
            this._entry.grab_key_focus();
            return true;
        }
        return super.navigate_focus(...args);
    }

    open() {
        this.show();
        if (this._isModal)
            return true;
        this._grab = Main.pushModal(Main.uiGroup, {actionMode: Shell.ActionMode.UNLOCK_SCREEN});
        this._isModal = true;
        // Extensions that are disabled on lock may re-show panel items while
        // tearing down; re-apply the lock-screen panel layout afterwards.
        this._panelFix = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
            this._panelFix = 0;
            if (Main.sessionMode.isLocked)
                Main.panel._updatePanel?.();
            return GLib.SOURCE_REMOVE;
        });
        return true;
    }

    activate() {
        this._showPrompt(true);
    }

    cancel() {
        if (this._busy) {
            this._cancellable.cancel();
            this._cancellable = new Gio.Cancellable();
            this._setBusy(false);
        }
        this._clearEntry();
        this._setStatus('');
        if (!this._s.get_boolean('prompt-always') && this._promptShown)
            this._setPromptVisible(false, false);
    }

    finish(onComplete) {
        onComplete();
    }

    popModal() {
        if (this._isModal) {
            Main.popModal(this._grab);
            this._grab = null;
            this._isModal = false;
        }
    }

    _onDestroy() {
        if (this._panelFix)
            GLib.source_remove(this._panelFix);
        this.popModal();
        this._cancellable.cancel();
        if (this._promptIdleId) {
            this._idleMonitor.remove_watch(this._promptIdleId);
            this._promptIdleId = 0;
        }
        this._wallClock?.run_dispose();
        this._wallClock = null;
        this._bgManagers.forEach(m => m.destroy());
        this._bgManagers = [];
        try {
            for (const source of Main.messageTray.getSources?.() ?? [])
                source.disconnectObject(this);
        } catch {}
        this._s = null;
    }
});

// ---------------------------------------------------------------- shield

class MakScreenShield extends ScreenShield.ScreenShield {
    constructor(ext) {
        super();
        this._makExt = ext;
        this.makEnabled = true;
    }

    lock(animate) {
        if (!this.makEnabled)
            return;
        this._fixStaleState();
        super.lock(animate);
        this._scheduleCurtainCheck();
    }

    activate(animate) {
        this._fixStaleState();
        super.activate(animate);
    }

    // Upstream leaves _lockScreenState at HIDING after an unlock: the
    // curtain-slide ease in _hideLockScreen() is replaced by the one in
    // _continueDeactivate(), so its onComplete never runs, and the next
    // _resetLockScreen() bails out with the curtain still off-screen.
    _fixStaleState() {
        if (this._dialog || this._lockScreenState !== MessageTray.State.HIDING)
            return;
        this._lockDialogGroup.remove_all_transitions();
        this._lockScreenState = MessageTray.State.HIDDEN;
        this._lockScreenGroup.hide();
    }

    _completeDeactivate() {
        super._completeDeactivate();
        this._lockScreenState = MessageTray.State.HIDDEN;
        this._lockScreenGroup.hide();
    }

    // Belt and braces: while locked the curtain must cover the screen.
    _scheduleCurtainCheck() {
        if (this._curtainCheckId)
            GLib.source_remove(this._curtainCheckId);
        this._curtainCheckId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            this._curtainCheckId = 0;
            const g = this._lockDialogGroup;
            if (this._isLocked && this._dialog && !g.get_transition('translation-y') &&
                !g.get_transition('opacity') && (g.translation_y !== 0 || g.opacity !== 255)) {
                log('[mak-lock] curtain was not covering the screen while locked; fixing');
                g.translation_y = 0;
                g.opacity = 255;
                this.actor.show();
                this._lockScreenState = MessageTray.State.SHOWN;
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _onStatusChanged(status) {
        if (!this.makEnabled && !this._isLocked)
            return;
        super._onStatusChanged(status);
    }

    _prepareForSleep(lm, aboutToSuspend) {
        if (!this.makEnabled && !this._isLocked)
            return;
        super._prepareForSleep(lm, aboutToSuspend);
    }

    _ensureUnlockDialog(allowCancel) {
        if (!this._dialog) {
            try {
                this._dialog = new MakUnlockDialog(this._lockDialogGroup, this._makExt, this);
            } catch (e) {
                logError(e, '[mak-lock] dialog failed, falling back to unlocked');
                this._dialog = null;
                this.deactivate(true);
                return false;
            }
            if (!this._dialog.open()) {
                log('[mak-lock] could not acquire grab');
                this.deactivate(true);
                return false;
            }
            this._dialog.connect('failed', this._onUnlockFailed.bind(this));
            this._wakeUpScreenId = this._dialog.connect('wake-up-screen', this._wakeUpScreen.bind(this));
        }
        this._dialog.allowCancel = allowCancel;
        this._dialog.grab_key_focus();
        return true;
    }
}

// ---------------------------------------------------------------- extension

export default class MakLockExtension extends Extension {
    enable() {
        this._injections = new InjectionManager();
        this._settings = this.getSettings();

        if (Main.screenShield) {
            // GDM is running: GNOME's own lock screen is fully functional.
            this._shield = null;
            return;
        }
        if (!this._settings.get_boolean('provide-lock')) {
            this._settings.connectObject('changed::provide-lock', () => {
                if (this._settings.get_boolean('provide-lock')) {
                    this.disable();
                    this.enable();
                }
            }, this);
            return;
        }

        // one shield per shell process; reused across disable/enable
        let shield = globalThis.__makLockShield;
        if (!shield) {
            shield = new MakScreenShield(this);
            globalThis.__makLockShield = shield;
            shield.lockIfWasLocked();
        }
        shield._makExt = this;
        shield.makEnabled = true;
        this._shield = shield;

        this._settings.connectObject('changed::provide-lock', () => {
            if (!this._settings.get_boolean('provide-lock') && !shield._isLocked)
                shield.makEnabled = false;
            else if (this._settings.get_boolean('provide-lock'))
                shield.makEnabled = true;
            SystemActions.getDefault()._updateLockScreen();
        }, this);

        // system menu "Lock" + Super+L via org.gnome.ScreenSaver already work
        // through the shield's D-Bus object; make the menu action available.
        const proto = SystemActions.getDefault().constructor.prototype;
        this._injections.overrideMethod(proto, '_updateLockScreen', () => function () {
            const showLock = !Main.sessionMode.isLocked && !Main.sessionMode.isGreeter;
            const allow = !this._lockdownSettings.get_boolean('disable-lock-screen');
            this._actions.get('lock-screen').available = showLock && allow &&
                !!globalThis.__makLockShield?.makEnabled;
            this.notify('can-lock-screen');
        });
        this._injections.overrideMethod(proto, 'activateLockScreen', () => function () {
            globalThis.__makLockShield?.lock(true);
        });
        SystemActions.getDefault()._updateLockScreen();
    }

    disable() {
        this._settings?.disconnectObject(this);
        this._injections?.clear();
        this._injections = null;
        try {
            SystemActions.getDefault()._updateLockScreen();
        } catch {}
        // Never tear down a shield that is (or may become) locked: only stop
        // new locks.  While locked this extension stays enabled anyway
        // (session-modes includes unlock-dialog).
        if (this._shield && !this._shield._isLocked && !this._shield._isActive)
            this._shield.makEnabled = false;
        this._shield = null;
        this._settings = null;
    }
}
