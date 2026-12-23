// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Global Menu: real application menus exported by GTK apps over D-Bus.
//
// GtkApplication publishes its actions (org.gtk.Actions) and, when the app has
// one, its menubar (org.gtk.Menus). Mutter tells us where they live for each
// window, on Wayland and on X11. Qt/Electron apps on Wayland export nothing,
// so they keep the built-in menus.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const TIMEOUT_MS = 400;

function call(bus, path, iface, method, params, replyType) {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call(bus, path, iface, method, params,
            replyType ? new GLib.VariantType(replyType) : null,
            Gio.DBusCallFlags.NO_AUTO_START, TIMEOUT_MS, null,
            (conn, res) => {
                try {
                    resolve(conn.call_finish(res));
                } catch (e) {
                    reject(e);
                }
            });
    });
}

const cleanLabel = label => label.replace(/_(.)/g, '$1').replace(/__/g, '_');

export function windowEndpoints(window) {
    if (!window)
        return null;
    try {
        const bus = window.get_gtk_unique_bus_name?.();
        if (!bus)
            return null;
        return {
            bus,
            app: window.get_gtk_application_object_path?.() || null,
            win: window.get_gtk_window_object_path?.() || null,
            menubar: window.get_gtk_menubar_object_path?.() || null,
        };
    } catch {
        return null;
    }
}

// name ('app.about') -> enabled
async function describe(bus, path, prefix, into) {
    if (!path)
        return;
    try {
        const [all] = (await call(bus, path, 'org.gtk.Actions', 'DescribeAll', null, '(a{s(bgav)})')).recursiveUnpack();
        for (const [name, [enabled]] of Object.entries(all))
            into.set(`${prefix}.${name}`, enabled);
    } catch {}
}

async function fetchMenubar(bus, path) {
    const menus = new Map();
    const requested = new Set();
    let pending = [0];
    try {
        while (pending.length && requested.size < 64) {
            pending.forEach(g => requested.add(g));
            const [groups] = (await call(bus, path, 'org.gtk.Menus', 'Start',
                new GLib.Variant('(au)', [pending]), '(a(uuaa{sv}))')).deepUnpack();
            const next = new Set();
            for (const [group, menu, items] of groups) {
                const list = items.map(attrs => {
                    const out = {};
                    for (const [k, v] of Object.entries(attrs)) {
                        if (k === ':section' || k === ':submenu') {
                            const [g, m] = v.deepUnpack();
                            out[k] = `${g}:${m}`;
                            if (!requested.has(g))
                                next.add(g);
                        } else if (k === 'target') {
                            out.target = v;
                        } else {
                            out[k] = v.recursiveUnpack();
                        }
                    }
                    return out;
                });
                menus.set(`${group}:${menu}`, list);
            }
            pending = [...next];
        }
    } catch {
        return null;
    } finally {
        if (requested.size)
            call(bus, path, 'org.gtk.Menus', 'End', new GLib.Variant('(au)', [[...requested]]), null).catch(() => {});
    }
    return menus;
}

function convert(menus, key, ctx, depth = 0) {
    const out = [];
    const list = menus.get(key) ?? [];
    for (const it of list) {
        if (it['hidden-when'] && it.action && !ctx.actions.has(it.action))
            continue;
        if (it[':section']) {
            const children = convert(menus, it[':section'], ctx, depth);
            if (!children.length)
                continue;
            if (out.length && out[out.length - 1].type !== 'separator')
                out.push({type: 'separator'});
            if (it.label)
                out.push({type: 'section-header', label: cleanLabel(it.label)});
            out.push(...children);
            out.push({type: 'separator'});
        } else if (it[':submenu']) {
            const children = depth < 6 ? convert(menus, it[':submenu'], ctx, depth + 1) : [];
            out.push({type: 'submenu', label: cleanLabel(it.label ?? ''), children});
        } else if (it.label) {
            const action = it.action;
            const known = action && ctx.actions.has(action);
            out.push({
                label: cleanLabel(it.label),
                accel: it.accel,
                enabled: known ? ctx.actions.get(action) : false,
                callback: known ? () => ctx.activate(action, it.target) : null,
            });
        }
    }
    while (out.length && out[0].type === 'separator')
        out.shift();
    while (out.length && out[out.length - 1].type === 'separator')
        out.pop();
    return out;
}

// Returns {actions: Map, activate(name, target), menubar: [{label, children}] | null}
export async function loadGtkMenus(window) {
    const ep = windowEndpoints(window);
    if (!ep || (!ep.app && !ep.win))
        return null;

    const actions = new Map();
    const [, , menus] = await Promise.all([
        describe(ep.bus, ep.app, 'app', actions),
        describe(ep.bus, ep.win, 'win', actions),
        ep.menubar ? fetchMenubar(ep.bus, ep.menubar) : Promise.resolve(null),
    ]);

    const ctx = {
        actions,
        activate(name, target = null) {
            const dot = name.indexOf('.');
            const prefix = name.slice(0, dot);
            const path = prefix === 'app' ? ep.app : prefix === 'win' ? ep.win : null;
            if (!path)
                return;
            const params = new GLib.Variant('(sava{sv})', [
                name.slice(dot + 1),
                target ? [target] : [],
                {},
            ]);
            call(ep.bus, path, 'org.gtk.Actions', 'Activate', params, null).catch(() => {});
        },
    };

    let menubar = null;
    if (menus?.size) {
        // The root menu holds the top-level submenus, sometimes wrapped in sections.
        const top = convert(menus, '0:0', ctx).filter(i => i.type === 'submenu' && i.children.length);
        if (top.length)
            menubar = top.map(i => ({label: i.label, children: i.children}));
    }
    ctx.menubar = menubar;
    return ctx;
}
