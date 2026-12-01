// 境目の連動: 端がぴったり付いた窓の片方の大きさを変えると、もう片方も合わせて変わる。
// 帯（タブの列）だけの大きさまで縮めて離すと、相手を最小化して、その分まで広がる。
// 同じ境目を共有する窓は全部いっしょに動く（向かいの窓も、同じ側の隣の窓も）。後ろに隠れた窓と移動では連動しない。
var LINK_BAR = 44;      // タブの列の高さ（論理の大きさ）
var LINK_BAR_W = 120;   // 左右に並べたときの、帯とみなす幅
var LINK_TOUCH = 6;     // 付いているとみなす差
var LINK_SETTLE = 250;  // 離した後、窓が実際の大きさに落ち着くのを待つ時間（ミリ秒）
var LINK_SKIP = new RegExp(String(readConfig("LinkSkip", "zoom") || "^$"), "i");
var LINK_ON = !!readConfig("Link", true) && String(readConfig("Link", true)) !== "false";
var GRID_ON = !!readConfig("GridResize", true) && String(readConfig("GridResize", true)) !== "false"; // 手で変えた端をマス目の線に揃える
var EDGES = {
    top: { axis: "y", size: "height", side: "low" }, bottom: { axis: "y", size: "height", side: "high" },
    left: { axis: "x", size: "width", side: "low" }, right: { axis: "x", size: "width", side: "high" }
};
var linking = {}; // internalId → { start, groups: 辺 → 一緒に動く窓 [{ window, start, edge: その窓の動く辺 }] }
var OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };

