// 半分寄せ: ふだんは自由に動かせるまま、キーで 全画面 → 半分 → さらに半分 に寄せる。
// 場所は「どちらの半分か」の並び（path）で持つ。例 [D, L] ＝ 下半分の左半分。[] ＝ 全画面。
// 手で動かした・大きさを変えた窓は、自由な窓として扱う（覚えた場所は捨てる）。
var AXIS = { L: "x", R: "x", U: "y", D: "y" };
var LOW = { x: "L", y: "U" }, HIGH = { x: "R", y: "D" };
var MIN_COLS = 2, MIN_ROWS = 1, MIN_W = 224, MIN_H = 112, SLACK = 4; // 一番小さいのはウィジェットの最小（2×1 マス）
var SETTLE = 500; // 窓が頼んだ大きさに落ち着くのを待つ時間（ミリ秒）
var restUntil = 0;
var away = null; // 矢印で最小化したばかりの窓 { window, rect, path, free, by, at }。ほかの窓を選ぶまで、↑ で戻せる
var usual = {};   // 寄せる前の、ふだんの形（最小化した窓を開き直すとき）
var reopened = {}; // 開き直したときに戻す形
var carried = {}; // マウスで運んだ窓（次の矢印で、運んだ先の空きに収める）
var snapped = {}; // internalId → { path, placed: 置いた後の実際の形, free: 寄せる前の形, settling: 落ち着くのを待っている }

/** 駒のために空ける列・行。設定は「DP-8=R2, DP-7=B1」（L・R＝列、T・B＝行） */
function reserveOf(name) {
    var out = { L: 0, R: 0, T: 0, B: 0 };
    String(readConfig("Reserve", "") || "").split(",").forEach(function (item) {
        var m = /^\s*(\S+?)\s*=\s*((?:[LRTB]\d\s*)+)$/.exec(item);
        if (m && m[1] === name) m[2].replace(/([LRTB])(\d)/g, function (_, k, n) { out[k] = +n; });
    });
    return out;
}
/** 使ってよい範囲とマスの線（マス目は koma の core/grid.js）。線は画面の端を必ず含む（余りは端のマスが引き受ける） */
function linesOf(box, name) {
    var a = area(box), g = grid(a);
    if (!g) return { x: [a.x, a.x + a.width], y: [a.y, a.y + a.height] };
    function axis(from, size, first, n) {
        var out = [from];
        for (var i = 1; i < n; i++) out.push(first + i * g.cell);
        out.push(from + size);
        return out;
    }
    var r = reserveOf(name), x = axis(a.x, a.width, g.x, g.cols), y = axis(a.y, a.height, g.y, g.rows);
    function cut(list, low, high) { return low + high <= list.length - 3 ? list.slice(low, list.length - high) : list; }
    return { x: cut(x, r.L, r.R), y: cut(y, r.T, r.B) };
}
/** マスの線で半分に割っていく。1 マスより細かくはしない（割れなければ null） */
function rectOf(path, a, name) {
    var l = linesOf(a, name), box = { x: [0, l.x.length - 1], y: [0, l.y.length - 1] };
    for (var i = 0; i < path.length; i++) {
        var ax = AXIS[path[i]], b = box[ax], n = b[1] - b[0];
        if (n < 2) return null;
        var mid = b[0] + Math.ceil(n / 2);
        box[ax] = path[i] === LOW[ax] ? [b[0], mid] : [mid, b[1]];
    }
    var x1 = l.x[box.x[0]], y1 = l.y[box.y[0]];
    return { x: x1, y: y1, width: l.x[box.x[1]] - x1, height: l.y[box.y[1]] - y1 };
}

/** 同じ大きさのまま 1 つ隣へ。はみ出すなら null（その軸で 2 進の繰り上げ・繰り下げ） */
function neighbour(path, d) {
    var ax = AXIS[d], out = path.slice(), low = LOW[ax], high = HIGH[ax], up = d === high;
    for (var i = out.length - 1; i >= 0; i--) {
        if (AXIS[out[i]] !== ax) continue;
        if (out[i] === (up ? low : high)) { out[i] = up ? high : low; return out; }
        out[i] = up ? low : high;
    }
    return null;
}

function near(a, b) {
    return Math.abs(a.x - b.x) <= SLACK && Math.abs(a.y - b.y) <= SLACK
        && Math.abs(a.width - b.width) <= SLACK && Math.abs(a.height - b.height) <= SLACK;
}
function copy(g) { return { x: g.x, y: g.y, width: g.width, height: g.height }; }
function idOf(w) { return String(w.internalId); }

