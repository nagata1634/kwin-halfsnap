// build.sh が作る。直すのは src/ と koma の core/grid.js
// SPDX-FileCopyrightText: 2026 nagata1634
// SPDX-License-Identifier: MIT
// マス目の計算だけ。画面・窓・ウィジェットのことは知らない。入れ物は {x, y, width, height}。
// 端数は最初に捨てる（KWin は 1969.23、Plasma は 1969 と答えるため）。

function area(a) {
    return { x: Math.floor(a.x), y: Math.floor(a.y), width: Math.floor(a.width), height: Math.floor(a.height) };
}

/** 1 マスの大きさと列・行の数。112〜152 のうち余りが一番少ないもの（同じなら 128 に近い方）。狭すぎれば null */
function grid(box) {
    var a = area(box), best = null;
    for (var c = 112; c <= 152; c += 8) {
        var cols = Math.floor(a.width / c), rows = Math.floor(a.height / c);
        if (cols < 2 || rows < 1) continue;
        var score = 1 - cols * rows * c * c / (a.width * a.height) + Math.abs(c - 128) / 2000;
        if (!best || score < best.score - 1e-9) best = { score: score, cell: c, cols: cols, rows: rows };
    }
    if (!best) return null;
    return {
        cell: best.cell, cols: best.cols, rows: best.rows,
        x: a.x + Math.floor((a.width - best.cols * best.cell) / 2),
        y: a.y + Math.floor((a.height - best.rows * best.cell) / 2)
    };
}

/** マスの場所（左上の列・行と、何マスか）→ 画面上の四角。gap は内側に空けるすき間 */
function rect(g, col, row, w, h, gap) {
    var p = (gap || 0) / 2;
    return { x: g.x + col * g.cell + p, y: g.y + row * g.cell + p, width: w * g.cell - 2 * p, height: h * g.cell - 2 * p };
}

/** 画面上の点 → 一番近いマス（はみ出さないように寄せる） */
function cellAt(g, x, y, w, h) {
    function fit(v, max) { return Math.max(0, Math.min(Math.max(0, max), v)); }
    return { col: fit(Math.round((x - g.x) / g.cell), g.cols - w), row: fit(Math.round((y - g.y) / g.cell), g.rows - h) };
}

/** [{col,row,w,h}] の中に置けるか */
function free(g, items, col, row, w, h) {
    if (col < 0 || row < 0 || col + w > g.cols || row + h > g.rows) return false;
    return !items.some(function (i) { return col < i.col + i.w && i.col < col + w && row < i.row + i.h && i.row < row + h; });
}

/** 左上から順に、最初に空いている場所（無ければ null） */
function firstFree(g, items, w, h) {
    for (var row = 0; row + h <= g.rows; row++)
        for (var col = 0; col + w <= g.cols; col++)
            if (free(g, items, col, row, w, h)) return { col: col, row: row };
    return null;
}
// 半分寄せ: ふだんは自由に動かせるまま、キーで 全画面 → 半分 → さらに半分 に寄せる。
// 場所は「どちらの半分か」の並び（path）で持つ。例 [D, L] ＝ 下半分の左半分。[] ＝ 全画面。
// 手で動かした・大きさを変えた窓は、自由な窓として扱う（覚えた場所は捨てる）。
var AXIS = { L: "x", R: "x", U: "y", D: "y" };
var LOW = { x: "L", y: "U" }, HIGH = { x: "R", y: "D" };
var MAX_DEPTH = 4, MIN_W = 240, MIN_H = 140, SLACK = 4;
var SETTLE = 500; // 窓が頼んだ大きさに落ち着くのを待つ時間（ミリ秒）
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
    var r = rectOf(path, box, (screen || w.output).name);
    if (!r) return;
    if (w.maximizeMode) w.setMaximize(false, false);
    if (w.tile) w.tile = null;
    w.frameGeometry = r;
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
function bigEnough(w, r) {
    if (!r) return false;
    var m = w.minSize || { width: 0, height: 0 };
    return r.width >= Math.max(MIN_W, m.width) && r.height >= Math.max(MIN_H, m.height);
}

