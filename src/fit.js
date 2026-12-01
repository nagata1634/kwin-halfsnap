// 空いている所に収める: 見えている窓で囲まれた空きの四角に、いまの窓をぴったり入れる。
// マウスの下にある空き（無ければ一番広い空き）に入る。後ろに隠れている窓は、無いものとして考える。
var FIT_HIDDEN = 0.5; // 見えている割合がこれより小さい窓は、空きを作る相手にしない

function overlapArea(a, b) {
    return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}
/** a から手前の窓 covers に隠れた所を除いた広さ（四角を刻んで数える） */
function visibleArea(a, covers) {
    var xs = [a.x, a.x + a.width], ys = [a.y, a.y + a.height];
    covers.forEach(function (c) {
        [c.x, c.x + c.width].forEach(function (v) { if (v > a.x && v < a.x + a.width) xs.push(v); });
        [c.y, c.y + c.height].forEach(function (v) { if (v > a.y && v < a.y + a.height) ys.push(v); });
    });
    var up = function (p, q) { return p - q; }, sum = 0;
    xs.sort(up); ys.sort(up);
    for (var i = 0; i + 1 < xs.length; i++) for (var j = 0; j + 1 < ys.length; j++) {
        var cell = { x: xs[i], y: ys[j], width: xs[i + 1] - xs[i], height: ys[j + 1] - ys[j] };
        if (cell.width > 0 && cell.height > 0 && !covers.some(function (c) { return overlapArea(c, cell) > 0; })) sum += cell.width * cell.height;
    }
    return sum;
}
/** box の中で、どの窓にも重ならない四角（これ以上広げられないもの）を全部 */
function emptyRects(box, obstacles, minW, minH) {
    var xs = [box.x, box.x + box.width], ys = [box.y, box.y + box.height], out = [];
    obstacles.forEach(function (o) {
        [o.x, o.x + o.width].forEach(function (v) { if (v > box.x && v < box.x + box.width) xs.push(v); });
        [o.y, o.y + o.height].forEach(function (v) { if (v > box.y && v < box.y + box.height) ys.push(v); });
    });
    var up = function (p, q) { return p - q; }, uniq = function (v, i, l) { return i === 0 || v - l[i - 1] > 0.5; };
    xs = xs.sort(up).filter(uniq); ys = ys.sort(up).filter(uniq);
    for (var a = 0; a < xs.length; a++) for (var b = a + 1; b < xs.length; b++) {
        if (xs[b] - xs[a] < minW) continue;
        for (var c = 0; c < ys.length; c++) for (var d = c + 1; d < ys.length; d++) {
            if (ys[d] - ys[c] < minH) continue;
            var r = { x: xs[a], y: ys[c], width: xs[b] - xs[a], height: ys[d] - ys[c] };
            if (!obstacles.some(function (o) { return overlapArea(o, r) > 1; })) out.push(r);
        }
    }
    return out.filter(function (r) {
        return !out.some(function (o) { return o !== r && o.width * o.height > r.width * r.height && Math.abs(overlapArea(o, r) - r.width * r.height) < 1; });
    });
}
/** w を、点 p のある画面の空きに収める。needUnder なら、点が空きの上にあって、ほかの窓で囲まれているときだけ。収めたら true */
function fitAt(w, p, needUnder) {
    var screen = w.output;
    workspace.screens.forEach(function (o) {
        var g = o.geometry;
        if (p.x >= g.x && p.x < g.x + g.width && p.y >= g.y && p.y < g.y + g.height) screen = o;
    });
    var box = area(workspace.clientArea(KWin.MaximizeArea, screen, workspace.currentDesktop)), covers = [], obstacles = [];
    workspace.stackingOrder.slice().reverse().forEach(function (o) { // 手前から奥へ
        if (idOf(o) === idOf(w) || !shownOn(o, screen)) return;
        var g = copy(o.frameGeometry), shown = visibleArea(g, covers);
        covers.push(g);
        if (shown >= g.width * g.height * FIT_HIDDEN && !o.keepBelow) obstacles.push(g);
    });
    if (needUnder && !obstacles.length) return false;
    var m = w.minSize || { width: 0, height: 0 };
    var list = emptyRects(box, obstacles, Math.max(MIN_W, m.width), Math.max(MIN_H, m.height));
    var size = function (r) { return r.width * r.height; };
    var under = list.filter(function (r) { return p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height; });
    if (!list.length || (needUnder && !under.length)) return false;
    var best = (under.length ? under : list).sort(function (a, b) { return size(b) - size(a); })[0];
    if (w.maximizeMode) w.setMaximize(false, false);
    if (w.tile) w.tile = null;
    var s = current(w), free = s ? s.free : copy(w.frameGeometry);
    if (free) usual[idOf(w)] = free;
    w.frameGeometry = best;
    remember(w, { path: [], placed: best, free: free, filled: true });
    return true;
}
function shownOn(o, screen) {
    return o.normalWindow && !o.minimized && o.output && o.output.name === screen.name
        && (!o.desktops.length || o.desktops.indexOf(workspace.currentDesktop) >= 0)
        && (!o.activities || !o.activities.length || o.activities.indexOf(workspace.currentActivity) >= 0);
}
function fit() {
    var w = workspace.activeWindow;
    if (usable(w)) fitAt(w, workspace.cursorPos, false);
}
/** マウスで運んだ直後の最初の矢印: 運んだ先の空きに収める */
function fitCarried(w) {
    var g = w.frameGeometry, p = workspace.cursorPos;
    if (!(p.x >= g.x && p.x < g.x + g.width && p.y >= g.y && p.y < g.y + g.height)) p = { x: g.x + g.width / 2, y: g.y + g.height / 2 };
    return fitAt(w, p, true);
}
registerShortcut("Half Snap Fit", "半分寄せ: 空いている所に収める", "Meta+Shift+Return", fit);
