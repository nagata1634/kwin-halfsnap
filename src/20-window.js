// 窓について尋ねる小さな関数。

function idOf(win) {
    return String(win.internalId);
}
function copy(rect) {
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}
function near(a, b) {
    return ["x", "y", "width", "height"].every(function (key) {
        return Math.abs(a[key] - b[key]) <= SLACK;
    });
}
function contains(rect, point) {
    return (
        point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
    );
}
function clamp(value, low, high) {
    return Math.max(low, Math.min(value, high));
}
function minSizeOf(win) {
    return win.minSize || { width: 0, height: 0 };
}
function isSkipped(win) {
    return SKIP.test(String(win.resourceClass || "") + " " + String(win.resourceName || ""));
}

/** キーで動かしてよい窓か */
function usable(win) {
    return win && win.normalWindow && !win.fullScreen && !win.minimized && win.resizeable && win.moveable;
}
/** いまのデスクトップとアクティビティの窓か */
function isHere(win) {
    var onDesktop = !win.desktops.length || win.desktops.indexOf(workspace.currentDesktop) >= 0;
    var activities = win.activities || [];
    return onDesktop && (!activities.length || activities.indexOf(workspace.currentActivity) >= 0);
}
/** その画面に出ている窓か */
function shownOn(win, screen) {
    return (
        win.normalWindow && !win.minimized && win.output && win.output.name === screen.name && isHere(win) && !isLine(win)
    );
}
/**
 * 窓のまわりに描かれる枠の線（持ち主のない、幅か高さが数 px の窓）。窓として数えない。
 * 数えると「すぐ上に窓がある」と見えて、すき間を埋めずに全画面にしていた（2026-12-03）
 */
function isLine(win) {
    var g = win.frameGeometry;
    return !win.resourceClass && (g.width <= TOUCH * 2 || g.height <= TOUCH * 2);
}
/** ほかの窓の相手として数えてよいか（後ろに敷いた窓・隠した窓は数えない） */
function isOrdinary(win) {
    return !win.keepBelow && !win.skipTaskbar;
}
/** 窓を置いてよい広さ（パネルを除く） */
function workAreaOf(screen) {
    return workspace.clientArea(KWin.MaximizeArea, screen, workspace.currentDesktop);
}
function screenAt(point, fallback) {
    var found = fallback;
    workspace.screens.forEach(function (screen) {
        if (contains(screen.geometry, point)) found = screen;
    });
    return found;
}
function runLater(ms, action) {
    var timer = new QTimer();
    timer.interval = ms;
    timer.singleShot = true;
    timer.timeout.connect(action);
    timer.start();
    return timer;
}