function edgeAt(g, e) { var k = EDGES[e]; return k.side === "low" ? g[k.axis] : g[k.axis] + g[k.size]; }
function linkable(w) {
    return w && w.normalWindow && !w.minimized && !w.fullScreen && !w.maximizeMode && w.resizeable && !w.deleted
        && !LINK_SKIP.test(String(w.resourceClass || "") + " " + String(w.resourceName || ""));
}
function together(a, b) {
    return a.output && b.output && a.output.name === b.output.name && (b.desktops.length === 0 || b.desktops.indexOf(workspace.currentDesktop) >= 0)
        && (!b.activities || b.activities.length === 0 || b.activities.indexOf(workspace.currentActivity) >= 0);
}
/** 境目を見てよい窓（手前の窓に半分以上隠れていないもの） */
function linkCandidates(w, start) {
    var covers = [], out = [];
    workspace.stackingOrder.slice().reverse().forEach(function (o) {
        if (!o.normalWindow || o.minimized || !together(w, o)) return;
        var me = idOf(o) === idOf(w), g = me ? start : copy(o.frameGeometry); // 動かしている窓は、つかむ前の形で見る
        var shown = visibleArea(g, covers) >= g.width * g.height * FIT_HIDDEN;
        covers.push(g);
        if (!me && shown && linkable(o) && o.minimizable && !o.keepBelow && !o.skipTaskbar) out.push(o);
    });
    return out;
}
/** w の辺 e と境目を共有する窓を、つながりをたどって全部集める */
function groupOf(w, start, e) {
    var k = EDGES[e], oa = k.axis === "x" ? "y" : "x", os = k.axis === "x" ? "height" : "width", line = edgeAt(start, e);
    var left = linkCandidates(w, start).map(function (o) { return { window: o, start: copy(o.frameGeometry) }; });
    var group = [], todo = [{ start: start, edge: e }];
    while (todo.length) {
        var from = todo.pop(), want = OPPOSITE[from.edge];
        left = left.filter(function (m) {
            var len = Math.min(from.start[oa] + from.start[os], m.start[oa] + m.start[os]) - Math.max(from.start[oa], m.start[oa]);
            if (Math.abs(edgeAt(m.start, want) - line) > LINK_TOUCH || len < 40) return true;
            m.edge = want;
            group.push(m);
            todo.push(m);
            return false;
        });
    }
    return group;
}
function farOf(m) { return edgeAt(m.start, OPPOSITE[m.edge]); }
function roomOf(m, at) { return EDGES[m.edge].side === "low" ? farOf(m) - at : at - farOf(m); }
function barOf(m) { return EDGES[m.edge].axis === "y" ? LINK_BAR : LINK_BAR_W; }
function minOf(m) { return Math.max(barOf(m), (m.window.minSize || {})[EDGES[m.edge].size] || 0); }
function rectAt(m, at) {
    var k = EDGES[m.edge], g = copy(m.start), size = Math.max(minOf(m), roomOf(m, at)), max = (m.window.maxSize || {})[k.size] || 0;
    if (max >= minOf(m)) size = Math.min(size, Math.max(max, m.start[k.size]));
    g[k.size] = size;
    if (k.side === "low") g[k.axis] = farOf(m) - size;
    return g;
}
function alive(m) { return !m.window.deleted && !m.window.minimized; }
function linkStep(w, now) {
    var l = linking[idOf(w)];
    if (!l) return;
    Object.keys(EDGES).forEach(function (e) {
        // 動いた辺だけ（一度組んだ相手は離すまで変えない）
        if (!(e in l.groups) && Math.abs(edgeAt(now, e) - edgeAt(l.start, e)) > 1) l.groups[e] = LINK_ON ? groupOf(w, l.start, e) : [];
        (l.groups[e] || []).filter(alive).forEach(function (m) { m.window.frameGeometry = rectAt(m, edgeAt(now, e)); });
    });
}
function linkEnd(w) {
    var l = linking[idOf(w)];
    if (!l) return;
    delete linking[idOf(w)];
    if (w.deleted) return;
    var g = copy(w.frameGeometry), fixed = false; // Esc で取り消したときは元の形なので、相手も元へ戻る
    var lines = linesOf(workspace.clientArea(KWin.MaximizeArea, w.output, workspace.currentDesktop), w.output.name);
    Object.keys(l.groups).forEach(function (e) {
        var k = EDGES[e], at = edgeAt(g, e), group = l.groups[e].filter(alive), gone = [], stay = [];
        var moved = Math.abs(at - edgeAt(l.start, e)) > 1;
        if (moved) group.forEach(function (m) { (roomOf(m, at) <= barOf(m) ? gone : stay).push(m); }); else stay = group;
        gone.forEach(function (m) {
            m.window.minimized = true;
            reopened[idOf(m.window)] = usual[idOf(m.window)] ? usualRect(m.window) : m.start; // 開き直したときの大きさ（最小化と同時に戻しても、窓が応じない）
        });
        // 残る窓と自分の最小で、境目を置ける範囲
        var lo = -Infinity, hi = Infinity, own = Math.max(k.axis === "y" ? MIN_H : MIN_W, (w.minSize || {})[k.size] || 0), opp = edgeAt(g, OPPOSITE[e]);
        if (k.side === "low") hi = opp - own; else lo = opp + own;
        stay.forEach(function (m) {
            if (EDGES[m.edge].side === "low") hi = Math.min(hi, farOf(m) - minOf(m)); else lo = Math.max(lo, farOf(m) + minOf(m));
        });
        var facing = function (m) { return m.edge !== e; }, to = at, goneFacing = gone.filter(facing);
        if (goneFacing.length && !stay.some(facing)) { // 向かいが全部最小化したら、その分まで広がる（手前で止まる方に合わせる）
            to = goneFacing.map(farOf).reduce(function (p, q) { return k.side === "low" ? Math.max(p, q) : Math.min(p, q); });
        } else if (moved && GRID_ON) {
            var ok = lines[k.axis].filter(function (v) { return v >= lo - 1 && v <= hi + 1; });
            if (ok.length) to = ok.reduce(function (p, q) { return Math.abs(q - at) < Math.abs(p - at) ? q : p; });
            else if (lo <= hi) to = Math.max(lo, Math.min(hi, at));
        } else if (moved && lo <= hi) to = Math.max(lo, Math.min(hi, at));
        stay.forEach(function (m) { m.window.frameGeometry = moved ? rectAt(m, to) : m.start; });
        if (Math.abs(to - at) < 1) return;
        fixed = true;
        if (k.side === "low") { g[k.size] += g[k.axis] - to; g[k.axis] = to; } else g[k.size] = to - g[k.axis];
    });
    if (fixed) w.frameGeometry = g;
}
function linkWatch(w) {
    if (!w || !w.normalWindow) return;
    w.interactiveMoveResizeStarted.connect(function () {
        if (w.resize && linkable(w)) linking[idOf(w)] = { start: copy(w.frameGeometry), groups: {} };
        else delete linking[idOf(w)];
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
if (LINK_ON || GRID_ON) {
    workspace.windowList().forEach(linkWatch);
    workspace.windowAdded.connect(linkWatch);
    workspace.windowRemoved.connect(function (w) { delete linking[idOf(w)]; });
}
