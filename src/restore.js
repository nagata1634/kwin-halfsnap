// 最小化した窓を、新しい順に 1 枚ずつ戻す。押すたびに次の窓。隠してある窓（タスクバーに出さないもの）は戻さない。
var hidden = []; // 最小化した順の internalId

function restoreWatch(w) {
    if (!w || !w.normalWindow) return;
    w.minimizedChanged.connect(function () {
        hidden = hidden.filter(function (id) { return id !== idOf(w); });
        if (w.minimized) hidden.push(idOf(w));
    });
}
function restorable(w) {
    return w.minimized && w.normalWindow && !w.skipTaskbar && !w.deleted
        && (!w.desktops.length || w.desktops.indexOf(workspace.currentDesktop) >= 0)
        && (!w.activities || !w.activities.length || w.activities.indexOf(workspace.currentActivity) >= 0);
}
function restoreLast() {
    var list = workspace.windowList().filter(restorable);
    if (!list.length) return;
    // 記録に無い窓（この拡張より前に最小化したもの）は、最後に回す
    list.sort(function (a, b) { return hidden.indexOf(idOf(b)) - hidden.indexOf(idOf(a)); });
    list[0].minimized = false;
    workspace.activeWindow = list[0];
}
workspace.windowList().forEach(restoreWatch);
workspace.windowAdded.connect(restoreWatch);
workspace.windowRemoved.connect(function (w) { hidden = hidden.filter(function (id) { return id !== idOf(w); }); });
registerShortcut("Half Snap Restore", "半分寄せ: 最小化した窓を戻す", "Meta+Return", restoreLast);