function usable(w) {
    return w && w.normalWindow && !w.fullScreen && !w.minimized && w.resizeable && w.moveable;
}
function current(w) {
    var s = snapped[idOf(w)];
    // 頼んだ直後の frameGeometry はまだ前の形（Wayland では窓が応じてから変わる）。落ち着くまでは比べない
    return s && (s.settling || near(s.placed, w.frameGeometry)) ? s : null;
}
function place(w, path, free, screen) {
    var box = workspace.clientArea(KWin.MaximizeArea, screen || w.output, workspace.currentDesktop);
    var r = fitApp(w, rectOf(path, box, (screen || w.output).name), path, box);
    if (!r) return;
    if (w.maximizeMode) w.setMaximize(false, false);
    if (w.tile) w.tile = null;
    w.frameGeometry = r;
    if (free) usual[idOf(w)] = free;
    remember(w, { path: path, placed: r, free: free });
}
/** 置いた場所を覚える。落ち着いた後の実際の形（アプリの都合で少しずれる）を、後で手で動かされたかの目安にする */
function remember(w, s) {
    var id = idOf(w), t = new QTimer();
    s.settling = t;
    snapped[id] = s;
    t.interval = SETTLE;
    t.singleShot = true;
    t.timeout.connect(function () {
        s.settling = null;
        if (snapped[id] === s && !w.deleted) s.placed = copy(w.frameGeometry);
    });
    t.start();
}
/** アプリの最小より小さくしない。寄せた側の端は動かさず、反対側へはみ出させる */
function fitApp(w, r, path, box) {
    if (!r) return null;
    var m = w.minSize || { width: 0, height: 0 }, out = copy(r);
    [["x", "width"], ["y", "height"]].forEach(function (k) {
        var need = Math.min(m[k[1]] || 0, box[k[1]]);
        if (out[k[1]] >= need) return;
        var last = path.filter(function (p) { return AXIS[p] === k[0]; }).pop();
        if (last === HIGH[k[0]]) out[k[0]] -= need - out[k[1]];
        out[k[1]] = need;
        out[k[0]] = Math.max(box[k[0]], Math.min(out[k[0]], box[k[0]] + box[k[1]] - need));
    });
    return out;
}