function press(d) {
    var w = workspace.activeWindow;
    if (!usable(w)) return;
    var s = current(w), box = workspace.clientArea(KWin.MaximizeArea, w.output, workspace.currentDesktop);
    // 最大化してある窓も「全画面」から始める
    if (!s && near(box, w.frameGeometry)) s = { path: [], free: w.maximizeMode ? null : copy(w.frameGeometry) };
    if (!s || s.filled) return place(w, d === "U" ? [] : [d], s ? s.free : copy(w.frameGeometry));
    var next = s.path.concat(d);
    if (next.length > MAX_DEPTH || !bigEnough(w, rectOf(next, box, w.output.name))) return;
    place(w, next, s.free);
}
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
    if (!bigEnough(w, rectOf(path, workspace.clientArea(KWin.MaximizeArea, o, workspace.currentDesktop), o.name))) return;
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

/** 手でつかんだ・別の操作で動かした窓は、落ち着く前でも自由な窓に戻す */
function watchHand(w) {
    if (w && w.normalWindow) w.interactiveMoveResizeStarted.connect(function () { delete snapped[idOf(w)]; });
}
workspace.windowList().forEach(watchHand);
workspace.windowAdded.connect(watchHand);
workspace.windowRemoved.connect(function (w) { delete snapped[idOf(w)]; });
[["Up", "U", "上"], ["Down", "D", "下"], ["Left", "L", "左"], ["Right", "R", "右"]].forEach(function (k) {
    registerShortcut("Half Snap " + k[0], "半分寄せ: " + k[2] + "の半分へ（自由な窓の上は全画面）", "Meta+" + k[0], function () { press(k[1]); });
    registerShortcut("Half Snap Move " + k[0], "半分寄せ: 同じ大きさのまま" + k[2] + "へ", "Meta+Shift+" + k[0], function () { move(k[1]); });
});
registerShortcut("Half Snap Back", "半分寄せ: 1 段戻す", "Meta+Shift+Backspace", back);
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
function fit() {
    var w = workspace.activeWindow;
    if (!usable(w)) return;
    var p = workspace.cursorPos, screen = w.output;
    workspace.screens.forEach(function (o) {
        var g = o.geometry;
        if (p.x >= g.x && p.x < g.x + g.width && p.y >= g.y && p.y < g.y + g.height) screen = o;
    });
    var box = area(workspace.clientArea(KWin.MaximizeArea, screen, workspace.currentDesktop)), covers = [], obstacles = [];
    workspace.stackingOrder.slice().reverse().forEach(function (o) { // 手前から奥へ
        if (idOf(o) === idOf(w) || !o.normalWindow || o.minimized || !o.output || o.output.name !== screen.name) return;
        if (o.desktops.length && o.desktops.indexOf(workspace.currentDesktop) < 0) return;
        if (o.activities && o.activities.length && o.activities.indexOf(workspace.currentActivity) < 0) return;
        var g = copy(o.frameGeometry), shown = visibleArea(g, covers);
        covers.push(g);
        if (shown >= g.width * g.height * FIT_HIDDEN && !(o.keepBelow)) obstacles.push(g);
    });
    var m = w.minSize || { width: 0, height: 0 };
    var list = emptyRects(box, obstacles, Math.max(MIN_W, m.width), Math.max(MIN_H, m.height));
    if (!list.length) return;
    var size = function (r) { return r.width * r.height; };
    var under = list.filter(function (r) { return p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height; });
    var best = (under.length ? under : list).sort(function (a, b) { return size(b) - size(a); })[0];
    if (w.maximizeMode) w.setMaximize(false, false);
    if (w.tile) w.tile = null;
    var s = current(w), free = s ? s.free : copy(w.frameGeometry);
    w.frameGeometry = best;
    remember(w, { path: [], placed: best, free: free, filled: true });
}
registerShortcut("Half Snap Fit", "半分寄せ: 空いている所に収める", "Meta+Shift+Return", fit);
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
