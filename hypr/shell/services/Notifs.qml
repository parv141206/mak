pragma Singleton
pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Services.Notifications

// Notification server (org.freedesktop.Notifications) + the list of banners on screen.
Singleton {
    id: root

    // banners currently shown: ListModel rows { nid, time }, notification objects in `byId`
    property var byId: ({})
    readonly property ListModel banners: ListModel {}
    readonly property var tracked: server.trackedNotifications.values

    NotificationServer {
        id: server
        keepOnReload: true
        actionsSupported: true
        actionIconsSupported: false
        imageSupported: true
        bodySupported: true
        bodyMarkupSupported: true
        bodyHyperlinksSupported: false
        persistenceSupported: true
        onNotification: n => {
            n.tracked = true;
            if (System.dnd && n.urgency !== NotificationUrgency.Critical) return;
            root.show(n);
        }
    }

    function show(n) {
        const id = n.id;
        // a replacement (same id) updates in place
        for (let i = 0; i < banners.count; i++)
            if (banners.get(i).nid === id) { byId[id] = n; byIdChanged(); return; }
        // drop objects of banners that are gone (kept until now so slide-outs keep content)
        const live = {};
        for (let i = 0; i < banners.count; i++) live[banners.get(i).nid] = byId[banners.get(i).nid];
        live[id] = n;
        byId = live;
        banners.insert(0, { nid: id, time: Date.now() });
        n.closed.connect(() => root.hide(id));
        while (banners.count > 4) hide(banners.get(banners.count - 1).nid);
    }

    // remove the banner (the notification stays tracked until dismissed/expired)
    function hide(id) {
        for (let i = 0; i < banners.count; i++) {
            if (banners.get(i).nid === id) { banners.remove(i); break; }
        }
    }

    function dismiss(id) {
        const n = byId[id];
        hide(id);
        if (n) n.dismiss();
    }
    function invoke(id, action) {
        const n = byId[id];
        if (!n) return;
        const a = action ?? n.actions.find(x => x.identifier === "default");
        hide(id);
        if (a) a.invoke(); else n.dismiss();
    }
    function clearAll() {
        for (const n of tracked.slice()) n.dismiss();
        banners.clear();
    }
}
