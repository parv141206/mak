import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme

// The menu bar logo chosen in the GNOME rice (mak-extension/icons/<name>-icon-symbolic.svg),
// drawn as a vector so it takes the bar text colour. Falls back to the Apple glyph.
Symbol {
    id: logo
    // the shell lives at <repo>/hypr/shell; the icons ship with the GNOME extension
    property string file: Quickshell.shellDir + "/../../mak-extension/icons/" + Theme.logoName + "-icon-symbolic.svg"
    property string loadedPath: ""
    property real loadedViewBox: 24
    name: "apple"
    svgPath: Theme.logoName !== "apple" ? loadedPath : ""
    viewBox: svgPath !== "" ? loadedViewBox : 24

    FileView {
        path: logo.file
        printErrors: false
        onLoaded: {
            const t = text();
            const vb = /viewBox="\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)"/.exec(t);
            const ds = [];
            const re = /\sd="([^"]+)"/g;
            let m;
            while ((m = re.exec(t)) !== null) ds.push(m[1]);
            // only simple single-origin icons (viewBox at 0 0) are supported
            const origin0 = /viewBox="\s*0\s+0\s/.test(t);
            logo.loadedViewBox = vb ? Math.max(Number(vb[1]), Number(vb[2])) : 16;
            logo.loadedPath = origin0 ? ds.join(" ") : "";
        }
        onLoadFailed: logo.loadedPath = ""
    }
}
