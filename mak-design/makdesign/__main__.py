"""mak-design command line.

  mak-design apply              regenerate and apply with the saved preferences
  mak-design session            GNOME autostart: back up, apply, restore at logout
  mak-design restore            put back the pre-session settings now
  mak-design emit gtk4|gtk3 VERSION [light|dark]   print a stylesheet
"""
import signal
import subprocess
import sys
import threading

from . import apply as A
from . import gtk3, gtk4
from .tokens import resolve


def session():
    A.backup()
    A.reapply_session_keys()
    A.apply()
    done = threading.Event()

    def stop(*_):
        done.set()
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, stop)

    # Re-apply whenever mak's design preferences or the accent colour change.
    mon = subprocess.Popen(["gsettings", "monitor", A.MAK_SCHEMA], stdout=subprocess.PIPE, text=True, env=A._env())
    acc = subprocess.Popen(["gsettings", "monitor", "org.gnome.desktop.interface", "accent-color"],
                           stdout=subprocess.PIPE, text=True)

    def watch(proc, keys):
        for line in proc.stdout:
            if done.is_set():
                return
            if keys is None or any(line.startswith(k + ":") for k in keys):
                try:
                    A.apply()
                except Exception as e:  # keep the session alive
                    print("mak-design: apply failed:", e, file=sys.stderr)
    threading.Thread(target=watch, args=(mon, ("design-version", "corners-enabled", "design-appearance", "design-glass-tint",
                                                 "design-font-scale", "design-sidebar-size",
                                                 "chromium-topbar-accent", "design-toolbar-size", "design-shell-glass", "design-window-glass")), daemon=True).start()
    threading.Thread(target=watch, args=(acc, None), daemon=True).start()
    # The menu-bar text colour follows the wallpaper (and the dark wallpaper variant).
    bg = subprocess.Popen(["gsettings", "monitor", "org.gnome.desktop.background"], stdout=subprocess.PIPE, text=True)
    cs = subprocess.Popen(["gsettings", "monitor", "org.gnome.desktop.interface", "color-scheme"],
                          stdout=subprocess.PIPE, text=True)
    last = {"text": A.menubar_text()}

    def watch_wall(proc):
        # Only regenerate when the text colour actually flips (avoids loops with color-scheme).
        for _ in proc.stdout:
            if done.is_set():
                return
            try:
                A.sync_gtk3_variant()
            except Exception as e:
                print("mak-design: gtk3 variant failed:", e, file=sys.stderr)
            t = A.menubar_text()
            if t != last["text"]:
                last["text"] = t
                try:
                    A.apply()
                except Exception as e:
                    print("mak-design: apply failed:", e, file=sys.stderr)
    threading.Thread(target=watch_wall, args=(bg,), daemon=True).start()
    threading.Thread(target=watch_wall, args=(cs,), daemon=True).start()
    done.wait()
    for p in (mon, acc, bg, cs):
        p.terminate()
    A.restore()


def main(argv):
    cmd = argv[1] if len(argv) > 1 else "apply"
    if cmd == "apply":
        print(A.apply())
    elif cmd == "session":
        session()
    elif cmd == "restore":
        print("restored" if A.restore() else "nothing to restore")
    elif cmd == "emit":
        if len(argv) < 4:
            print("usage: emit gtk4|gtk3|shell <tahoe|goldengate|mojave> [light|dark]")
            return 2
        kind, version = argv[2], argv[3]
        if kind == "gtk4":
            print(gtk4.emit(version))
        elif kind == "shell":
            from . import shellcss
            print(shellcss.emit(version, argv[4] if len(argv) > 4 else "light"))
        else:
            print(gtk3._css(resolve(version, argv[4] if len(argv) > 4 else "light")))
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