function press(d) {
    if (away && d === "U" && comeBack()) return;
    if (Date.now() < restUntil) return;
    away = null;
    var w = workspace.activeWindow;
    if (!usable(w)) return;
    var s = current(w), box = workspace.clientArea(KWin.MaximizeArea, w.output, workspace.currentDesktop);
    var wasCarried = carried[idOf(w)];
    delete carried[idOf(w)];
    if (!s && wasCarried && fitCarried(w)) return;
    // 最大化してある窓も「全画面」から始める
    if (!s && near(box, w.frameGeometry)) s = { path: [], free: w.maximizeMode ? null : copy(w.frameGeometry) };
    if (!s || s.filled) return place(w, d === "U" ? [] : [d], s ? s.free : copy(w.frameGeometry));
    // 反対の端に付いている窓は、その向きへ伸ばす（ほかの窓に重なってもよい）。それ以外は、その向きの半分に割る
    for (var i = s.path.length - 1; i >= 0; i--) {
        if (AXIS[s.path[i]] !== AXIS[d]) continue;
        if (s.path[i] === d) break;
        return place(w, s.path.slice(0, i).concat(s.path.slice(i + 1)), s.free);
    }
    var next = s.path.concat(d);
    if (!fitsGrid(next, box, w.output.name)) return putAway(w, s, d);
    // アプリがそれ以上縮まず、押しても変わらないところまで来たら最小化
    if (near(fitApp(w, rectOf(next, box, w.output.name), next, box), fitApp(w, rectOf(s.path, box, w.output.name), s.path, box))) return putAway(w, s, d);
    place(w, next, s.free);
}
/** 割った先がウィジェットの最小（2×1 マス）以上か */
function fitsGrid(path, box, name) {
    var r = rectOf(path, box, name), g = grid(area(box));
    return !!r && (!g || (r.width >= g.cell * MIN_COLS - 1 && r.height >= g.cell * MIN_ROWS - 1));
}
/** これ以上小さくできないので最小化する。ほかに見えている窓があるときだけ */
function putAway(w, s, d) {
    if (!w.minimizable || LINK_SKIP.test(String(w.resourceClass || "") + " " + String(w.resourceName || ""))) return;
    var others = workspace.stackingOrder.some(function (o) { return idOf(o) !== idOf(w) && shownOn(o, w.output) && !o.keepBelow && !o.skipTaskbar; });
    if (!others) return;
    away = { window: w, rect: copy(w.frameGeometry), path: s.path, free: s.free, by: d, at: Date.now() };
    w.minimized = true;
    reopened[idOf(w)] = usualRect(w);
    restUntil = Date.now() + 800; // 押し続けた勢いで、次の窓まで動かさない
}
/** マス目ではない、ふだんの大きさ。分からなければ画面の 6 割（アプリの最小より小さくしない） */
function usualRect(w) {
    var box = area(workspace.clientArea(KWin.MaximizeArea, w.output, workspace.currentDesktop)), m = w.minSize || { width: 0, height: 0 }, u = usual[idOf(w)];
    var big = u && u.width >= box.width - SLACK && u.height >= box.height - SLACK;
    var width = Math.min(box.width, Math.max(m.width, u && !big ? u.width : box.width * 0.6)), height = Math.min(box.height, Math.max(m.height, u && !big ? u.height : box.height * 0.6));
    var x = u && !big ? u.x : box.x + (box.width - width) / 2, y = u && !big ? u.y : box.y + (box.height - height) / 2;
    return { x: Math.max(box.x, Math.min(x, box.x + box.width - width)), y: Math.max(box.y, Math.min(y, box.y + box.height - height)), width: width, height: height };
}
/** 最小化したばかりの窓を、消える直前の形で戻す。↑ を押し続けて消したときは、その勢いでは戻さない */
function comeBack() {
    var a = away, w = a.window;
    if (w.deleted || !w.minimized) { away = null; return false; }
    if (a.by === "U" && Date.now() < restUntil) return true;
    away = null;
    reopened[idOf(w)] = a.rect;
    w.minimized = false;
    workspace.activeWindow = w;
    remember(w, { path: a.path, placed: a.rect, free: a.free });
    return true;
}
// 最小化した直後に KWin が自動で選ぶ窓は数えない。その後に本人が選んだら、↑ はその窓のもの
workspace.windowActivated.connect(function (w) {
    if (away && w && idOf(w) !== idOf(away.window) && Date.now() - away.at > 1000) away = null; // マウスの下の窓が選ばれる設定では、少し遅れる
});
/** 1 段戻す。全画面からは、寄せる前の形へ */
function back() {
    var w = workspace.activeWindow;
    if (!usable(w)) return;
    var s = current(w);
    if (!s) return;
    if (s.path.length) return place(w, s.path.slice(0, -1), s.free);
    delete snapped[idOf(w)];
    if (s.free) w.frameGeometry = s.free;
}
function move(d) {
    var w = workspace.activeWindow;
    if (!usable(w)) return;
    var s = current(w);
    // 自由な窓は、今までの「隣の画面へ」と同じ
    if (!s || s.filled) {
        var to = screenTowards(w.output, d);
        if (to) workspace.sendClientToScreen(w, to);
        return;
    }
    var next = neighbour(s.path, d);
    if (next) return place(w, next, s.free);
    var o = screenTowards(w.output, d);
    if (!o) return;
    // 隣の画面では、手前の端から入る
    var ax = AXIS[d], entry = d === HIGH[ax] ? LOW[ax] : HIGH[ax];
    var path = s.path.map(function (p) { return AXIS[p] === ax ? entry : p; });
    place(w, path, s.free, o);
}
function screenTowards(from, d) {
    var f = from.geometry, best = null, bestGap = 0;
    workspace.screens.forEach(function (o) {
        var g = o.geometry;
        if (o === from || o.name === from.name) return;
        var gap = d === "R" ? g.x - (f.x + f.width) : d === "L" ? f.x - (g.x + g.width)
            : d === "D" ? g.y - (f.y + f.height) : f.y - (g.y + g.height);
        var overlap = AXIS[d] === "x" ? Math.min(f.y + f.height, g.y + g.height) - Math.max(f.y, g.y)
            : Math.min(f.x + f.width, g.x + g.width) - Math.max(f.x, g.x);
        if (gap < -SLACK || overlap <= 0) return;
        if (!best || gap < bestGap) { best = o; bestGap = gap; }
    });
    return best;
}

/** 手でつかんだ窓は、落ち着く前でも自由な窓に戻す。運び終わった窓は覚えておく */
function watchHand(w) {
    if (!w || !w.normalWindow) return;
    var moving = false;
    w.minimizedChanged.connect(function () {
        var g = reopened[idOf(w)];
        if (w.minimized || !g) return;
        delete reopened[idOf(w)];
        delete snapped[idOf(w)];
        w.frameGeometry = g;
    });
    w.interactiveMoveResizeStarted.connect(function () { moving = w.move; delete snapped[idOf(w)]; });
    w.interactiveMoveResizeFinished.connect(function () { if (moving) carried[idOf(w)] = true; });
}
workspace.windowList().forEach(watchHand);
workspace.windowAdded.connect(watchHand);
workspace.windowRemoved.connect(function (w) { delete snapped[idOf(w)]; delete carried[idOf(w)]; delete usual[idOf(w)]; delete reopened[idOf(w)]; });
[["Up", "U", "上"], ["Down", "D", "下"], ["Left", "L", "左"], ["Right", "R", "右"]].forEach(function (k) {
    registerShortcut("Half Snap " + k[0], "半分寄せ: " + k[2] + "の半分へ（自由な窓の上は全画面）", "Meta+" + k[0], function () { press(k[1]); });
    registerShortcut("Half Snap Move " + k[0], "半分寄せ: 同じ大きさのまま" + k[2] + "へ", "Meta+Shift+" + k[0], function () { move(k[1]); });
});
registerShortcut("Half Snap Back", "半分寄せ: 1 段戻す", "Meta+Shift+Backspace", back);
