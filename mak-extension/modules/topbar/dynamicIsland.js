// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Dynamic Island & MacBook Camera Notch
// Authentic physical MacBook notch with collapsed glanceable status, fluid ease animations,
// and expanded multi-pane card (Music Player with full browser support, 7-Day Calendar Strip & Schedule, and Battery/Sensors)

import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';
import Shell from 'gi://Shell';
import UPower from 'gi://UPowerGlib';

import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const MPRIS_PLAYER_IFACE_XML = `
<node>
  <interface name="org.mpris.MediaPlayer2.Player">
    <property name="PlaybackStatus" type="s" access="read"/>
    <property name="Metadata" type="a{sv}" access="read"/>
    <property name="CanPlay" type="b" access="read"/>
    <property name="CanPause" type="b" access="read"/>
    <property name="CanGoNext" type="b" access="read"/>
    <property name="CanGoPrevious" type="b" access="read"/>
    <method name="PlayPause"/>
    <method name="Play"/>
    <method name="Pause"/>
    <method name="Next"/>
    <method name="Previous"/>
    <method name="Stop"/>
  </interface>
  <interface name="org.mpris.MediaPlayer2">
    <property name="Identity" type="s" access="read"/>
  </interface>
</node>`;

function _smartUnpack(val) {
    if (val === null || val === undefined) return null;
    if (val instanceof GLib.Variant) {
        return _smartUnpack(val.deep_unpack());
    }
    if (Array.isArray(val)) {
        return val.map(item => _smartUnpack(item));
    }
    return val;
}

const EAR_SIZE = 18;

const COLLAPSED_WIDTH = 136;
const COLLAPSED_WIDTH_MEDIA = 220;
const COLLAPSED_WIDTH_RECORDING = 210;
const COLLAPSED_HEIGHT = 27;
const HUD_WIDTH = 250;
const HUD_HEIGHT = 28;
const EXPANDED_WIDTH = 580;
const EXPANDED_HEIGHT = 136;

const _uid = Math.floor(Math.random() * 10000000);

