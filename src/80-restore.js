// 最小化した窓を、新しい順に 1 枚ずつ戻す。押すたびに次の窓。隠してある窓（タスクバーに出さないもの）は戻さない。

var hidden = []; // 最小化した順の internalId

function dropHidden(win) {
    hidden = hidden.filter(function (id) { return id !== idOf(win); });
}
function watchMinimize(win) {
    if (!win || !win.normalWindow) return;
    win.minimizedChanged.connect(function () {
        dropHidden(win);
        if (win.minimized) hidden.push(idOf(win));
    });
}
function restorable(win) {
    return win.minimized && win.normalWindow && !win.skipTaskbar && !win.deleted && isHere(win);
}
function restoreLast() {
    // 記録に無い窓（この拡張より前に最小化したもの）は、最後に回る
    var newest = workspace
        .windowList()
        .filter(restorable)
        .sort(function (a, b) { return hidden.indexOf(idOf(b)) - hidden.indexOf(idOf(a)); })[0];
    if (!newest) return;
    newest.minimized = false;
    workspace.activeWindow = newest;
}
workspace.windowList().forEach(watchMinimize);
workspace.windowAdded.connect(watchMinimize);
workspace.windowRemoved.connect(dropHidden);
registerShortcut("Half Snap Restore", "半分寄せ: 最小化した窓を戻す", "Meta+Return", restoreLast);
