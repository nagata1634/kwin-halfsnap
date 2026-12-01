// 境目の連動: 端がぴったり付いた窓の片方の大きさを変えると、もう片方も合わせて変わる。
// 帯（タブの列）だけの大きさまで縮めて離すと、相手を最小化して、その分まで広がる。
// 相手は 1 枚だけ（境目を一番長く共有する窓。同じ長さなら手前）。移動では連動しない。
var LINK_BAR = 44;      // タブの列の高さ（論理の大きさ）
var LINK_BAR_W = 120;   // 左右に並べたときの、帯とみなす幅
var LINK_TOUCH = 6;     // 付いているとみなす差
var LINK_SETTLE = 250;  // 離した後、窓が実際の大きさに落ち着くのを待つ時間（ミリ秒）
var LINK_SKIP = new RegExp(String(readConfig("LinkSkip", "zoom") || "^$"), "i");
var EDGES = {
    top: { axis: "y", size: "height", side: "low" }, bottom: { axis: "y", size: "height", side: "high" },
    left: { axis: "x", size: "width", side: "low" }, right: { axis: "x", size: "width", side: "high" }
};
var reopened = {};
var linking = {}; // internalId → { start, pairs: 辺 → 相手, run }

function edgeAt(g, e) { var k = EDGES[e]; return k.side === "low" ? g[k.axis] : g[k.axis] + g[k.size]; }
function linkable(w) {
    return w && w.normalWindow && !w.minimized && !w.fullScreen && !w.maximizeMode && w.resizeable && !w.deleted
        && !LINK_SKIP.test(String(w.resourceClass || "") + " " + String(w.resourceName || ""));
}
function together(a, b) {
    return a.output && b.output && a.output.name === b.output.name && (b.desktops.length === 0 || b.desktops.indexOf(workspace.currentDesktop) >= 0)
        && (!b.activities || b.activities.length === 0 || b.activities.indexOf(workspace.currentActivity) >= 0);
}
/** w の辺 e に付いている相手。無ければ null */
function partnerOf(w, start, e) {
    var k = EDGES[e], other = k.axis === "x" ? ["y", "height"] : ["x", "width"], best = null, bestLen = 0;
    workspace.stackingOrder.forEach(function (o) { // 奥から手前へ
        if (idOf(o) === idOf(w) || !linkable(o) || !o.minimizable || !together(w, o)) return;
        var g = o.frameGeometry, facing = k.side === "low" ? g[k.axis] + g[k.size] : g[k.axis];
        if (Math.abs(facing - edgeAt(start, e)) > LINK_TOUCH) return;
        var len = Math.min(start[other[0]] + start[other[1]], g[other[0]] + g[other[1]]) - Math.max(start[other[0]], g[other[0]]);
        if (len >= 40 && len >= bestLen - 1) { best = o; bestLen = Math.max(len, bestLen); }
    });
    return best && { window: best, start: copy(best.frameGeometry) };
}
/** 辺 e が at に来たときの、相手の空き（帯と比べる）と、実際に置く形 */
function shareOf(p, e, at) {
    var k = EDGES[e], g = copy(p.start), far = k.side === "low" ? g[k.axis] : g[k.axis] + g[k.size];
    var room = k.side === "low" ? at - far : far - at;
    var min = Math.max(k.axis === "y" ? LINK_BAR : LINK_BAR_W, (p.window.minSize || {})[k.size] || 0);
    var max = (p.window.maxSize || {})[k.size] || 0;
    var size = Math.max(min, room);
    if (max >= min) size = Math.min(size, Math.max(max, p.start[k.size]));
    if (k.side === "high") g[k.axis] = far - size;
    g[k.size] = size;
    return { room: room, bar: room <= (k.axis === "y" ? LINK_BAR : LINK_BAR_W), tooSmall: room < min, rect: g };
}
function linkStep(w, now) {
    var l = linking[idOf(w)];
    if (!l) return;
    Object.keys(EDGES).forEach(function (e) {
        // 動いた辺だけ（触れた辺に限る。一度組んだ相手は離すまで変えない）
        if (!(e in l.pairs) && Math.abs(edgeAt(now, e) - edgeAt(l.start, e)) > 1) l.pairs[e] = partnerOf(w, l.start, e);
        var p = l.pairs[e];
        if (p && !p.window.deleted && !p.window.minimized) p.window.frameGeometry = shareOf(p, e, edgeAt(now, e)).rect;
    });
}
function linkEnd(w) {
    var l = linking[idOf(w)];
    if (!l) return;
    delete linking[idOf(w)];
    var g = copy(w.frameGeometry), fixed = false; // Esc で取り消したときは元の形なので、相手も元へ戻る
    Object.keys(l.pairs).forEach(function (e) {
        var p = l.pairs[e], k = EDGES[e];
        if (!p || p.window.deleted || p.window.minimized) return;
        var s = shareOf(p, e, edgeAt(g, e)), to = null;
        if (s.bar) {
            p.window.minimized = true;
            reopened[idOf(p.window)] = p.start; // 開き直したとき、縮める前の大きさに戻す（最小化と同時に戻しても、窓が応じない）
            to = k.side === "low" ? p.start[k.axis] : p.start[k.axis] + p.start[k.size];
        } else {
            p.window.frameGeometry = s.rect;
            if (s.tooSmall) to = k.side === "low" ? s.rect[k.axis] + s.rect[k.size] : s.rect[k.axis]; // アプリの最小で止まるので、境目まで戻す
        }
        if (to === null) return;
        fixed = true;
        if (k.side === "low") { g[k.size] += g[k.axis] - to; g[k.axis] = to; } else g[k.size] = to - g[k.axis];
    });
    if (fixed && !w.deleted) w.frameGeometry = g;
}
function linkWatch(w) {
    if (!w || !w.normalWindow) return;
    w.interactiveMoveResizeStarted.connect(function () {
        if (w.resize && linkable(w)) linking[idOf(w)] = { start: copy(w.frameGeometry), pairs: {} };
        else delete linking[idOf(w)];
    });
    w.minimizedChanged.connect(function () {
        var g = reopened[idOf(w)];
        if (w.minimized || !g) return;
        delete reopened[idOf(w)];
        w.frameGeometry = g;
    });
    w.interactiveMoveResizeStepped.connect(function (g) { linkStep(w, g); });
    w.interactiveMoveResizeFinished.connect(function () {
        var mine = linking[idOf(w)];
        if (!mine) return;
        var t = new QTimer();
        t.interval = LINK_SETTLE;
        t.singleShot = true;
        t.timeout.connect(function () { if (linking[idOf(w)] === mine) linkEnd(w); });
        mine.timer = t;
        t.start();
    });
}
if (readConfig("Link", true)) {
    workspace.windowList().forEach(linkWatch);
    workspace.windowAdded.connect(linkWatch);
    workspace.windowRemoved.connect(function (w) { delete linking[idOf(w)]; delete reopened[idOf(w)]; });
}