export const DynamicIsland = GObject.registerClass(
    { GTypeName: `MakDynamicIsland_${_uid}` },
    class DynamicIsland extends St.Widget {
        _init(extension) {
            super._init({
                style_class: 'mak-island-container',
                reactive: true,
                track_hover: true,
                can_focus: true,
            });

            this._extension = extension;
            this._settings = extension.getSettings('org.gnome.shell.extensions.mak');

            this._state = 'collapsed'; // 'collapsed', 'hud', 'expanded'
            this._isPinned = false;
            this._hudTimeoutId = 0;
            this._expandTimeoutId = 0;
            this._collapseTimeoutId = 0;
            this._expandAnimTimeoutId = 0;
            this._collapseAnimTimeoutId = 0;
            this._waveTimerId = 0;
            this._waveStep = 0;
            this._periodicTimerId = 0;
            this._glassChangedId = 0;
            this._stageClickId = 0;
            this._isMorphing = false;
            this._morphSafetyId = 0;

            this._stashedFiles = [];
            this._currentTab = 'nook';
            this._activeNotification = null;
            this._activeNotifDestroyId = 0;
            this._notifTimeoutId = 0;
            this._notifDismissPending = false;
            this._sourceAddedId = 0;
            this._hookedSources = new Set();
            this._dragMonitor = null;
            this._activeDraggedFile = null;
            this._lastNotif = null;
            this._lastNotifTime = 0;

            this._cachedDropPayload = null;
            this._isDragOverShelf = false;
            this._isDragHoveringNotch = false;
            this._dragLeaveTimeoutId = 0;
            this._isFetchingPayload = false;
            this._pendingDropCommit = false;
            this._xdndDragEndId = 0;
            this._dndLeaveId = 0;
            this._stageMotionId = 0;

            this._isRecording = false;
            this._recordingDuration = 0;
            this._recordingTimerId = 0;
            this._screencastNotifyId = 0;
            this._remoteAccessControllerId = 0;
            this._externalRecordingHandles = new Set();
            this._cameraMonitor = null;
            this._cameraNotifyId = 0;
            this._micPrivacyDot = null;
            this._cameraPrivacyDot = null;
            this._collapsedRecordingBox = null;
            this._recordingTimerLabel = null;
            this._headerRecBtn = null;

            this._mprisPlayers = new Map();
            this._activePlayerData = null;
            this._mprisSubId = 0;
            this._dbusConnection = Gio.bus_get_sync(Gio.BusType.SESSION, null);
            this._origOsdShow = null;
            this._origBannerBlockedProp = null;
            this._bgCanvas = null;
            this._monitorsChangedId = 0;

            this._batteryPercentage = 100;
            this._batteryIsCharging = false;
            this._calDayWidgets = [];

            // Initialize UPower Client for expanded battery status
            try {
                this._upowerClient = UPower.Client.new();
                this._displayDevice = this._upowerClient.get_display_device();
                if (this._displayDevice) {
                    this._displayDeviceNotifyId = this._displayDevice.connect('notify', () => {
                        this._updateBatteryInfo();
                    });
                }
            } catch (err) {
                this._upowerClient = null;
                this._displayDevice = null;
            }

            // Build UI Layout (Creates pill, left ear, right ear)
            this._buildUI();

            // Position and add to GNOME Shell Chrome
            this._reposition();
            Main.layoutManager.addChrome(this, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => this._reposition());

            // Liquid Glass or Solid Mode
            this._updateGlassMode();
            if (this._settings?.settings_schema?.has_key('dynamic-island-glass')) {
                this._glassChangedId = this._settings.connect('changed::dynamic-island-glass', () => {
                    this._updateGlassMode();
                });
            }

            // Setup MPRIS Media Hook (Listens to ALL players and web browsers)
            this._setupMpris();

            // Setup OSD Hook for Volume / Brightness
            this._setupOsdHook();

            // Setup Live Screen Recording Capsule Hook
            this._setupScreenRecording();

            // Setup Webcam & Microphone Privacy LED Dots
            this._setupPrivacyIndicators();

            // Stash shelf DND monitor: detects files dragged near top notch and auto-expands shelf,
            // and handles dropping stashed files outside the notch onto windows/desktop
            this._dragMonitor = {
                dragMotion: (dragEvent) => {
                    const monitor = Main.layoutManager.primaryMonitor;
                    if (!monitor) return DND.DragMotionResult.CONTINUE;

                    // If user is dragging a stashed file OUT of the notch:
                    if (this._activeDraggedFile) {
                        const [curX, curY] = this.get_transformed_position();
                        const [curW, curH] = this.get_transformed_size();
                        const isInsideNotch = (dragEvent.x >= curX && dragEvent.x <= curX + curW &&
                                               dragEvent.y >= curY && dragEvent.y <= curY + curH);
                        if (!isInsideNotch) {
                            return DND.DragMotionResult.COPY_DROP;
                        }
                        return DND.DragMotionResult.CONTINUE;
                    }

                    // Inbound file drag INTO the notch:
                    const centerX = monitor.x + Math.round(monitor.width / 2);
                    const dropZoneLeft = centerX - Math.round(EXPANDED_WIDTH / 2) - 60;
                    const dropZoneRight = centerX + Math.round(EXPANDED_WIDTH / 2) + 60;
                    const dropZoneBottom = monitor.y + EXPANDED_HEIGHT + 60;

                    const isInsideDropZone = (dragEvent.x >= dropZoneLeft && dragEvent.x <= dropZoneRight &&
                        dragEvent.y >= monitor.y && dragEvent.y <= dropZoneBottom);

                    if (isInsideDropZone) {
                        this._isDragHoveringNotch = true;
                        this._isDragOverShelf = true;

                        if (this._collapseTimeoutId) {
                            GLib.Source.remove(this._collapseTimeoutId);
                            this._collapseTimeoutId = 0;
                        }
                        if (this._dragLeaveTimeoutId) {
                            GLib.Source.remove(this._dragLeaveTimeoutId);
                            this._dragLeaveTimeoutId = 0;
                        }

                        if (this._state !== 'expanded' && this._state !== 'notification') {
                            this._switchTab('tray');
                            this._expand();
                        } else if (this._currentTab !== 'tray') {
                            this._switchTab('tray');
                        }

                        this._tryFetchDragPayload();
                        return DND.DragMotionResult.COPY_DROP;
                    } else {
                        this._isDragOverShelf = false;
                        if (this._isDragHoveringNotch && !this._dragLeaveTimeoutId) {
                            this._dragLeaveTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
                                this._dragLeaveTimeoutId = 0;
                                this._isDragHoveringNotch = false;
                                if (!this.hover && this._state === 'expanded') {
                                    this._collapse();
                                }
                                return GLib.SOURCE_REMOVE;
                            });
                        }
                    }

                    return DND.DragMotionResult.CONTINUE;
                },

                dragDrop: (dropEvent) => {
                    this._isDragHoveringNotch = false;
                    this._isDragOverShelf = false;
                    if (this._dragLeaveTimeoutId) {
                        GLib.Source.remove(this._dragLeaveTimeoutId);
                        this._dragLeaveTimeoutId = 0;
                    }

                    if (this._activeDraggedFile) {
                        const file = this._activeDraggedFile;
                        this._activeDraggedFile = null;

                        const [dropX, dropY] = dropEvent.clutterEvent.get_coords();
                        const [curX, curY] = this.get_transformed_position();
                        const [curW, curH] = this.get_transformed_size();

                        const isInsideNotch = (dropX >= curX && dropX <= curX + curW &&
                                               dropY >= curY && dropY <= curY + curH);

                        if (!isInsideNotch) {
                            this._handleFileDropOutside(file, dropX, dropY);
                        }
                        return DND.DragDropResult.CONTINUE;
                    }
                    return DND.DragDropResult.CONTINUE;
                },
            };
            DND.addDragMonitor(this._dragMonitor);

            // Connect XDND drag-end signal to catch external drop release over shelf
            const commitDrop = () => {
                this._isDragHoveringNotch = false;
                if (this._dragLeaveTimeoutId) {
                    GLib.Source.remove(this._dragLeaveTimeoutId);
                    this._dragLeaveTimeoutId = 0;
                }
                if (this._isDragOverShelf) {
                    if (this._cachedDropPayload) {
                        this._addFilesFromUriList(this._cachedDropPayload);
                        this._cachedDropPayload = null;
                    } else if (this._isFetchingPayload) {
                        this._pendingDropCommit = true;
                    } else {
                        this._pendingDropCommit = true;
                        this._tryFetchDragPayload();
                    }
                }
                this._isDragOverShelf = false;
            };

            if (Main.xdndHandler) {
                this._xdndDragEndId = Main.xdndHandler.connect('drag-end', commitDrop);
            }

            try {
                const dnd = global.backend?.get_dnd();
                if (dnd) {
                    this._dndLeaveId = dnd.connect('dnd-leave', commitDrop);
                }
            } catch (e) {}

            // Hook system notifications into the notch
            this._setupNotifications();

            // Populate initial calendar & battery info
            this._updateBatteryInfo();
            this._updateCalendar();

            // Periodic refresh every 30s
            this._periodicTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 30, () => {
                this._updateCalendar();
                this._updateBatteryInfo();
                return GLib.SOURCE_CONTINUE;
            });

            // Always visible when enabled
            this.visible = true;

            // Hover interactions: fast 40ms enter debounce and safe 260ms leave debounce
            this.connect('notify::hover', () => {
                if (this.hover) {
                    if (this._collapseTimeoutId) {
                        GLib.Source.remove(this._collapseTimeoutId);
                        this._collapseTimeoutId = 0;
                    }
                    if (this._state === 'collapsed') {
                        if (this._expandTimeoutId) {
                            GLib.Source.remove(this._expandTimeoutId);
                        }
                        this._expandTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
                            this._expandTimeoutId = 0;
                            if (this.hover && this._state === 'collapsed') {
                                this._expand();
                            }
                            return GLib.SOURCE_REMOVE;
                        });
                    } else if (this._state === 'notification') {
                        if (this._notifTimeoutId) {
                            GLib.Source.remove(this._notifTimeoutId);
                            this._notifTimeoutId = 0;
                        }
                    }
                } else {
                    if (this._expandTimeoutId) {
                        GLib.Source.remove(this._expandTimeoutId);
                        this._expandTimeoutId = 0;
                    }
                    if (this._state === 'notification') {
                        this._scheduleNotifDismiss(2500);
                    } else if (this._state === 'expanded') {
                        if (this._isDragHoveringNotch) return;
                        if (this._collapseTimeoutId) {
                            GLib.Source.remove(this._collapseTimeoutId);
                        }
                        this._collapseTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 260, () => {
                            this._collapseTimeoutId = 0;
                            if (!this.hover && this._state === 'expanded' && !this._isDragHoveringNotch) {
                                this._collapse();
                            }
                            return GLib.SOURCE_REMOVE;
                        });
                    }
                }
            });

            // Click interaction:
            // When collapsed, clicking expands the notch.
            // When expanded, clicks pass directly to interactive child buttons.
            this.connect('button-press-event', (actor, event) => {
                if (event.get_button() === 1) { // Left click
                    if (this._state === 'collapsed') {
                        if (this._expandTimeoutId) {
                            GLib.Source.remove(this._expandTimeoutId);
                            this._expandTimeoutId = 0;
                        }
                        this._expand();
                        return Clutter.EVENT_STOP;
                    }
                }
                return Clutter.EVENT_PROPAGATE;
            });

            // Click outside the island collapses the expanded dashboard or notification
            this._stageClickId = global.stage.connect('button-press-event', (s, event) => {
                if (this._state === 'expanded' || this._state === 'notification') {
                    const [stageX, stageY] = event.get_coords();
                    const [x, y] = this.get_transformed_position();
                    const [w, h] = this.get_transformed_size();
                    if (stageX < x || stageX > x + w || stageY < y || stageY > y + h) {
                        if (this._state === 'notification') {
                            this._dismissNotification();
                        } else {
                            this._collapse();
                        }
                    }
                }
                return Clutter.EVENT_PROPAGATE;
            });

            // Pointer motion monitor to guarantee contraction when mouse leaves notch
            this._stageMotionId = global.stage.connect('motion-event', (s, event) => {
                if (this._state === 'expanded') {
                    if (this._isDragHoveringNotch) return Clutter.EVENT_PROPAGATE;

                    const [stageX, stageY] = event.get_coords();
                    const [x, y] = this.get_transformed_position();
                    const [w, h] = this.get_transformed_size();
                    const isOutside = (stageX < x - 20 || stageX > x + w + 20 || stageY > y + h + 25);
                    if (isOutside) {
                        if (!this._collapseTimeoutId) {
                            this._collapseTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                                this._collapseTimeoutId = 0;
                                if (this._state === 'expanded' && !this._isDragHoveringNotch) {
                                    const [px, py] = global.get_pointer();
                                    const [nx, ny] = this.get_transformed_position();
                                    const [nw, nh] = this.get_transformed_size();
                                    if (px < nx - 15 || px > nx + nw + 15 || py < ny - 10 || py > ny + nh + 20) {
                                        this._collapse();
                                    }
                                }
                                return GLib.SOURCE_REMOVE;
                            });
                        }
                    } else {
                        if (this._collapseTimeoutId) {
                            GLib.Source.remove(this._collapseTimeoutId);
                            this._collapseTimeoutId = 0;
                        }
                    }
                }
                return Clutter.EVENT_PROPAGATE;
            });
        }

        get _activePlayer() {
            return this._activePlayerData;
        }

        _updateGlassMode() {
            const isGlass = this._settings?.settings_schema?.has_key('dynamic-island-glass')
                ? this._settings.get_boolean('dynamic-island-glass')
                : false;

            if (isGlass) {
                this.add_style_class_name('liquid-glass-mode');
            } else {
                this.remove_style_class_name('liquid-glass-mode');
            }

            this._bgCanvas?.queue_repaint();
        }

        _drawNotch(area) {
            const [totalW, totalH] = area.get_surface_size();
            if (totalW <= 0 || totalH <= 0) return;

            const cr = area.get_context();
            cr.save();
            cr.setOperator(Cairo.Operator.CLEAR);
            cr.paint();
            cr.restore();

            cr.setAntialias(Cairo.Antialias.BEST);

            const isLarge = totalH > 60;
            const earSize = isLarge ? 20 : EAR_SIZE;
            const targetW = Math.max(10, totalW - 2 * earSize);
            const cornerRadius = isLarge ? 24 : Math.min(13, Math.floor(totalH / 2));

            // Seamless continuous contour with authentic Apple concave outer fillets
            cr.moveTo(0, 0);
            cr.arc(0, earSize, earSize, -Math.PI / 2, 0);
            cr.lineTo(earSize, totalH - cornerRadius);
            cr.arcNegative(earSize + cornerRadius, totalH - cornerRadius, cornerRadius, Math.PI, Math.PI / 2);
            cr.lineTo(earSize + targetW - cornerRadius, totalH);
            cr.arcNegative(earSize + targetW - cornerRadius, totalH - cornerRadius, cornerRadius, Math.PI / 2, 0);
            cr.lineTo(earSize + targetW, earSize);
            cr.arc(totalW, earSize, earSize, -Math.PI, -Math.PI / 2);
            cr.lineTo(0, 0);
            cr.closePath();

            const isGlass = this._settings?.settings_schema?.has_key('dynamic-island-glass')
                ? this._settings.get_boolean('dynamic-island-glass')
                : false;

            if (isGlass) {
                cr.setSourceRGBA(0.086, 0.086, 0.102, 0.85);
                cr.fillPreserve();
                cr.setSourceRGBA(1.0, 1.0, 1.0, 0.20);
                cr.setLineWidth(1.2);
                cr.stroke();
            } else {
                cr.setSourceRGB(0, 0, 0);
                cr.fill();
            }
            cr.$dispose();
        }

        _buildUI() {
            // Setup Drop Delegate for receiving files dragged from outside (Nautilus, Chrome, Desktop)
            const dropDelegate = {
                handleDragOver: () => DND.DragMotionResult.COPY_DROP,
                acceptDrop: (source, actor, x, y, time) => this._handleFileDrop(source, actor),
            };
            this._delegate = dropDelegate;

            // Unified Background Canvas: draws seamless Apple-like continuous contour with outer concave ears
            this._bgCanvas = new St.DrawingArea({
                x: 0,
                y: 0,
                reactive: false,
            });
            this._bgCanvas.connect('repaint', (area) => this._drawNotch(area));
            this.add_child(this._bgCanvas);

            // Main Physical Notch Frame (Clutter.BinLayout for fluid morphing in place)
            this._pill = new St.Widget({
                layout_manager: new Clutter.BinLayout(),
                style_class: 'mak-island-pill',
                reactive: true,
                clip_to_allocation: true,
                x: EAR_SIZE,
                y: 0,
            });
            this._pill._delegate = dropDelegate;
            this.add_child(this._pill);

            // ── 1. COLLAPSED NOTCH (Normal State) ───────────────────────────
            this._collapsedBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-compact-box',
                width: COLLAPSED_WIDTH,
                height: COLLAPSED_HEIGHT,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                opacity: 255,
            });
            this._collapsedBox.set_pivot_point(0.5, 0.5);

            // Single unified date in proper format (e.g. "Mon, 26 Oct")
            this._collapsedDateLabel = new St.Label({
                text: 'Mon, 26 Oct',
                style_class: 'mak-notch-date-label',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
            });
            this._collapsedBox.add_child(this._collapsedDateLabel);

            // Active Media Row (waveform + song title)
            this._collapsedMediaBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-collapsed-media',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                visible: false,
            });

            this._waveBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-wave-box',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._waveBars = [];
            for (let i = 0; i < 4; i++) {
                const bar = new St.Widget({
                    style_class: `mak-island-wave-bar bar-${i}`,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                this._waveBars.push(bar);
                this._waveBox.add_child(bar);
            }
            this._collapsedMediaBox.add_child(this._waveBox);

            this._collapsedTrackTitle = new St.Label({
                text: '',
                style_class: 'mak-notch-track-label',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._collapsedTrackTitle.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            this._collapsedMediaBox.add_child(this._collapsedTrackTitle);

            this._collapsedBox.add_child(this._collapsedMediaBox);

            // ── Active Live Screen Recording Capsule (Pulsing Red Dot + Timer + Stop Button) ──
            this._collapsedRecordingBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-collapsed-recording',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                visible: false,
                reactive: true,
            });

            const recHalo = new St.Widget({
                style_class: 'mak-notch-rec-halo',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });
            const recDot = new St.Widget({
                style_class: 'mak-notch-rec-dot',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });
            recHalo.add_child(recDot);
            this._collapsedRecordingBox.add_child(recHalo);

            this._recordingTimerLabel = new St.Label({
                text: '00:00',
                style_class: 'mak-notch-rec-timer',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._collapsedRecordingBox.add_child(this._recordingTimerLabel);

            const stopBtn = new St.Button({
                style_class: 'mak-notch-rec-stop-btn',
                can_focus: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const stopSquare = new St.Widget({
                style_class: 'mak-notch-rec-stop-square',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });
            stopBtn.set_child(stopSquare);
            stopBtn.connect('clicked', () => {
                this._stopCurrentRecording();
            });
            this._collapsedRecordingBox.add_child(stopBtn);

            this._collapsedBox.add_child(this._collapsedRecordingBox);
            this._pill.add_child(this._collapsedBox);

            // ── 2. HUD ROW (Volume / Brightness) ───────────────────────────
            this._hudBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-hud-box',
                width: HUD_WIDTH,
                height: HUD_HEIGHT,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                visible: false,
                opacity: 0,
                reactive: true,
            });

            this._hudIcon = new St.Icon({
                icon_name: 'audio-volume-high-symbolic',
                style_class: 'mak-island-hud-icon',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._hudBox.add_child(this._hudIcon);

            const progressTrack = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-hud-track',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._hudFill = new St.Widget({
                style_class: 'mak-island-hud-fill',
                y_align: Clutter.ActorAlign.CENTER,
            });
            progressTrack.add_child(this._hudFill);
            this._hudBox.add_child(progressTrack);

            this._hudPercentLabel = new St.Label({
                text: '50%',
                style_class: 'mak-island-hud-percent',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._hudBox.add_child(this._hudPercentLabel);
            this._pill.add_child(this._hudBox);

            // ── 3. EXPANDED MULTI-PANE NOTCH CARD ──────────────────────────
            this._expandedBox = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mak-island-expanded-box',
                width: EXPANDED_WIDTH,
                height: EXPANDED_HEIGHT,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.START,
                visible: false,
                opacity: 0,
                reactive: true,
            });
            this._expandedBox.set_pivot_point(0.5, 0.0);

            // Top Header: Perfectly Symmetric Left (104px) | Center Lens | Right (104px)
            const headerRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-header-row',
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                reactive: true,
            });

            const tabsBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-tabs-box',
                y_align: Clutter.ActorAlign.CENTER,
                width: 104,
                reactive: true,
            });
            this._tabNook = new St.Button({
                label: 'Nook',
                style_class: 'mak-notch-tab active',
                can_focus: true,
                reactive: true,
            });
            this._tabTray = new St.Button({
                label: 'Tray',
                style_class: 'mak-notch-tab',
                can_focus: true,
                reactive: true,
            });
            tabsBox.add_child(this._tabNook);
            tabsBox.add_child(this._tabTray);
            headerRow.add_child(tabsBox);

            this._tabNook.connect('clicked', () => {
                this._switchTab('nook');
            });
            this._tabTray.connect('clicked', () => {
                this._switchTab('tray');
            });

            // Center Spacer and Camera Lens
            const headerCenter = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._expandedLens = this._createCameraLens();
            headerCenter.add_child(this._expandedLens);
            headerRow.add_child(headerCenter);

            // Right Action Box: symmetrically sized at 104px to keep camera lens dead center
            const actionBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.END,
                width: 104,
                reactive: true,
            });

            // Mak Settings Button (Sleek Apple gear)
            const settingsBtn = new St.Button({
                style_class: 'mak-notch-action-btn',
                can_focus: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.END,
            });
            settingsBtn.set_child(new St.Icon({
                icon_name: 'emblem-system-symbolic',
                style_class: 'mak-notch-action-icon',
                reactive: false,
            }));
            settingsBtn.connect('clicked', () => {
                try {
                    GLib.spawn_command_line_async('mak-app');
                } catch (e) {}
            });
            actionBox.add_child(settingsBtn);
            headerRow.add_child(actionBox);
            this._headerRow = headerRow;
            this._expandedBox.add_child(this._headerRow);

            // Main 3-Column Content View (Nook tab)
            const contentRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-content-row',
                x_expand: true,
                y_expand: true,
                reactive: true,
            });
            this._nookContentRow = contentRow;

            // ── Column 1: Music Player Card (Left 50%) ──
            const musicCol = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-col-music',
                width: 272,
                x_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.CENTER,
                reactive: true,
            });

            this._coverBox = new St.Bin({
                style_class: 'mak-island-cover-art',
                width: 52,
                height: 52,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });
            this._coverIcon = new St.Icon({
                icon_name: 'audio-x-generic-symbolic',
                style_class: 'mak-island-cover-fallback',
            });
            this._coverBox.set_child(this._coverIcon);
            musicCol.add_child(this._coverBox);

            const metaCol = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mak-notch-music-meta',
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                reactive: true,
            });

            this._expandedTitle = new St.Label({
                text: 'No Media Playing',
                style_class: 'mak-island-expanded-title',
            });
            this._expandedTitle.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            metaCol.add_child(this._expandedTitle);

            this._expandedAlbum = new St.Label({
                text: 'Web Browser',
                style_class: 'mak-island-expanded-album',
            });
            this._expandedAlbum.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            metaCol.add_child(this._expandedAlbum);

            this._expandedArtist = new St.Label({
                text: 'Ready to play',
                style_class: 'mak-island-expanded-artist',
            });
            this._expandedArtist.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            metaCol.add_child(this._expandedArtist);

            // Controls with direct DBus and targeted playerctl execution
            const controlsBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-controls-box',
                y_align: Clutter.ActorAlign.CENTER,
                reactive: true,
            });

            const prevIcon = new St.Icon({
                icon_name: 'media-skip-backward-symbolic',
                style_class: 'mak-island-ctrl-icon',
                reactive: false,
            });
            const prevBtn = new St.Button({
                style_class: 'mak-island-ctrl-btn',
                can_focus: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER,
                child: prevIcon,
            });
            prevBtn.connect('clicked', () => this._sendMediaCommand('Previous'));
            controlsBox.add_child(prevBtn);

            this._playPauseIcon = new St.Icon({
                icon_name: 'media-playback-start-symbolic',
                style_class: 'mak-island-ctrl-icon',
                reactive: false,
            });
            this._playPauseBtn = new St.Button({
                style_class: 'mak-island-ctrl-btn play-pause',
                can_focus: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER,
                child: this._playPauseIcon,
            });
            this._playPauseBtn.connect('clicked', () => this._sendMediaCommand('PlayPause'));
            controlsBox.add_child(this._playPauseBtn);

            const nextIcon = new St.Icon({
                icon_name: 'media-skip-forward-symbolic',
                style_class: 'mak-island-ctrl-icon',
                reactive: false,
            });
            const nextBtn = new St.Button({
                style_class: 'mak-island-ctrl-btn',
                can_focus: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER,
                child: nextIcon,
            });
            nextBtn.connect('clicked', () => this._sendMediaCommand('Next'));
            controlsBox.add_child(nextBtn);

            metaCol.add_child(controlsBox);
            musicCol.add_child(metaCol);
            contentRow.add_child(musicCol);

            // ── Column 2: Calendar & Schedule Strip (Right 50%) ──
            const calCol = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mak-notch-col-calendar',
                width: 272,
                x_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.CENTER,
            });

            const calTopRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-cal-top-row',
                x_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.CENTER,
            });

            this._calMonthLabel = new St.Label({
                text: 'Oct',
                style_class: 'mak-notch-cal-month-label',
                y_align: Clutter.ActorAlign.CENTER,
            });
            calTopRow.add_child(this._calMonthLabel);

            // 7 Days Strip
            this._calStripBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-cal-strip-box',
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                x_align: Clutter.ActorAlign.FILL,
            });

            this._calDayWidgets = [];
            for (let i = 0; i < 7; i++) {
                const dayBox = new St.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                    style_class: 'mak-notch-cal-day-cell',
                    x_expand: true,
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                dayBox._letterLabel = new St.Label({
                    text: 'M',
                    style_class: 'mak-notch-cal-day-letter',
                    x_align: Clutter.ActorAlign.CENTER,
                });
                dayBox._numLabel = new St.Label({
                    text: '01',
                    style_class: 'mak-notch-cal-day-num',
                    x_align: Clutter.ActorAlign.CENTER,
                });
                dayBox.add_child(dayBox._letterLabel);
                dayBox.add_child(dayBox._numLabel);
                this._calDayWidgets.push(dayBox);
                this._calStripBox.add_child(dayBox);
            }
            calTopRow.add_child(this._calStripBox);
            calCol.add_child(calTopRow);

            this._calScheduleLabel = new St.Label({
                text: 'Nothing for today',
                style_class: 'mak-notch-schedule-label',
                x_expand: true,
            });
            calCol.add_child(this._calScheduleLabel);
            contentRow.add_child(calCol);

            this._expandedBox.add_child(this._nookContentRow);

            // ── Tab 2: Tray / File Stash Shelf ──
            this._buildTrayContentRow();
            this._expandedBox.add_child(this._trayContentRow);

            // ── Notification Banner Card (Direct Pill Child) ──
            this._buildNotificationBox();
            this._pill.add_child(this._notificationBox);

            this._pill.add_child(this._expandedBox);
        }

        _createCameraLens() {
            const cluster = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-camera-cluster',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });

            // Microphone Active Privacy LED (Apple Amber Dot)
            this._micPrivacyDot = new St.Widget({
                style_class: 'mak-notch-mic-dot',
                y_align: Clutter.ActorAlign.CENTER,
                visible: false,
            });
            cluster.add_child(this._micPrivacyDot);

            // Center Webcam Aperture Lens
            const lensContainer = new St.Widget({
                style_class: 'mak-notch-camera-lens',
                y_align: Clutter.ActorAlign.CENTER,
            });
            const glareDot = new St.Widget({
                style_class: 'mak-notch-camera-glare',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
            });
            lensContainer.add_child(glareDot);
            cluster.add_child(lensContainer);

            // Camera Active Privacy LED (Apple Emerald Green Dot)
            this._cameraPrivacyDot = new St.Widget({
                style_class: 'mak-notch-camera-dot',
                y_align: Clutter.ActorAlign.CENTER,
                visible: false,
            });
            cluster.add_child(this._cameraPrivacyDot);

            return cluster;
        }

        _switchTab(tab) {
            this._currentTab = tab;
            if (this._notificationBox) this._notificationBox.visible = false;
            if (this._headerRow) this._headerRow.visible = true;

            if (tab === 'nook') {
                this._tabNook?.add_style_class_name('active');
                this._tabTray?.remove_style_class_name('active');
                if (this._trayContentRow) this._trayContentRow.visible = false;
                if (this._nookContentRow) {
                    this._nookContentRow.visible = true;
                    this._nookContentRow.opacity = 255;
                }
            } else if (tab === 'tray') {
                this._tabTray?.add_style_class_name('active');
                this._tabNook?.remove_style_class_name('active');
                if (this._nookContentRow) this._nookContentRow.visible = false;
                if (this._trayContentRow) {
                    this._trayContentRow.visible = true;
                    this._trayContentRow.opacity = 255;
                }
                this._renderTrayShelf();
            }
        }

        _buildTrayContentRow() {
            this._trayContentRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-tray-row',
                x_expand: true,
                y_expand: true,
                reactive: true,
                visible: false,
            });

            const trayDelegate = {
                handleDragOver: () => DND.DragMotionResult.COPY_DROP,
                acceptDrop: (source, actor, x, y, time) => this._handleFileDrop(source, actor),
            };
            this._trayContentRow._delegate = trayDelegate;

            this._renderTrayShelf();
        }

        _renderTrayShelf() {
            if (!this._trayContentRow) return;
            this._trayContentRow.destroy_all_children();

            if (this._stashedFiles.length === 0) {
                const emptyBox = new St.BoxLayout({
                    orientation: Clutter.Orientation.HORIZONTAL,
                    style_class: 'mak-notch-shelf-empty-box',
                    x_expand: true,
                    y_align: Clutter.ActorAlign.CENTER,
                    x_align: Clutter.ActorAlign.CENTER,
                    reactive: true,
                });

                const emptyIcon = new St.Icon({
                    icon_name: 'folder-download-symbolic',
                    style_class: 'mak-notch-shelf-empty-icon',
                    icon_size: 28,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                emptyBox.add_child(emptyIcon);

                const emptyTextCol = new St.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                    y_align: Clutter.ActorAlign.CENTER,
                    style_class: 'mak-notch-shelf-empty-text-col',
                    x_expand: true,
                });
                const emptyTitle = new St.Label({
                    text: 'Temporary Stash Shelf',
                    style_class: 'mak-notch-shelf-empty-title',
                });
                const emptySub = new St.Label({
                    text: 'Drop files here to stash, or paste from clipboard',
                    style_class: 'mak-notch-shelf-empty-sub',
                });
                emptyTextCol.add_child(emptyTitle);
                emptyTextCol.add_child(emptySub);
                emptyBox.add_child(emptyTextCol);

                const pasteBtn = new St.Button({
                    label: 'Paste Copied Files',
                    style_class: 'mak-notch-shelf-paste-btn',
                    can_focus: true,
                    reactive: true,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                pasteBtn.connect('clicked', () => {
                    this._pasteFromClipboard();
                });
                emptyBox.add_child(pasteBtn);

                this._trayContentRow.add_child(emptyBox);
            } else {
                const filesScroll = new St.ScrollView({
                    style_class: 'mak-notch-shelf-scroll',
                    x_expand: true,
                    y_align: Clutter.ActorAlign.CENTER,
                    hscrollbar_policy: St.PolicyType.AUTOMATIC,
                    vscrollbar_policy: St.PolicyType.NEVER,
                    enable_mouse_scrolling: true,
                });

                const filesRow = new St.BoxLayout({
                    orientation: Clutter.Orientation.HORIZONTAL,
                    style_class: 'mak-notch-shelf-files-row',
                    y_align: Clutter.ActorAlign.CENTER,
                });

                for (let i = 0; i < this._stashedFiles.length; i++) {
                    const file = this._stashedFiles[i];
                    const chip = new St.BoxLayout({
                        orientation: Clutter.Orientation.HORIZONTAL,
                        style_class: 'mak-notch-file-chip',
                        reactive: true,
                        can_focus: true,
                        track_hover: true,
                        y_align: Clutter.ActorAlign.CENTER,
                    });

                    const icon = new St.Icon({
                        icon_name: file.iconName || 'text-x-generic-symbolic',
                        style_class: 'mak-notch-file-icon',
                        icon_size: 24,
                        y_align: Clutter.ActorAlign.CENTER,
                        reactive: true,
                    });
                    if (file.gicon) {
                        icon.gicon = file.gicon;
                    }
                    icon.connect('button-press-event', () => {
                        try {
                            Gio.AppInfo.launch_default_for_uri_async(file.uri, null, null, null);
                        } catch (e) {}
                        return Clutter.EVENT_STOP;
                    });
                    chip.add_child(icon);

                    const metaCol = new St.BoxLayout({
                        orientation: Clutter.Orientation.VERTICAL,
                        style_class: 'mak-notch-file-meta',
                        x_expand: true,
                        y_align: Clutter.ActorAlign.CENTER,
                        reactive: true,
                    });
                    const nameLabel = new St.Label({
                        text: file.name,
                        style_class: 'mak-notch-file-name',
                        reactive: true,
                    });
                    nameLabel.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
                    nameLabel.connect('button-press-event', () => {
                        try {
                            Gio.AppInfo.launch_default_for_uri_async(file.uri, null, null, null);
                        } catch (e) {}
                        return Clutter.EVENT_STOP;
                    });
                    metaCol.add_child(nameLabel);

                    if (file.sizeStr) {
                        const sizeLabel = new St.Label({
                            text: file.sizeStr,
                            style_class: 'mak-notch-file-size',
                            reactive: false,
                        });
                        metaCol.add_child(sizeLabel);
                    }
                    chip.add_child(metaCol);

                    // 1-Click Fast Clipboard Copy Button
                    const copyBtn = new St.Button({
                        style_class: 'mak-notch-file-copy-btn',
                        can_focus: true,
                        reactive: true,
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    const copyIcon = new St.Icon({
                        icon_name: 'edit-copy-symbolic',
                        style_class: 'mak-notch-file-copy-icon',
                        icon_size: 11,
                        reactive: false,
                    });
                    copyBtn.set_child(copyIcon);
                    copyBtn.connect('clicked', () => {
                        this._copyFileToClipboard(file);
                        copyIcon.icon_name = 'object-select-symbolic';
                        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => {
                            if (copyIcon && !copyIcon._destroyed) {
                                copyIcon.icon_name = 'edit-copy-symbolic';
                            }
                            return GLib.SOURCE_REMOVE;
                        });
                    });
                    chip.add_child(copyBtn);

                    const removeBtn = new St.Button({
                        style_class: 'mak-notch-file-remove-btn',
                        can_focus: true,
                        reactive: true,
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    removeBtn.set_child(new St.Icon({
                        icon_name: 'window-close-symbolic',
                        style_class: 'mak-notch-file-remove-icon',
                        icon_size: 12,
                        reactive: false,
                    }));
                    removeBtn.connect('clicked', () => {
                        this._stashedFiles.splice(i, 1);
                        this._renderTrayShelf();
                    });
                    chip.add_child(removeBtn);

                    chip._delegate = {
                        file,
                        getDragActor: () => {
                            const dragIcon = new St.Icon({
                                icon_name: file.iconName || 'text-x-generic-symbolic',
                                icon_size: 36,
                            });
                            if (file.gicon) dragIcon.gicon = file.gicon;
                            return dragIcon;
                        },
                        getDragActorSource: () => chip,
                    };

                    const draggable = DND.makeDraggable(chip, { restoreOnSuccess: true });
                    let selSource = null;
                    draggable.connect('drag-begin', () => {
                        this._activeDraggedFile = file;
                        this._copyFileToClipboard(file);
                        try {
                            const uriText = `${file.uri}\r\n`;
                            const bytes = new GLib.Bytes(new TextEncoder().encode(uriText));
                            selSource = Meta.SelectionSourceMemory.new('text/uri-list', bytes);
                            global.display.get_selection().set_owner(Meta.SelectionType.SELECTION_DND, selSource);
                        } catch (e) {
                            console.warn('[Mak Notch] DND drag-begin error:', e);
                        }
                    });
                    draggable.connect('drag-end', () => {
                        this._activeDraggedFile = null;
                        try {
                            if (selSource) {
                                global.display.get_selection().unset_owner(Meta.SelectionType.SELECTION_DND, selSource);
                                selSource = null;
                            }
                        } catch (e) {}
                    });

                    filesRow.add_child(chip);
                }

                filesScroll.set_child(filesRow);
                this._trayContentRow.add_child(filesScroll);

                const toolbar = new St.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                    style_class: 'mak-notch-shelf-side-toolbar',
                    y_align: Clutter.ActorAlign.CENTER,
                    x_align: Clutter.ActorAlign.CENTER,
                    reactive: true,
                });
                const countBadge = new St.Label({
                    text: `${this._stashedFiles.length} file${this._stashedFiles.length > 1 ? 's' : ''}`,
                    style_class: 'mak-notch-shelf-count-badge',
                    x_align: Clutter.ActorAlign.CENTER,
                });
                toolbar.add_child(countBadge);

                const addBtn = new St.Button({
                    label: '+ Paste',
                    style_class: 'mak-notch-shelf-paste-small-btn',
                    can_focus: true,
                    reactive: true,
                    x_align: Clutter.ActorAlign.CENTER,
                });
                addBtn.connect('clicked', () => {
                    this._pasteFromClipboard();
                });
                toolbar.add_child(addBtn);

                const clearBtn = new St.Button({
                    label: 'Clear',
                    style_class: 'mak-notch-shelf-clear-btn',
                    can_focus: true,
                    reactive: true,
                    x_align: Clutter.ActorAlign.CENTER,
                });
                clearBtn.connect('clicked', () => {
                    this._stashedFiles = [];
                    this._renderTrayShelf();
                });
                toolbar.add_child(clearBtn);

                this._trayContentRow.add_child(toolbar);
            }
        }

        _tryFetchDragPayload() {
            if (this._cachedDropPayload || this._isFetchingPayload) return;
            try {
                const selection = global.display?.get_selection();
                if (!selection) return;

                const mimetypes = selection.get_mimetypes(Meta.SelectionType.SELECTION_DND);
                if (!mimetypes || mimetypes.length === 0) return;

                const targetMime = mimetypes.includes('text/uri-list')
                    ? 'text/uri-list'
                    : (mimetypes.includes('text/plain') ? 'text/plain' : null);

                if (!targetMime) return;

                this._isFetchingPayload = true;
                const stream = Gio.MemoryOutputStream.new_resizable();
                selection.transfer_async(
                    Meta.SelectionType.SELECTION_DND,
                    targetMime,
                    -1,
                    stream,
                    null,
                    (sel, res) => {
                        try {
                            sel.transfer_finish(res);
                            stream.close(null);
                            const bytes = stream.steal_as_bytes();
                            const text = new TextDecoder().decode(bytes.toArray());
                            this._cachedDropPayload = text;
                            if (this._pendingDropCommit) {
                                this._pendingDropCommit = false;
                                this._addFilesFromUriList(this._cachedDropPayload);
                                this._cachedDropPayload = null;
                            }
                        } catch (err) {
                            // Transfer failed or cancelled
                        } finally {
                            this._isFetchingPayload = false;
                        }
                    }
                );
            } catch (e) {
                this._isFetchingPayload = false;
            }
        }

        _pasteFromClipboard() {
            try {
                const selection = global.display?.get_selection();
                if (!selection) return;

                const mimetypes = selection.get_mimetypes(Meta.SelectionType.SELECTION_CLIPBOARD);
                if (!mimetypes || mimetypes.length === 0) return;

                const targetMime = mimetypes.includes('text/uri-list')
                    ? 'text/uri-list'
                    : (mimetypes.includes('x-special/nautilus-clipboard')
                        ? 'x-special/nautilus-clipboard'
                        : (mimetypes.includes('text/plain') ? 'text/plain' : null));

                if (!targetMime) return;

                const stream = Gio.MemoryOutputStream.new_resizable();
                selection.transfer_async(
                    Meta.SelectionType.SELECTION_CLIPBOARD,
                    targetMime,
                    -1,
                    stream,
                    null,
                    (sel, res) => {
                        try {
                            sel.transfer_finish(res);
                            stream.close(null);
                            const bytes = stream.steal_as_bytes();
                            const text = new TextDecoder().decode(bytes.toArray());
                            this._addFilesFromUriList(text);
                        } catch (err) {
                            console.warn('[Mak Notch] Clipboard transfer error:', err);
                        }
                    }
                );
            } catch (e) {
                console.warn('[Mak Notch] Paste error:', e);
            }
        }

        _handleFileDrop(source, actor) {
            try {
                let handled = false;
                const selection = global.display.get_selection();
                const mimetypes = selection.get_mimetypes(Meta.SelectionType.SELECTION_DND);

                if (mimetypes && (mimetypes.includes('text/uri-list') || mimetypes.includes('text/plain'))) {
                    const targetMime = mimetypes.includes('text/uri-list') ? 'text/uri-list' : 'text/plain';
                    const stream = Gio.MemoryOutputStream.new_resizable();
                    selection.transfer_async(
                        Meta.SelectionType.SELECTION_DND,
                        targetMime,
                        -1,
                        stream,
                        null,
                        (sel, res) => {
                            try {
                                sel.transfer_finish(res);
                                stream.close(null);
                                const bytes = stream.steal_as_bytes();
                                const text = new TextDecoder().decode(bytes.toArray());
                                this._addFilesFromUriList(text);
                            } catch (err) {
                                console.warn('[Mak Notch] DND transfer finish error:', err);
                            }
                        }
                    );
                    handled = true;
                }

                if (!handled && source) {
                    if (source.file && typeof source.file.get_uri === 'function') {
                        this._addFileUri(source.file.get_uri());
                        handled = true;
                    } else if (source.uri) {
                        this._addFileUri(source.uri);
                        handled = true;
                    } else if (source.get_uri && typeof source.get_uri === 'function') {
                        this._addFileUri(source.get_uri());
                        handled = true;
                    }
                }

                return DND.DragDropResult.SUCCESS;
            } catch (e) {
                console.warn('[Mak Notch] Drop error:', e);
                return DND.DragDropResult.FAILURE;
            }
        }

        _addFilesFromUriList(text) {
            if (!text) return;
            const lines = text.split(/\r?\n/);
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                if (trimmed === 'x-special/nautilus-clipboard' || trimmed === 'copy' || trimmed === 'cut') continue;
                this._addFileUri(trimmed);
            }
        }

        _addFileUri(uri) {
            if (!uri) return;
            try {
                let fileUri = uri;
                if (!fileUri.includes('://')) {
                    fileUri = Gio.File.new_for_path(fileUri).get_uri();
                }

                if (this._stashedFiles.some(f => f.uri === fileUri)) return;

                const file = Gio.File.new_for_uri(fileUri);
                const basename = file.get_basename() || 'File';
                let iconName = 'text-x-generic-symbolic';
                let gicon = null;
                let sizeStr = '';

                try {
                    const info = file.query_info(
                        'standard::icon,standard::display-name,standard::size,standard::content-type',
                        Gio.FileQueryInfoFlags.NONE,
                        null
                    );
                    if (info) {
                        gicon = info.get_icon();
                        if (gicon && gicon.get_names && gicon.get_names().length > 0) {
                            iconName = gicon.get_names()[0];
                        }
                        const sz = info.get_size();
                        if (sz < 1024) sizeStr = `${sz} B`;
                        else if (sz < 1024 * 1024) sizeStr = `${Math.round(sz / 1024)} KB`;
                        else sizeStr = `${(sz / (1024 * 1024)).toFixed(1)} MB`;
                    }
                } catch (e) {}

                this._stashedFiles.push({
                    uri: fileUri,
                    path: file.get_path(),
                    name: basename,
                    iconName,
                    gicon,
                    sizeStr,
                });

                this._renderTrayShelf();
            } catch (e) {
                console.warn('[Mak Notch] Add file URI error:', e);
            }
        }

        _copyFileToClipboard(file) {
            if (!file) return;
            try {
                const uriText = `${file.uri}\r\n`;
                const bytes = new GLib.Bytes(new TextEncoder().encode(uriText));
                const selSource = Meta.SelectionSourceMemory.new('text/uri-list', bytes);
                global.display.get_selection().set_owner(Meta.SelectionType.SELECTION_CLIPBOARD, selSource);
            } catch (e) {}

            try {
                Gio.Subprocess.new(
                    ['wl-copy', '-t', 'text/uri-list', `${file.uri}\r\n`],
                    Gio.SubprocessFlags.NONE
                );
            } catch (e) {}
        }

        _findWindowAt(dropX, dropY) {
            try {
                const workspace = global.workspace_manager.get_active_workspace();
                const windows = global.display.get_tab_list(Meta.TabList.NORMAL, workspace);
                for (const win of windows) {
                    if (!win || win.is_hidden() || win.minimized) continue;
                    if (!win.showing_on_its_workspace()) continue;
                    const rect = win.get_frame_rect();
                    if (dropX >= rect.x && dropX <= rect.x + rect.width &&
                        dropY >= rect.y && dropY <= rect.y + rect.height) {
                        return win;
                    }
                }
            } catch (e) {
                console.warn('[Mak Notch] _findWindowAt error:', e);
            }
            return null;
        }

        _getNautilusLocationForWindow(win) {
            try {
                const bus = Gio.DBus.session;
                const reply = bus.call_sync(
                    'org.freedesktop.FileManager1',
                    '/org/freedesktop/FileManager1',
                    'org.freedesktop.DBus.Properties',
                    'Get',
                    new GLib.Variant('(ss)', ['org.freedesktop.FileManager1', 'OpenWindowsWithLocations']),
                    null,
                    Gio.DBusCallFlags.NONE,
                    400,
                    null
                );
                const winMap = reply.deepUnpack()[0].deepUnpack();
                if (winMap && typeof winMap === 'object') {
                    const keys = Object.keys(winMap);
                    if (keys.length === 1) {
                        const locs = winMap[keys[0]];
                        if (locs && locs.length > 0) return locs[0];
                    } else if (keys.length > 1) {
                        const title = win?.get_title() || '';
                        for (const k of keys) {
                            const locs = winMap[k];
                            if (locs && locs.length > 0) {
                                for (const loc of locs) {
                                    const folderName = decodeURIComponent(loc.split('/').filter(Boolean).pop() || '');
                                    if (folderName && title.toLowerCase().includes(folderName.toLowerCase())) {
                                        return loc;
                                    }
                                }
                            }
                        }
                        const firstLocs = winMap[keys[0]];
                        if (firstLocs && firstLocs.length > 0) return firstLocs[0];
                    }
                }
            } catch (e) {
                try {
                    const bus = Gio.DBus.session;
                    const reply = bus.call_sync(
                        'org.freedesktop.FileManager1',
                        '/org/freedesktop/FileManager1',
                        'org.freedesktop.DBus.Properties',
                        'Get',
                        new GLib.Variant('(ss)', ['org.freedesktop.FileManager1', 'OpenLocations']),
                        null,
                        Gio.DBusCallFlags.NONE,
                        400,
                        null
                    );
                    const locs = reply.deepUnpack()[0].deepUnpack();
                    if (locs && locs.length > 0) return locs[0];
                } catch (err) {}
            }
            return null;
        }

        _copyFileToDestination(srcUri, destUri) {
            try {
                const bus = Gio.DBus.session;
                bus.call(
                    'org.gnome.Nautilus',
                    '/org/gnome/Nautilus/FileOperations2',
                    'org.gnome.Nautilus.FileOperations2',
                    'CopyURIs',
                    new GLib.Variant('(assa{sv})', [[srcUri], destUri, {}]),
                    null,
                    Gio.DBusCallFlags.NONE,
                    -1,
                    null,
                    (conn, res) => {
                        try {
                            conn.call_finish(res);
                        } catch (err) {
                            this._fallbackFileCopy(srcUri, destUri);
                        }
                    }
                );
            } catch (e) {
                this._fallbackFileCopy(srcUri, destUri);
            }
        }

        _fallbackFileCopy(srcUri, destUri) {
            try {
                const srcFile = Gio.File.new_for_uri(srcUri);
                const destFolder = Gio.File.new_for_uri(destUri);
                const destFile = destFolder.get_child(srcFile.get_basename());
                srcFile.copy_async(
                    destFile,
                    Gio.FileCopyFlags.OVERWRITE,
                    GLib.PRIORITY_DEFAULT,
                    null,
                    null,
                    (f, res) => {
                        try {
                            f.copy_finish(res);
                        } catch (e) {
                            console.warn('[Mak Notch] Fallback copy error:', e);
                        }
                    }
                );
            } catch (e) {
                console.warn('[Mak Notch] Fallback copy exception:', e);
            }
        }

        _handleFileDropOutside(file, dropX, dropY) {
            if (!file) return;

            // Always ensure the file is loaded onto clipboard
            this._copyFileToClipboard(file);

            const win = this._findWindowAt(dropX, dropY);
            if (win) {
                const wmClass = (win.get_wm_class && win.get_wm_class()) || '';
                const gtkAppId = (win.get_gtk_application_id && win.get_gtk_application_id()) || '';
                const isNautilus = wmClass.toLowerCase().includes('nautilus') || gtkAppId.includes('Nautilus');

                if (isNautilus) {
                    const destUri = this._getNautilusLocationForWindow(win);
                    if (destUri) {
                        this._copyFileToDestination(file.uri, destUri);
                        return;
                    }
                }
            } else {
                // Pointer is over the desktop background (no window hit)
                const desktopPath = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ||
                                    (GLib.get_home_dir() + '/Desktop');
                const destUri = Gio.File.new_for_path(desktopPath).get_uri();
                this._copyFileToDestination(file.uri, destUri);
            }
        }

        _buildNotificationBox() {
            this._notificationBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-island-notification-box',
                width: EXPANDED_WIDTH,
                height: EXPANDED_HEIGHT,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.CENTER,
                visible: false,
                opacity: 0,
                reactive: true,
            });

            // Left: High-resolution app / notification icon container
            const iconFrame = new St.Bin({
                style_class: 'mak-notch-notif-icon-box',
                width: 52,
                height: 52,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                reactive: true,
            });
            this._notifIcon = new St.Icon({
                icon_name: 'dialog-information-symbolic',
                style_class: 'mak-notch-notif-icon',
                icon_size: 28,
            });
            iconFrame.set_child(this._notifIcon);
            iconFrame.connect('button-press-event', () => {
                if (this._activeNotification && !this._activeNotification._destroyed) {
                    try { this._activeNotification.activate(); } catch (e) {}
                }
                this._dismissNotification();
                return Clutter.EVENT_STOP;
            });
            this._notificationBox.add_child(iconFrame);

            // Center: App title, time, headline, and message body
            const textCol = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mak-notch-notif-text-col',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
                reactive: true,
            });

            const metaRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mak-notch-notif-header-row',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._notifAppLabel = new St.Label({
                text: 'NOTIFICATION',
                style_class: 'mak-notch-notif-app-label',
            });
            this._notifDotLabel = new St.Label({
                text: '·',
                style_class: 'mak-notch-notif-dot-label',
            });
            this._notifTimeLabel = new St.Label({
                text: 'now',
                style_class: 'mak-notch-notif-time-label',
            });
            metaRow.add_child(this._notifAppLabel);
            metaRow.add_child(this._notifDotLabel);
            metaRow.add_child(this._notifTimeLabel);
            textCol.add_child(metaRow);

            this._notifTitleLabel = new St.Label({
                text: '',
                style_class: 'mak-notch-notif-title',
            });
            this._notifTitleLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            textCol.add_child(this._notifTitleLabel);

            this._notifBodyLabel = new St.Label({
                text: '',
                style_class: 'mak-notch-notif-body',
            });
            this._notifBodyLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            this._notifBodyLabel.clutter_text.line_wrap = true;
            textCol.add_child(this._notifBodyLabel);

            textCol.connect('button-press-event', () => {
                if (this._activeNotification && !this._activeNotification._destroyed) {
                    try { this._activeNotification.activate(); } catch (e) {}
                }
                this._dismissNotification();
                return Clutter.EVENT_STOP;
            });

            this._notificationBox.add_child(textCol);

            // Right: Clean rounded Apple-style capsule action buttons
            const actionsCol = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mak-notch-notif-action-col',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.END,
                reactive: true,
            });

            const openBtn = new St.Button({
                label: 'Open',
                style_class: 'mak-notch-notif-btn primary',
                can_focus: true,
                reactive: true,
            });
            openBtn.connect('clicked', () => {
                if (this._activeNotification && !this._activeNotification._destroyed) {
                    try { this._activeNotification.activate(); } catch (e) {}
                }
                this._dismissNotification();
            });
            actionsCol.add_child(openBtn);

            const dismissBtn = new St.Button({
                label: 'Dismiss',
                style_class: 'mak-notch-notif-btn',
                can_focus: true,
                reactive: true,
            });
            dismissBtn.connect('clicked', () => {
                if (this._activeNotification && !this._activeNotification._destroyed) {
                    try { this._activeNotification.destroy(); } catch (e) {}
                }
                this._dismissNotification();
            });
            actionsCol.add_child(dismissBtn);

            this._notificationBox.add_child(actionsCol);
        }

        _setupNotifications() {
            if (!Main.messageTray) return;

            this._blockNativeBanners();

            const sources = Main.messageTray.getSources();
            for (const s of sources) {
                this._hookSource(s);
            }

            this._sourceAddedId = Main.messageTray.connect('source-added', (tray, source) => {
                this._hookSource(source);
            });
        }

        _blockNativeBanners() {
            if (!Main.messageTray) return;
            try {
                this._origBannerBlockedProp = Object.getOwnPropertyDescriptor(Main.messageTray, 'bannerBlocked');
                Object.defineProperty(Main.messageTray, 'bannerBlocked', {
                    get: () => true,
                    set: (_v) => {},
                    configurable: true,
                    enumerable: true,
                });
                Main.messageTray._bannerBlocked = true;
                Main.messageTray.visible = false;
            } catch (e) {
                console.warn('[Mak Notch] Could not override bannerBlocked:', e);
            }
        }

        _unblockNativeBanners() {
            if (!Main.messageTray) return;
            try {
                delete Main.messageTray.bannerBlocked;
                if (this._origBannerBlockedProp) {
                    Object.defineProperty(Main.messageTray, 'bannerBlocked', this._origBannerBlockedProp);
                }
                Main.messageTray._bannerBlocked = false;
                Main.messageTray.bannerBlocked = false;
            } catch (e) {}
        }

        _hookSource(source) {
            if (!source || this._hookedSources.has(source)) return;
            this._hookedSources.add(source);

            source.connectObject(
                'notification-added', (src, notif) => {
                    this._onNotificationReceived(src, notif);
                },
                'notification-request-banner', (src, notif) => {
                    this._onNotificationReceived(src, notif);
                },
                'destroy', () => {
                    this._hookedSources.delete(source);
                },
                this
            );
        }

        _onNotificationReceived(source, notification) {
            if (!notification) return;
            const now = GLib.get_monotonic_time();
            if (this._lastNotif === notification && (now - this._lastNotifTime < 1000000)) {
                return;
            }
            this._lastNotif = notification;
            this._lastNotifTime = now;

            const title = notification.title || 'Notification';
            const body = notification.body || notification.bannerBodyText || '';
            const appName = source?.title || (source?.app ? source.app.get_name() : 'System');

            let gicon = notification.gicon || null;
            let iconName = notification.iconName || '';
            if (!gicon && !iconName) {
                if (source?.icon) gicon = source.icon;
                else if (source?.iconName) iconName = source.iconName;
                else iconName = 'dialog-information-symbolic';
            }

            const data = {
                source,
                notification,
                appName,
                title,
                body,
                gicon,
                iconName,
            };

            this._showNotificationCard(data);
        }

        _showNotificationCard(data) {
            if (this._activeNotifDestroyId && this._activeNotification) {
                try { this._activeNotification.disconnect(this._activeNotifDestroyId); } catch (e) {}
                this._activeNotifDestroyId = 0;
            }
            this._activeNotification = data.notification;
            if (this._activeNotification) {
                this._activeNotifDestroyId = this._activeNotification.connect('destroy', () => {
                    this._activeNotification = null;
                    this._activeNotifDestroyId = 0;
                });
            }

            if (this._notifAppLabel) this._notifAppLabel.set_text(data.appName || 'Notification');
            if (this._notifTitleLabel) this._notifTitleLabel.set_text(data.title || '');
            if (this._notifBodyLabel) {
                this._notifBodyLabel.set_text(data.body || '');
                this._notifBodyLabel.visible = !!data.body;
            }

            if (this._notifIcon) {
                if (data.gicon) {
                    this._notifIcon.gicon = data.gicon;
                } else {
                    this._notifIcon.icon_name = data.iconName || 'dialog-information-symbolic';
                }
            }

            if (this._notifTimeoutId) {
                GLib.Source.remove(this._notifTimeoutId);
                this._notifTimeoutId = 0;
            }

            if (this._state === 'notification') {
                this._notificationBox.ease({
                    opacity: 255,
                    duration: 100,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
                this._scheduleNotifDismiss(5500);
                return;
            }

            if (this._state === 'expanded') {
                this._state = 'notification';
                this.remove_all_transitions();
                this._expandedBox.remove_all_transitions();
                this._collapsedBox.remove_all_transitions();
                this._notificationBox.remove_all_transitions();
                if (this._nookContentRow) this._nookContentRow.visible = false;
                if (this._trayContentRow) this._trayContentRow.visible = false;
                this._expandedBox.visible = false;
                this._expandedBox.opacity = 0;
                this._collapsedBox.visible = false;
                this._collapsedBox.opacity = 0;
                this._notificationBox.visible = true;
                this._notificationBox.opacity = 0;
                this._notificationBox.ease({
                    opacity: 255,
                    duration: 150,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
                this._scheduleNotifDismiss(5500);
                return;
            }

            // Authentic 6-Step Morph Animation
            this._isMorphing = true;
            this._state = 'notification';
            this.add_style_class_name('expanded');

            this.remove_all_transitions();
            this._pill.remove_all_transitions();
            if (this._bgCanvas) this._bgCanvas.remove_all_transitions();
            this._collapsedBox.remove_all_transitions();
            this._expandedBox.remove_all_transitions();
            this._notificationBox.remove_all_transitions();

            this._expandedBox.visible = false;
            this._expandedBox.opacity = 0;
            this._notificationBox.visible = false;
            this._notificationBox.opacity = 0;
            this._hudBox.visible = false;

            this._bgCanvas?.queue_repaint();

            // STEP 1: Date text fades out
            this._collapsedBox.ease({
                opacity: 0,
                duration: 90,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    this._collapsedBox.visible = false;

                    // STEP 2: Background morphs bigger
                    this._animateTo(EXPANDED_WIDTH, EXPANDED_HEIGHT, 280, () => {
                        // STEP 3: Notification card fades in
                        if (this._state === 'notification') {
                            this._notificationBox.visible = true;
                            this._notificationBox.opacity = 0;
                            this._notificationBox.ease({
                                opacity: 255,
                                duration: 140,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onComplete: () => {
                                    this._isMorphing = false;
                                    this._scheduleNotifDismiss(5500);
                                },
                            });
                        } else {
                            this._isMorphing = false;
                        }
                    });
                },
            });
        }

        _scheduleNotifDismiss(timeoutMs = 5500) {
            if (this._notifTimeoutId) {
                GLib.Source.remove(this._notifTimeoutId);
                this._notifTimeoutId = 0;
            }
            this._notifDismissPending = false;
            this._notifTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeoutMs, () => {
                this._notifTimeoutId = 0;
                if (this.hover) {
                    this._notifDismissPending = true;
                } else {
                    this._dismissNotification();
                }
                return GLib.SOURCE_REMOVE;
            });
        }

        _dismissNotification() {
            if (this._notifTimeoutId) {
                GLib.Source.remove(this._notifTimeoutId);
                this._notifTimeoutId = 0;
            }
            if (this._state !== 'notification') return;
            this._isMorphing = true;
            this._state = 'collapsed';
            this.remove_style_class_name('expanded');

            const isRecording = this._isRecording;
            const isPlaying = this._activePlayer && this._activePlayer.status === 'Playing';
            const targetW = isRecording
                ? COLLAPSED_WIDTH_RECORDING
                : (isPlaying ? COLLAPSED_WIDTH_MEDIA : COLLAPSED_WIDTH);

            this.remove_all_transitions();
            this._pill.remove_all_transitions();
            if (this._bgCanvas) this._bgCanvas.remove_all_transitions();
            this._collapsedBox.remove_all_transitions();
            this._expandedBox.remove_all_transitions();
            this._notificationBox.remove_all_transitions();

            this._collapsedBox.visible = false;
            this._collapsedBox.opacity = 0;

            // STEP 4: Notification card fades out
            this._notificationBox.ease({
                opacity: 0,
                duration: 90,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    this._notificationBox.visible = false;
                    this._expandedBox.visible = false;
                    this._expandedBox.opacity = 0;
                    this._activeNotification = null;

                    if (this._collapsedBox) {
                        this._collapsedBox.width = targetW;
                    }

                    // STEP 5: Background morphs small
                    this._animateTo(targetW, COLLAPSED_HEIGHT, 250, () => {
                        this._bgCanvas?.queue_repaint();

                        // STEP 6: Date / Media / Recording text fades in
                        if (this._state === 'collapsed') {
                            this._hudBox.visible = false;
                            this._collapsedBox.visible = true;
                            this._collapsedBox.opacity = 0;

                            if (this._isRecording) {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = true;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
                            } else if (isPlaying) {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = false;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = true;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                            } else {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = false;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = true;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
                            }

                            this._collapsedBox.ease({
                                opacity: 255,
                                duration: 120,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onComplete: () => {
                                    this._isMorphing = false;
                                    if (this.hover && !this._isDragHoveringNotch) {
                                        this._expand();
                                    }
                                },
                            });
                        } else {
                            this._isMorphing = false;
                        }
                    });
                },
            });
        }

        _sendMediaCommand(action) {
            const player = this._activePlayer;
            const busName = player?.busName;

            // Immediate optimistic UI update
            if (action === 'PlayPause' && this._playPauseIcon) {
                const wasPlaying = (player?.status === 'Playing');
                const willPlay = !wasPlaying;
                if (player) player.status = willPlay ? 'Playing' : 'Paused';
                this._playPauseIcon.icon_name = willPlay
                    ? 'media-playback-pause-symbolic'
                    : 'media-playback-start-symbolic';
                if (willPlay) this._startWaveAnimation();
                else this._stopWaveAnimation();
            }

            if (busName && this._dbusConnection) {
                this._dbusConnection.call(
                    busName,
                    '/org/mpris/MediaPlayer2',
                    'org.mpris.MediaPlayer2.Player',
                    action,
                    null,
                    null,
                    Gio.DBusCallFlags.NONE,
                    -1,
                    null,
                    (conn, res) => {
                        try {
                            conn.call_finish(res);
                        } catch (err) {
                            this._fallbackPlayerctl(action, busName);
                        }
                    }
                );
            } else {
                this._fallbackPlayerctl(action, busName);
            }
        }

        _fallbackPlayerctl(action, busName) {
            let cmdAction = 'play-pause';
            if (action === 'Next') cmdAction = 'next';
            else if (action === 'Previous') cmdAction = 'previous';

            let cmd = `playerctl ${cmdAction}`;
            if (busName) {
                const cleanName = busName.replace('org.mpris.MediaPlayer2.', '');
                cmd = `playerctl -p "${cleanName}" ${cmdAction} || playerctl ${cmdAction}`;
            }

            try {
                GLib.spawn_command_line_async(cmd);
            } catch (e) {}
        }

        _updateCalendar() {
            try {
                const now = GLib.DateTime.new_now_local();
                const monthStr = now.format('%b');
                this._calMonthLabel.set_text(monthStr);

                const currentDow = now.get_day_of_week(); // 1 = Mon, 7 = Sun
                const mondayOffset = -(currentDow - 1);
                const mondayDate = now.add_days(mondayOffset);

                const dayLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

                for (let i = 0; i < 7; i++) {
                    const dayDate = mondayDate.add_days(i);
                    const dayNum = dayDate.get_day_of_month();
                    const isToday = (i === (currentDow - 1));

                    const dayBox = this._calDayWidgets[i];
                    if (dayBox) {
                        dayBox._letterLabel.set_text(dayLetters[i]);
                        dayBox._numLabel.set_text(`${dayNum < 10 ? '0' : ''}${dayNum}`);
                        if (isToday) {
                            dayBox.add_style_class_name('today');
                        } else {
                            dayBox.remove_style_class_name('today');
                        }
                    }
                }

                // Collapsed Date: Single unified date in proper format (e.g. "Mon, 26 Oct")
                const dow = now.format('%a');
                const dayNum = now.get_day_of_month();
                const month = now.format('%b');
                if (this._collapsedDateLabel) {
                    this._collapsedDateLabel.set_text(`${dow}, ${dayNum} ${month}`);
                }
            } catch (e) {
                console.warn('[Mak Notch] Calendar update error:', e);
            }
        }

        _updateBatteryInfo() {
            try {
                if (this._displayDevice) {
                    const pct = Math.round(this._displayDevice.percentage);
                    const state = this._displayDevice.state;
                    const isCharging = (state === UPower.DeviceState.CHARGING || state === UPower.DeviceState.FULLY_CHARGED);
                    this._batteryPercentage = pct;
                    this._batteryIsCharging = isCharging;

                    if (this._expandedBatteryPct) this._expandedBatteryPct.set_text(`${pct}%`);
                    if (this._expandedBatteryState) this._expandedBatteryState.set_text(isCharging ? 'Charging' : 'On Battery');

                    if (this._batIcon) {
                        const level = Math.max(10, Math.min(100, Math.floor(pct / 10) * 10));
                        this._batIcon.icon_name = isCharging
                            ? `battery-level-${level}-charging-symbolic`
                            : `battery-level-${level}-symbolic`;
                    }
                } else {
                    if (this._expandedBatteryPct) this._expandedBatteryPct.set_text('100%');
                    if (this._expandedBatteryState) this._expandedBatteryState.set_text('Connected');
                }
            } catch (e) {
                console.warn('[Mak Notch] Battery update error:', e);
            }
        }

        _setupMpris() {
            try {
                this._mprisNodeInfo = Gio.DBusNodeInfo.new_for_xml(MPRIS_PLAYER_IFACE_XML);
                this._mprisPlayerIface = this._mprisNodeInfo.interfaces.find(i => i.name === 'org.mpris.MediaPlayer2.Player');

                // 1. Subscribe to NameOwnerChanged to detect all browser and native players starting/stopping
                this._mprisSubId = this._dbusConnection.signal_subscribe(
                    'org.freedesktop.DBus',
                    'org.freedesktop.DBus',
                    'NameOwnerChanged',
                    '/org/freedesktop/DBus',
                    null,
                    Gio.DBusSignalFlags.NONE,
                    (conn, sender, path, iface, signal, params) => {
                        try {
                            const [name, oldOwner, newOwner] = params.deep_unpack();
                            if (name && name.startsWith('org.mpris.MediaPlayer2.')) {
                                if (newOwner && !oldOwner) {
                                    this._addMprisPlayer(name);
                                } else if (!newOwner && oldOwner) {
                                    this._removeMprisPlayer(name);
                                } else if (newOwner && oldOwner) {
                                    this._addMprisPlayer(name);
                                }
                            }
                        } catch (e) {}
                    }
                );

                // 2. Scan currently active MPRIS bus names on the session bus
                this._dbusConnection.call(
                    'org.freedesktop.DBus',
                    '/org/freedesktop/DBus',
                    'org.freedesktop.DBus',
                    'ListNames',
                    null,
                    null,
                    Gio.DBusCallFlags.NONE,
                    -1,
                    null,
                    (conn, res) => {
                        try {
                            const reply = conn.call_finish(res);
                            const [names] = reply.deep_unpack();
                            for (const name of names) {
                                if (name.startsWith('org.mpris.MediaPlayer2.')) {
                                    this._addMprisPlayer(name);
                                }
                            }
                        } catch (e) {
                            console.warn('[Mak Notch] ListNames failed:', e);
                        }
                    }
                );
            } catch (err) {
                console.warn('[Mak Notch] Could not init direct DBus MPRIS listener:', err);
            }
        }

        _addMprisPlayer(busName) {
            if (!busName || this._mprisPlayers.has(busName)) return;

            Gio.DBusProxy.new(
                this._dbusConnection,
                Gio.DBusProxyFlags.NONE,
                this._mprisPlayerIface,
                busName,
                '/org/mpris/MediaPlayer2',
                'org.mpris.MediaPlayer2.Player',
                null,
                (conn, res) => {
                    try {
                        const proxy = Gio.DBusProxy.new_finish(res);
                        proxy._busName = busName;

                        proxy._propId = proxy.connect('g-properties-changed', () => {
                            this._selectAndApplyBestPlayer();
                        });

                        this._mprisPlayers.set(busName, proxy);
                        this._selectAndApplyBestPlayer();
                    } catch (e) {
                        console.warn(`[Mak Notch] Failed to connect to ${busName}:`, e);
                    }
                }
            );
        }

        _removeMprisPlayer(busName) {
            if (!busName || !this._mprisPlayers.has(busName)) return;
            const proxy = this._mprisPlayers.get(busName);
            try {
                if (proxy._propId) proxy.disconnect(proxy._propId);
            } catch (e) {}
            this._mprisPlayers.delete(busName);
            this._selectAndApplyBestPlayer();
        }

        _extractPlayerData(proxy) {
            if (!proxy) return null;
            let status = 'Stopped';
            try {
                const statusVal = proxy.get_cached_property('PlaybackStatus');
                if (statusVal) status = statusVal.unpack();
                else if (proxy.PlaybackStatus) status = proxy.PlaybackStatus;
            } catch (e) {}

            let title = '';
            let artist = '';
            let album = '';
            let artUrl = '';

            try {
                const metaVal = proxy.get_cached_property('Metadata');
                const meta = metaVal ? metaVal.deep_unpack() : (proxy.Metadata || {});
                if (meta) {
                    const rawTitle = _smartUnpack(meta['xesam:title']);
                    if (rawTitle && typeof rawTitle === 'string') title = rawTitle;

                    const rawArtist = _smartUnpack(meta['xesam:artist']);
                    if (Array.isArray(rawArtist)) {
                        artist = rawArtist.join(', ');
                    } else if (typeof rawArtist === 'string') {
                        artist = rawArtist;
                    }

                    const rawAlbum = _smartUnpack(meta['xesam:album']);
                    if (rawAlbum && typeof rawAlbum === 'string') album = rawAlbum;

                    const rawArt = _smartUnpack(meta['mpris:artUrl']);
                    if (rawArt && typeof rawArt === 'string') artUrl = rawArt;
                }
            } catch (e) {}

            let appName = '';
            try {
                const idVal = proxy.get_cached_property('Identity');
                if (idVal) appName = idVal.unpack();
                else if (proxy.Identity) appName = proxy.Identity;
            } catch (e) {}

            if (!appName) {
                const bus = proxy._busName || '';
                if (bus.includes('chromium') || bus.includes('chrome')) appName = 'Google Chrome';
                else if (bus.includes('firefox')) appName = 'Firefox';
                else if (bus.includes('spotify')) appName = 'Spotify';
                else if (bus.includes('vlc')) appName = 'VLC';
                else if (bus.includes('amberol')) appName = 'Amberol';
                else appName = 'Media Player';
            }

            return {
                proxy,
                busName: proxy._busName,
                status,
                trackTitle: title,
                trackArtists: artist ? [artist] : [],
                trackAlbum: album,
                trackCoverUrl: artUrl,
                appName,
                playPause: () => {
                    this._sendMediaCommand('PlayPause');
                },
                next: () => {
                    this._sendMediaCommand('Next');
                },
                previous: () => {
                    this._sendMediaCommand('Previous');
                },
            };
        }

        _selectAndApplyBestPlayer() {
            const list = [];
            for (const proxy of this._mprisPlayers.values()) {
                const data = this._extractPlayerData(proxy);
                if (data) list.push(data);
            }

            let best = null;
            // 1. Actively playing with title
            for (const p of list) {
                if (p.status === 'Playing' && p.trackTitle && p.trackTitle !== 'Unknown title') {
                    best = p;
                    break;
                }
            }
            // 2. Actively playing (any)
            if (!best) {
                for (const p of list) {
                    if (p.status === 'Playing') {
                        best = p;
                        break;
                    }
                }
            }
            // 3. Paused with title
            if (!best) {
                for (const p of list) {
                    if (p.status === 'Paused' && p.trackTitle && p.trackTitle !== 'Unknown title') {
                        best = p;
                        break;
                    }
                }
            }
            // 4. Any with title
            if (!best) {
                for (const p of list) {
                    if (p.trackTitle && p.trackTitle !== 'Unknown title') {
                        best = p;
                        break;
                    }
                }
            }
            // 5. Fallback first
            if (!best && list.length > 0) {
                best = list[0];
            }

            this._activePlayerData = best;
            this._updateMediaInfo();
        }

        _updateMediaInfo() {
            const p = this._activePlayerData;
            if (!p) {
                this._updateIdleState();
                return;
            }

            const title = p.trackTitle || '';
            const artists = p.trackArtists?.join(', ') || '';
            const isPlaying = p.status === 'Playing';
            const appName = p.appName || 'Web Browser';

            if (!title || title === 'Unknown title') {
                if (isPlaying) {
                    this._collapsedDateLabel.visible = false;
                    this._collapsedMediaBox.visible = true;
                    this._collapsedTrackTitle.visible = true;
                    this._collapsedTrackTitle.set_text(appName);

                    this._expandedTitle.set_text(appName);
                    this._expandedArtist.set_text('Audio Playing');
                    this._expandedAlbum.set_text(appName);
                } else {
                    this._updateIdleState();
                    return;
                }
            } else {
                if (isPlaying) {
                    this._collapsedDateLabel.visible = false;
                    this._collapsedMediaBox.visible = true;
                    this._collapsedTrackTitle.visible = true;
                    this._collapsedTrackTitle.set_text(`${title}${artists ? ` · ${artists}` : ''}`);
                } else {
                    this._collapsedDateLabel.visible = true;
                    this._collapsedMediaBox.visible = false;
                    this._updateCalendar();
                }

                this._expandedTitle.set_text(title);
                this._expandedArtist.set_text(artists || appName);
                this._expandedAlbum.set_text(p.trackAlbum || appName);
            }

            // Cover Art with instant local file / cached URL support
            this._setCoverArt(p.trackCoverUrl);

            // Play/Pause icon
            if (this._playPauseIcon) {
                this._playPauseIcon.icon_name = isPlaying
                    ? 'media-playback-pause-symbolic'
                    : 'media-playback-start-symbolic';
            }

            if (isPlaying) {
                this._startWaveAnimation();
            } else {
                this._stopWaveAnimation();
            }

            if (this._state === 'collapsed') {
                const targetW = isPlaying ? COLLAPSED_WIDTH_MEDIA : COLLAPSED_WIDTH;
                if (this._collapsedBox) {
                    this._collapsedBox.width = targetW;
                }
                this._animateTo(targetW, COLLAPSED_HEIGHT, 180);
            }
        }

        _setCoverArt(artUrl) {
            if (!this._coverBox) return;

            if (!artUrl) {
                this._coverBox.style = 'border-radius: 10px; background-color: rgba(255, 255, 255, 0.08);';
                this._coverBox.set_child(this._coverIcon);
                return;
            }

            // Chrome stores album art in /tmp/.com.google.Chrome.*
            // Copy it to user cache so it is persistent and accessible
            if (artUrl.startsWith('file:///tmp/.com.google.Chrome.') || artUrl.startsWith('/tmp/.com.google.Chrome.')) {
                try {
                    const srcUri = artUrl.startsWith('file://') ? artUrl : Gio.File.new_for_path(artUrl).get_uri();
                    const srcFile = Gio.File.new_for_uri(srcUri);
                    const cacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mak', 'art']);
                    GLib.mkdir_with_parents(cacheDir, 0o755);
                    const hash = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, srcUri, -1);
                    const destFile = Gio.File.new_for_path(GLib.build_filenamev([cacheDir, `${hash}.png`]));
                    srcFile.copy(destFile, Gio.FileCopyFlags.OVERWRITE, null, null);
                    if (destFile.query_exists(null)) {
                        artUrl = destFile.get_uri();
                    }
                } catch (e) {}
            }

            if (artUrl.startsWith('file://') || artUrl.startsWith('/')) {
                const uri = artUrl.startsWith('file://') ? artUrl : Gio.File.new_for_path(artUrl).get_uri();
                this._coverBox.set_child(null);
                this._coverBox.style = `background-image: url("${uri}"); background-size: cover; border-radius: 10px;`;
                return;
            }

            if (artUrl.startsWith('http://') || artUrl.startsWith('https://')) {
                const cacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mak', 'art']);
                try { GLib.mkdir_with_parents(cacheDir, 0o755); } catch (e) {}
                const hash = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, artUrl, -1);
                const cachePath = GLib.build_filenamev([cacheDir, `${hash}.jpg`]);
                const cacheFile = Gio.File.new_for_path(cachePath);

                if (cacheFile.query_exists(null)) {
                    this._coverBox.set_child(null);
                    this._coverBox.style = `background-image: url("${cacheFile.get_uri()}"); background-size: cover; border-radius: 10px;`;
                    return;
                }

                // Download asynchronously
                try {
                    const remoteFile = Gio.File.new_for_uri(artUrl);
                    remoteFile.load_contents_async(null, (file, res) => {
                        try {
                            const [success, contents] = file.load_contents_finish(res);
                            if (success && contents) {
                                cacheFile.replace_contents_bytes_async(
                                    new GLib.Bytes(contents),
                                    null,
                                    false,
                                    Gio.FileCreateFlags.REPLACE_DESTINATION,
                                    null,
                                    (obj, writeRes) => {
                                        try {
                                            const [written] = obj.replace_contents_finish(writeRes);
                                            if (written && this._activePlayerData?.trackCoverUrl === artUrl) {
                                                this._coverBox.set_child(null);
                                                this._coverBox.style = `background-image: url("${cacheFile.get_uri()}"); background-size: cover; border-radius: 10px;`;
                                            }
                                        } catch (e) {}
                                    }
                                );
                            }
                        } catch (e) {}
                    });
                } catch (e) {}

                this._coverBox.style = 'border-radius: 10px; background-color: rgba(255, 255, 255, 0.08);';
                this._coverBox.set_child(this._coverIcon);
            }
        }

        _updateIdleState() {
            this._stopWaveAnimation();
            if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
            if (this._collapsedDateLabel) this._collapsedDateLabel.visible = true;
            this._updateCalendar();

            this._expandedTitle.set_text('No Media Playing');
            this._expandedAlbum.set_text('Web Browser');
            this._expandedArtist.set_text('Ready to play');
            this._setCoverArt(null);
            if (this._playPauseIcon) {
                this._playPauseIcon.icon_name = 'media-playback-start-symbolic';
            }

            if (this._state === 'collapsed') {
                this._animateTo(COLLAPSED_WIDTH, COLLAPSED_HEIGHT, 180);
            }
        }

        _startWaveAnimation() {
            if (this._waveTimerId) return;
            const heights = [
                [4, 10, 6, 12],
                [9, 4, 11, 7],
                [12, 9, 5, 10],
                [7, 12, 9, 4],
            ];
            this._waveTimerId = GLib.timeout_add(GLib.PRIORITY_LOW, 140, () => {
                this._waveStep = (this._waveStep + 1) % heights.length;
                const pattern = heights[this._waveStep];
                this._waveBars.forEach((bar, idx) => {
                    bar.style = `height: ${pattern[idx]}px;`;
                });
                return GLib.SOURCE_CONTINUE;
            });
        }

        _stopWaveAnimation() {
            if (this._waveTimerId) {
                GLib.Source.remove(this._waveTimerId);
                this._waveTimerId = 0;
            }
            this._waveBars.forEach(bar => {
                bar.style = 'height: 4px;';
            });
        }

        _setupOsdHook() {
            if (!Main.osdWindowManager) return;
            this._origOsdShow = Main.osdWindowManager.show;
            const self = this;

            Main.osdWindowManager.show = function(icon, label, levels) {
                try {
                    if (levels && levels.length > 0) {
                        const pIdx = Main.layoutManager.primaryIndex;
                        const lvl = levels[pIdx] || levels[0];
                        if (lvl && typeof lvl.level === 'number') {
                            const frac = lvl.maxLevel > 0 ? (lvl.level / lvl.maxLevel) : lvl.level;
                            self._showHUD(icon, Math.round(frac * 100));
                        }
                    }
                } catch (e) {
                    console.warn('[Mak Notch] OSD hook error:', e);
                }
                return self._origOsdShow.apply(this, arguments);
            };
        }

        _showHUD(icon, percent) {
            if (this._hudTimeoutId) {
                GLib.Source.remove(this._hudTimeoutId);
                this._hudTimeoutId = 0;
            }

            if (typeof icon === 'string') {
                this._hudIcon.icon_name = icon;
            } else if (icon instanceof Gio.Icon) {
                this._hudIcon.gicon = icon;
            } else {
                this._hudIcon.icon_name = 'audio-volume-high-symbolic';
            }

            this._hudPercentLabel.set_text(`${percent}%`);
            const trackWidth = 140;
            const fillWidth = Math.max(4, Math.round((percent / 100) * trackWidth));
            this._hudFill.style = `width: ${fillWidth}px;`;

            this.visible = true;
            this._collapsedBox.visible = false;
            this._expandedBox.visible = false;
            this._hudBox.visible = true;
            this._state = 'hud';

            this._animateTo(HUD_WIDTH, HUD_HEIGHT, 180);

            this._hudTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1800, () => {
                this._hudTimeoutId = 0;
                this._hudBox.visible = false;
                this._collapsedBox.visible = true;
                this._state = 'collapsed';
                const hasMedia = this._activePlayer && (this._activePlayer.status === 'Playing' || (this._activePlayer.trackTitle && this._activePlayer.trackTitle !== 'Unknown title'));
                const targetW = hasMedia ? COLLAPSED_WIDTH_MEDIA : COLLAPSED_WIDTH;
                this._animateTo(targetW, COLLAPSED_HEIGHT, 200);
                return GLib.SOURCE_REMOVE;
            });
        }

        _expand() {
            if (this._state === 'expanded') return;
            this._isMorphing = true;

            if (this._morphSafetyId) {
                GLib.Source.remove(this._morphSafetyId);
                this._morphSafetyId = 0;
            }
            this._morphSafetyId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
                this._morphSafetyId = 0;
                this._isMorphing = false;
                return GLib.SOURCE_REMOVE;
            });

            if (this._hudTimeoutId) {
                GLib.Source.remove(this._hudTimeoutId);
                this._hudTimeoutId = 0;
            }
            if (this._expandAnimTimeoutId) {
                GLib.Source.remove(this._expandAnimTimeoutId);
                this._expandAnimTimeoutId = 0;
            }
            if (this._collapseAnimTimeoutId) {
                GLib.Source.remove(this._collapseAnimTimeoutId);
                this._collapseAnimTimeoutId = 0;
            }

            this._state = 'expanded';
            this.add_style_class_name('expanded');

            // Cancel any previous transitions
            this.remove_all_transitions();
            this._pill.remove_all_transitions();
            if (this._bgCanvas) this._bgCanvas.remove_all_transitions();
            this._collapsedBox.remove_all_transitions();
            this._expandedBox.remove_all_transitions();
            this._notificationBox.remove_all_transitions();

            this._expandedBox.visible = false;
            this._expandedBox.opacity = 0;
            this._notificationBox.visible = false;
            this._notificationBox.opacity = 0;
            this._hudBox.visible = false;

            // Ensure header row is visible and content matches active tab
            if (this._headerRow) this._headerRow.visible = true;
            if (this._currentTab === 'nook') {
                if (this._nookContentRow) {
                    this._nookContentRow.visible = true;
                    this._nookContentRow.opacity = 255;
                }
                if (this._trayContentRow) this._trayContentRow.visible = false;
            } else {
                if (this._trayContentRow) {
                    this._trayContentRow.visible = true;
                    this._trayContentRow.opacity = 255;
                }
                if (this._nookContentRow) this._nookContentRow.visible = false;
            }

            // Repaint unified background canvas for expanded state
            this._bgCanvas?.queue_repaint();

            // ── STEP 1: The text in notch of date/media fades out ──
            this._collapsedBox.ease({
                opacity: 0,
                duration: 90,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    this._collapsedBox.visible = false;

                    // ── STEP 2: The background stays and becomes / morphs bigger elegantly on all sides ──
                    this._animateTo(EXPANDED_WIDTH, EXPANDED_HEIGHT, 280, () => {
                        // ── STEP 3: The text in that big notch fades in ──
                        if (this._state === 'expanded') {
                            this._expandedBox.visible = true;
                            this._expandedBox.opacity = 0;
                            this._expandedBox.ease({
                                opacity: 255,
                                duration: 140,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onComplete: () => {
                                    this._isMorphing = false;
                                    if (this._morphSafetyId) {
                                        GLib.Source.remove(this._morphSafetyId);
                                        this._morphSafetyId = 0;
                                    }
                                    if (!this.hover && !this._isDragHoveringNotch) {
                                        this._collapse();
                                    }
                                },
                            });
                        } else {
                            this._isMorphing = false;
                            if (this._morphSafetyId) {
                                GLib.Source.remove(this._morphSafetyId);
                                this._morphSafetyId = 0;
                            }
                        }
                    });
                },
            });
        }

        _collapse() {
            if (this._state === 'collapsed' || this._isDragHoveringNotch) return;
            this._isMorphing = true;

            if (this._morphSafetyId) {
                GLib.Source.remove(this._morphSafetyId);
                this._morphSafetyId = 0;
            }
            this._morphSafetyId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
                this._morphSafetyId = 0;
                this._isMorphing = false;
                return GLib.SOURCE_REMOVE;
            });

            if (this._expandAnimTimeoutId) {
                GLib.Source.remove(this._expandAnimTimeoutId);
                this._expandAnimTimeoutId = 0;
            }
            if (this._collapseAnimTimeoutId) {
                GLib.Source.remove(this._collapseAnimTimeoutId);
                this._collapseAnimTimeoutId = 0;
            }

            this._state = 'collapsed';
            this.remove_style_class_name('expanded');

            const isRecording = this._isRecording;
            const isPlaying = this._activePlayer && this._activePlayer.status === 'Playing';
            const targetW = isRecording
                ? COLLAPSED_WIDTH_RECORDING
                : (isPlaying ? COLLAPSED_WIDTH_MEDIA : COLLAPSED_WIDTH);

            // Cancel any previous transitions
            this.remove_all_transitions();
            this._pill.remove_all_transitions();
            if (this._bgCanvas) this._bgCanvas.remove_all_transitions();
            this._collapsedBox.remove_all_transitions();
            this._expandedBox.remove_all_transitions();
            this._notificationBox.remove_all_transitions();

            this._collapsedBox.visible = false;
            this._collapsedBox.opacity = 0;

            // ── STEP 4: When not hovering, again the text in that big notch goes out (fades out) ──
            this._expandedBox.ease({
                opacity: 0,
                duration: 90,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    this._expandedBox.visible = false;
                    this._notificationBox.visible = false;
                    if (this._headerRow) this._headerRow.visible = false;
                    if (this._nookContentRow) this._nookContentRow.visible = false;
                    if (this._trayContentRow) this._trayContentRow.visible = false;
                    this._activeNotification = null;

                    if (this._collapsedBox) {
                        this._collapsedBox.width = targetW;
                    }

                    // ── STEP 5: The notch bg stays and morphs small ──
                    this._animateTo(targetW, COLLAPSED_HEIGHT, 250, () => {
                        this._bgCanvas?.queue_repaint();

                        // ── STEP 6: The date / media / recording text fades in ──
                        if (this._state === 'collapsed') {
                            this._hudBox.visible = false;
                            this._collapsedBox.visible = true;
                            this._collapsedBox.opacity = 0;

                            if (this._isRecording) {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = true;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
                            } else if (isPlaying) {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = false;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = true;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                            } else {
                                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = false;
                                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = true;
                                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
                            }

                            this._collapsedBox.ease({
                                opacity: 255,
                                duration: 120,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onComplete: () => {
                                    this._isMorphing = false;
                                    if (this._morphSafetyId) {
                                        GLib.Source.remove(this._morphSafetyId);
                                        this._morphSafetyId = 0;
                                    }
                                    if (this.hover && !this._isDragHoveringNotch) {
                                        this._expand();
                                    }
                                },
                            });
                        } else {
                            this._isMorphing = false;
                            if (this._morphSafetyId) {
                                GLib.Source.remove(this._morphSafetyId);
                                this._morphSafetyId = 0;
                            }
                        }
                    });
                },
            });
        }

        _animateTo(targetW, targetH, duration = 260, onComplete = null) {
            const monitor = Main.layoutManager.primaryMonitor;
            if (!monitor) return;

            if (targetH === COLLAPSED_HEIGHT) {
                if (this._notificationBox) {
                    this._notificationBox.visible = false;
                    this._notificationBox.opacity = 0;
                }
                if (this._expandedBox) {
                    this._expandedBox.visible = false;
                    this._expandedBox.opacity = 0;
                }
            }

            const totalW = targetW + 2 * EAR_SIZE;
            const targetX = monitor.x + Math.round((monitor.width - totalW) / 2);
            const targetY = monitor.y;

            if (this._pill) {
                this._pill.ease({
                    x: EAR_SIZE,
                    y: 0,
                    width: targetW,
                    height: targetH,
                    duration: duration,
                    mode: Clutter.AnimationMode.EASE_OUT_QUINT,
                });
            }

            if (this._bgCanvas) {
                this._bgCanvas.ease({
                    x: 0,
                    y: 0,
                    width: totalW,
                    height: targetH,
                    duration: duration,
                    mode: Clutter.AnimationMode.EASE_OUT_QUINT,
                });
                this._bgCanvas.queue_repaint();
            }

            this.ease({
                x: targetX,
                y: targetY,
                width: totalW,
                height: targetH,
                duration: duration,
                mode: Clutter.AnimationMode.EASE_OUT_QUINT,
                onComplete: () => {
                    this._bgCanvas?.queue_repaint();
                    if (onComplete) onComplete();
                },
            });
        }

        _setupPrivacyIndicators() {
            try {
                this._cameraMonitor = new Shell.CameraMonitor();
                this._cameraNotifyId = this._cameraMonitor.connect('notify::cameras-in-use', () => {
                    const inUse = !!this._cameraMonitor.cameras_in_use;
                    if (this._cameraPrivacyDot) this._cameraPrivacyDot.visible = inUse;
                });
                if (this._cameraPrivacyDot) {
                    this._cameraPrivacyDot.visible = !!this._cameraMonitor.cameras_in_use;
                }
            } catch (e) {
                console.warn('[Mak Notch] Camera monitor init error:', e);
            }
        }

        _setupScreenRecording() {
            try {
                if (Main.screenshotUI) {
                    this._screencastNotifyId = Main.screenshotUI.connect(
                        'notify::screencast-in-progress',
                        () => this._syncScreenRecording()
                    );
                }

                const controller = global.backend?.get_remote_access_controller();
                if (controller) {
                    this._remoteAccessControllerId = controller.connect('new-handle', (o, handle) => {
                        if (handle.is_recording) {
                            this._externalRecordingHandles.add(handle);
                            handle.connect('stopped', () => {
                                this._externalRecordingHandles.delete(handle);
                                this._syncScreenRecording();
                            });
                            this._syncScreenRecording();
                        }
                    });
                }

                this._syncScreenRecording();
            } catch (e) {
                console.warn('[Mak Notch] Screencast hook error:', e);
            }
        }

        _syncScreenRecording() {
            const isNative = !!Main.screenshotUI?.screencast_in_progress;
            const isExternal = this._externalRecordingHandles.size > 0;
            const isRecording = isNative || isExternal;

            if (this._isRecording === isRecording) return;
            this._isRecording = isRecording;

            if (this._isRecording) {
                this._recordingDuration = 0;
                if (this._recordingTimerId) {
                    GLib.Source.remove(this._recordingTimerId);
                }
                this._updateRecordingTimerLabel();
                this._recordingTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                    this._recordingDuration++;
                    this._updateRecordingTimerLabel();
                    return GLib.SOURCE_CONTINUE;
                });

                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = true;
                if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;

                if (this._headerRecBtn) this._headerRecBtn.add_style_class_name('recording');

                if (this._state === 'collapsed') {
                    this._animateTo(COLLAPSED_WIDTH_RECORDING, COLLAPSED_HEIGHT, 220);
                }
            } else {
                if (this._recordingTimerId) {
                    GLib.Source.remove(this._recordingTimerId);
                    this._recordingTimerId = 0;
                }
                this._recordingDuration = 0;

                if (this._collapsedRecordingBox) this._collapsedRecordingBox.visible = false;
                if (this._headerRecBtn) this._headerRecBtn.remove_style_class_name('recording');

                const isPlaying = this._activePlayer && this._activePlayer.status === 'Playing';
                if (isPlaying) {
                    if (this._collapsedMediaBox) this._collapsedMediaBox.visible = true;
                    if (this._collapsedDateLabel) this._collapsedDateLabel.visible = false;
                    if (this._state === 'collapsed') {
                        this._animateTo(COLLAPSED_WIDTH_MEDIA, COLLAPSED_HEIGHT, 220);
                    }
                } else {
                    if (this._collapsedDateLabel) this._collapsedDateLabel.visible = true;
                    if (this._collapsedMediaBox) this._collapsedMediaBox.visible = false;
                    if (this._state === 'collapsed') {
                        this._animateTo(COLLAPSED_WIDTH, COLLAPSED_HEIGHT, 220);
                    }
                }
            }
        }

        _updateRecordingTimerLabel() {
            const mins = Math.floor(this._recordingDuration / 60);
            const secs = this._recordingDuration % 60;
            const str = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            if (this._recordingTimerLabel) {
                this._recordingTimerLabel.set_text(str);
            }
        }

        _stopCurrentRecording() {
            try {
                if (Main.screenshotUI?.screencast_in_progress) {
                    Main.screenshotUI.stopScreencast();
                }
            } catch (e) {}

            for (const handle of this._externalRecordingHandles) {
                try { handle.stop(); } catch (e) {}
            }
            this._externalRecordingHandles.clear();
            this._syncScreenRecording();
        }

        _reposition() {
            const monitor = Main.layoutManager.primaryMonitor;
            if (!monitor) return;

            const isRecording = this._isRecording;
            const isPlaying = this._activePlayer && this._activePlayer.status === 'Playing';
            const isLarge = (this._state === 'expanded' || this._state === 'notification');
            const targetW = isLarge
                ? EXPANDED_WIDTH
                : (this._state === 'hud'
                    ? HUD_WIDTH
                    : (isRecording
                        ? COLLAPSED_WIDTH_RECORDING
                        : (isPlaying ? COLLAPSED_WIDTH_MEDIA : COLLAPSED_WIDTH)));
            const targetH = isLarge
                ? EXPANDED_HEIGHT
                : (this._state === 'hud' ? HUD_HEIGHT : COLLAPSED_HEIGHT);

            const totalW = targetW + 2 * EAR_SIZE;

            if (this._collapsedBox) {
                this._collapsedBox.width = targetW;
            }
            if (this._pill) {
                this._pill.set_position(EAR_SIZE, 0);
                this._pill.set_size(targetW, targetH);
            }
            if (this._bgCanvas) {
                this._bgCanvas.set_position(0, 0);
                this._bgCanvas.set_size(totalW, targetH);
                this._bgCanvas.queue_repaint();
            }

            this.set_size(totalW, targetH);
            this.set_position(
                monitor.x + Math.round((monitor.width - totalW) / 2),
                monitor.y
            );
        }

        destroy() {
            if (this._dragMonitor) {
                try { DND.removeDragMonitor(this._dragMonitor); } catch (e) {}
                this._dragMonitor = null;
            }
            if (this._activeNotifDestroyId && this._activeNotification) {
                try { this._activeNotification.disconnect(this._activeNotifDestroyId); } catch (e) {}
                this._activeNotifDestroyId = 0;
            }
            if (this._notifTimeoutId) {
                GLib.Source.remove(this._notifTimeoutId);
                this._notifTimeoutId = 0;
            }
            if (this._sourceAddedId && Main.messageTray) {
                try { Main.messageTray.disconnect(this._sourceAddedId); } catch (e) {}
                this._sourceAddedId = 0;
            }
            if (this._hookedSources) {
                for (const src of this._hookedSources) {
                    try { src.disconnectObject(this); } catch (e) {}
                }
                this._hookedSources.clear();
            }
            this._unblockNativeBanners();

            if (this._expandAnimTimeoutId) {
                GLib.Source.remove(this._expandAnimTimeoutId);
                this._expandAnimTimeoutId = 0;
            }
            if (this._collapseAnimTimeoutId) {
                GLib.Source.remove(this._collapseAnimTimeoutId);
                this._collapseAnimTimeoutId = 0;
            }
            if (this._waveTimerId) {
                GLib.Source.remove(this._waveTimerId);
                this._waveTimerId = 0;
            }
            if (this._hudTimeoutId) {
                GLib.Source.remove(this._hudTimeoutId);
                this._hudTimeoutId = 0;
            }
            if (this._expandTimeoutId) {
                GLib.Source.remove(this._expandTimeoutId);
                this._expandTimeoutId = 0;
            }
            if (this._collapseTimeoutId) {
                GLib.Source.remove(this._collapseTimeoutId);
                this._collapseTimeoutId = 0;
            }
            if (this._periodicTimerId) {
                GLib.Source.remove(this._periodicTimerId);
                this._periodicTimerId = 0;
            }
            if (this._stageClickId) {
                global.stage.disconnect(this._stageClickId);
                this._stageClickId = 0;
            }
            if (this._stageMotionId) {
                global.stage.disconnect(this._stageMotionId);
                this._stageMotionId = 0;
            }
            if (this._xdndDragEndId && Main.xdndHandler) {
                try { Main.xdndHandler.disconnect(this._xdndDragEndId); } catch (e) {}
                this._xdndDragEndId = 0;
            }
            if (this._dndLeaveId) {
                try { global.backend?.get_dnd()?.disconnect(this._dndLeaveId); } catch (e) {}
                this._dndLeaveId = 0;
            }
            if (this._glassChangedId && this._settings) {
                try { this._settings.disconnect(this._glassChangedId); } catch (e) {}
                this._glassChangedId = 0;
            }
            if (this._monitorsChangedId) {
                Main.layoutManager.disconnect(this._monitorsChangedId);
                this._monitorsChangedId = 0;
            }
            if (this._displayDeviceNotifyId && this._displayDevice) {
                this._displayDevice.disconnect(this._displayDeviceNotifyId);
                this._displayDeviceNotifyId = 0;
            }
            if (this._origOsdShow && Main.osdWindowManager) {
                Main.osdWindowManager.show = this._origOsdShow;
                this._origOsdShow = null;
            }
            if (this._mprisSubId && this._dbusConnection) {
                try { this._dbusConnection.signal_unsubscribe(this._mprisSubId); } catch (e) {}
                this._mprisSubId = 0;
            }
            if (this._mprisPlayers) {
                for (const proxy of this._mprisPlayers.values()) {
                    try {
                        if (proxy._propId) proxy.disconnect(proxy._propId);
                    } catch (e) {}
                }
                this._mprisPlayers.clear();
            }

            if (this._screencastNotifyId && Main.screenshotUI) {
                try { Main.screenshotUI.disconnect(this._screencastNotifyId); } catch (e) {}
                this._screencastNotifyId = 0;
            }
            if (this._remoteAccessControllerId && global.backend?.get_remote_access_controller()) {
                try { global.backend.get_remote_access_controller().disconnect(this._remoteAccessControllerId); } catch (e) {}
                this._remoteAccessControllerId = 0;
            }
            if (this._cameraNotifyId && this._cameraMonitor) {
                try { this._cameraMonitor.disconnect(this._cameraNotifyId); } catch (e) {}
                this._cameraNotifyId = 0;
            }
            if (this._recordingTimerId) {
                GLib.Source.remove(this._recordingTimerId);
                this._recordingTimerId = 0;
            }
            if (this._dragLeaveTimeoutId) {
                GLib.Source.remove(this._dragLeaveTimeoutId);
                this._dragLeaveTimeoutId = 0;
            }
            if (this._morphSafetyId) {
                GLib.Source.remove(this._morphSafetyId);
                this._morphSafetyId = 0;
            }

            try {
                Main.layoutManager.removeChrome(this);
            } catch (e) {}

            super.destroy();
        }
    }
);
