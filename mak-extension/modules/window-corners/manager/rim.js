// The macOS window rim: a 1px dark edge with, in dark mode, a faint light line just
// inside it. Drawn by an St widget parented to the window actor, above the client
// surfaces, rather than in the rounded-corner shader:
//  - it moves, scales and fades with the window (animations, workspace switch, overview
//    clones) because it is part of the window actor;
//  - nothing the client does can cover or shift it (subsurfaces such as Chromium's
//    omnibox popup live inside the surface container, below it; X11 frames too);
//  - St draws antialiased circular arcs, on the same circle the shader clips to.
import Gio from 'gi://Gio';
import St from 'gi://St';

let _mak = null;
function singleLine() {
    // Mojave (pre-Big Sur) windows have one hairline, not the dark edge + light rim pair.
    try {
        _mak ??= new Gio.Settings({schema_id: 'org.gnome.shell.extensions.mak'});
        return _mak.get_string('design-version') === 'mojave';
    } catch {
        return false;
    }
}

function isDark() {
    try {
        return St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;
    } catch {
        return true;
    }
}

export function ensureRim(actor) {
    const data = actor.rwcCustomData;
    if (!data)
        return null;
    if (!data.rim) {
        const outer = new St.Widget({name: 'mak-rim', reactive: false, can_focus: false});
        const inner = new St.Widget({reactive: false, can_focus: false});
        outer.add_child(inner);
        outer._inner = inner;
        actor.add_child(outer);
        data.rim = outer;
    }
    // stay above surfaces added later
    if (actor.get_last_child() !== data.rim)
        actor.set_child_above_sibling(data.rim, null);
    return data.rim;
}

export function updateRim(actor, effect, innerColor, innerWidth = 1) {
    const rim = ensureRim(actor);
    if (!rim)
        return;
    const win = actor.metaWindow;
    const rect = effect.clipRect;
    if (!rect || win?.fullscreen) {
        rim.hide();
        return;
    }
    const target = effect.actor ?? actor;
    const tx = target === actor ? 0 : target.x, ty = target === actor ? 0 : target.y;
    const x = Math.round(tx + rect[0]), y = Math.round(ty + rect[1]);
    const w = Math.round(rect[2] - rect[0]), h = Math.round(rect[3] - rect[1]);
    if (w <= 2 || h <= 2) {
        rim.hide();
        return;
    }
    const r = Math.max(0, effect.clipRadius ?? 0);
    const dark = isDark();
    const single = singleLine();
    const outerColor = single
        ? (dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)')
        : (dark ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.2)');
    const bw = Math.max(0, Math.round(innerWidth ?? 1));
    const key = `${x},${y},${w},${h},${r},${dark},${innerColor},${single},${bw}`;
    if (rim._key === key && rim.visible)
        return;
    rim._key = key;
    rim.set_position(x, y);
    rim.set_size(w, h);
    rim.style = `border: 1px solid ${outerColor}; border-radius: ${r}px; background-color: transparent;`;
    const inner = rim._inner;
    // Inner line = the user's Border Width / Color (both modes); 0 width = outer hairline only.
    if (innerColor && !single && bw > 0) {
        inner.set_position(1, 1);
        inner.set_size(w - 2, h - 2);
        inner.style = `border: ${bw}px solid ${innerColor}; border-radius: ${Math.max(0, r - 1)}px; background-color: transparent;`;
        inner.show();
    } else {
        inner.hide();
    }
    rim.show();
}

export function destroyRim(actor) {
    const rim = actor.rwcCustomData?.rim;
    if (rim) {
        try { rim.destroy(); } catch {}
        actor.rwcCustomData.rim = null;
    }
}
