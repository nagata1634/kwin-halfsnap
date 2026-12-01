// build.sh が作る。直すのは src/main.js と koma の core/grid.js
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
var snapped = {}; // internalId → { path, placed: 置いた後の実際の形, free: 寄せる前の形 }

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
    return s && near(s.placed, w.frameGeometry) ? s : null;
}
function place(w, path, free, screen) {
    var box = workspace.clientArea(KWin.MaximizeArea, screen || w.output, workspace.currentDesktop);
    var r = rectOf(path, box, (screen || w.output).name);
    if (!r) return;
    if (w.maximizeMode) w.setMaximize(false, false);
    if (w.tile) w.tile = null;
    w.frameGeometry = r;
    snapped[idOf(w)] = { path: path, placed: copy(w.frameGeometry), free: free };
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
    if (!s) return place(w, d === "U" ? [] : [d], copy(w.frameGeometry));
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
    if (!s) {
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

workspace.windowRemoved.connect(function (w) { delete snapped[idOf(w)]; });
[["Up", "U", "上"], ["Down", "D", "下"], ["Left", "L", "左"], ["Right", "R", "右"]].forEach(function (k) {
    registerShortcut("Half Snap " + k[0], "半分寄せ: " + k[2] + "の半分へ（自由な窓の上は全画面）", "Meta+" + k[0], function () { press(k[1]); });
    registerShortcut("Half Snap Move " + k[0], "半分寄せ: 同じ大きさのまま" + k[2] + "へ", "Meta+Shift+" + k[0], function () { move(k[1]); });
});
registerShortcut("Half Snap Back", "半分寄せ: 1 段戻す", "Meta+Shift+Backspace", back);
