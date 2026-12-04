// Half Snap — SPDX-License-Identifier: MIT
// 作られたファイル。直すのは src/ と koma の core/grid.js（https://github.com/nagata1634/kwin-halfsnap）

// ======== koma core/grid.js ========
// SPDX-FileCopyrightText: 2026 nagata1634
// SPDX-License-Identifier: MIT
// マス目の計算だけ。画面・窓・ウィジェットのことは知らない。入れ物は {x, y, width, height}。
// 端数は最初に捨てる（KWin は 1969.23、Plasma は 1969 と答えるため）。

function area(a) {
    return { x: Math.floor(a.x), y: Math.floor(a.y), width: Math.floor(a.width), height: Math.floor(a.height) };
}

/**
 * 画面ごとに決めた列・行の数。書き方は「1108x1969=9x16, 1969x1108=16x8」（画面全体の大きさ=列x行）。
 * 大きさは 3 まで違っても同じ画面とみなす（倍率 1.3 だと 1107.69 を 1107 とも 1108 とも答えるため）。合う物が無ければ null
 */
function fixedOf(spec, width, height) {
    var found = null;
    String(spec || "").split(",").forEach(function (item) {
        var m = /^\s*(\d+)x(\d+)\s*=\s*(\d+)x(\d+)\s*$/.exec(item);
        if (!m || found) return;
        if (Math.abs(Number(m[1]) - width) <= 3 && Math.abs(Number(m[2]) - height) <= 3)
            found = { cols: Number(m[3]), rows: Number(m[4]) };
    });
    return found && found.cols >= 2 && found.rows >= 1 && found.cols < 100 && found.rows < 100 ? found : null;
}

/** 偶数に切り下げる。駒は 1x1 以外すべて偶数の大きさなので、列・行を偶数にすると 2 マス単位で端まできっちり埋まる（2026-12-04 本人） */
function even(n) {
    return n - n % 2;
}

/**
 * 1 マスの大きさと列・行の数。列・行は必ず偶数（決めた数が奇数でも偶数に切り下げて使う）。
 * 数が決めてあれば（fixed）それに従う。無ければ 112〜152 のうち余りが一番少ないもの（同じなら 128 に近い方）。狭すぎれば null
 */
function grid(box, fixed) {
    var a = area(box), best = null;
    var fc = fixed ? Math.max(2, even(fixed.cols)) : 0, fr = fixed ? Math.max(2, even(fixed.rows)) : 0;
    var size = fixed ? Math.floor(Math.min(a.width / fc, a.height / fr)) : 0;
    if (size >= 48) best = { cell: size, cols: fc, rows: fr };
    // 決めた数が無い（または狭すぎて 1 マスが 48 未満）ときだけ自動で選ぶ
    for (var c = 112; c <= 152 && !(size >= 48); c += 8) {
        var cols = even(Math.floor(a.width / c)), rows = even(Math.floor(a.height / c));
        if (cols < 2 || rows < 2) continue;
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

/** 駒の大きさは 7 種だけ（自由な大きさは認めない。崩れを減らすため。2026-12-02 本人） */
var SIZES = [
    { name: "tiny", w: 1, h: 1 },
    { name: "small", w: 2, h: 2 },
    { name: "medium", w: 4, h: 2 },
    { name: "large", w: 4, h: 4 },
    { name: "wide", w: 6, h: 2 },
    { name: "tall", w: 2, h: 4 },
    { name: "huge", w: 6, h: 4 }
];

/**
 * w×h マスに一番近い種類。画面に入り、駒が使えると言った大きさ（allowed: ["4x2", …]。無ければ全部）だけから選ぶ。
 * 同じ近さなら小さい方。選べるものが無ければ、画面に入る一番小さい種類
 */
function nearestSize(w, h, cols, rows, allowed) {
    var ok = function (s) { return !allowed || !allowed.length || allowed.indexOf(s.w + "x" + s.h) >= 0; };
    var best = null;
    SIZES.forEach(function (s) {
        if (s.w > cols || s.h > rows || !ok(s)) return;
        var d = Math.abs(s.w - w) + Math.abs(s.h - h), area = s.w * s.h;
        if (!best || d < best.d || (d === best.d && area < best.area)) best = { name: s.name, w: s.w, h: s.h, d: d, area: area };
    });
    if (best) return { name: best.name, w: best.w, h: best.h };
    return allowed && allowed.length ? nearestSize(w, h, cols, rows, null) : { name: "tiny", w: 1, h: 1 };
}

/** 7 種の名前に当たる "WxH" だけを残す（駒の情報ファイルの X-Koma.sizes を読むとき） */
function knownSizes(list) {
    return (list || []).filter(function (x) { return SIZES.some(function (s) { return s.w + "x" + s.h === x; }); });
}

/** 駒の中から、自分の箱の大きさ（px）でどの種類か見分ける。縦横の比と、正方形なら広さで */
function sizeName(width, height) {
    if (!(width > 0 && height > 0)) return "small";
    var r = width / height;
    if (r >= 2.6) return "wide";
    if (r >= 1.8) return "medium";
    if (r >= 1.25) return "huge";
    if (r <= 0.75) return "tall";
    var m = Math.min(width, height);
    return m < 165 ? "tiny" : m < 350 ? "small" : "large";
}

// ======== src/10-settings.js ========
// 設定と、動きを決める数字。

var MIN_COLS = 2; // 一番小さい窓（ウィジェットの最小と同じ 2×1 マス）
var MIN_ROWS = 1;
var MIN_WIDTH = 224; // 2×1 マスの、あり得る一番小さい大きさ
var MIN_HEIGHT = 112;
var SLACK = 4; // 同じ形とみなす差
var TOUCH = 6; // 端が付いているとみなす差
var MIN_SHARED = 40; // 境目を共有しているとみなす長さ
var RATIOS = [1 / 3, 1 / 2, 2 / 3]; // 手で動かした境目が吸い付く比率（コマのマス目の数に対する）
var RATIO_PULL = 48; // この距離より近ければ比率の線に吸い付く
var TAB_BAR_HEIGHT = 44; // タブの帯だけの高さ（これ以下まで縮めたら最小化）
var TAB_BAR_WIDTH = 120; // 左右に並べたときの、帯とみなす幅
var VISIBLE_RATIO = 0.5; // 見えている割合がこれより小さい窓は、無いものとして考える
var DEFAULT_RATIO = 0.6; // ふだんの大きさが分からない窓の大きさ（画面に対する割合）

var SETTLE_MS = 500; // 窓が頼んだ大きさに落ち着くのを待つ時間
var RELEASE_MS = 250; // ドラッグを離した後、落ち着くのを待つ時間
var REST_MS = 800; // 最小化した直後、押し続けた勢いを無視する時間
var AUTO_FOCUS_MS = 1000; // 最小化した後、KWin が自動で次の窓を選ぶまでの時間

function isOn(name) {
    return String(readConfig(name, true)) !== "false" && readConfig(name, true) !== "";
}
var LINK_ON = isOn("Link"); // 境目の連動
var GRID_ON = isOn("GridResize"); // 手で変えた端をマス目に揃える
var SKIP = new RegExp(String(readConfig("LinkSkip", "zoom") || "^$"), "i"); // 連動・最小化をしないアプリ

/** 画面ごとに決めた列・行の数（koma の土台と同じ設定「1108x1969=9x16」。koma grid が両方に書く）。無ければ自動 */
function fixedFor(screenName) {
    var spec = String(readConfig("Grids", "") || "");
    if (!spec) return null;
    var outputs = workspace.screens || [];
    for (var i = 0; i < outputs.length; i++) {
        if (outputs[i].name !== screenName) continue;
        var g = outputs[i].geometry;
        return fixedOf(spec, Math.round(g.width), Math.round(g.height));
    }
    return null;
}

/**
 * koma が渡したマス目（kwinrc [Script-halfsnap] Koma_<画面名>=x,y,マス,列,行,画面の幅,画面の高さ）。
 * あればそれに従う＝駒と窓が同じ線に揃い、マス目の計算が変わっても koma だけ直せば済む（2026-12-04）。
 * 画面の大きさが今と違う（古い記録）・壊れているときは null（自分で計算する）
 */
function komaGridFor(screenName) {
    var v = String(readConfig("Koma_" + screenName, "") || "").split(",").map(Number);
    if (v.length !== 7 || v.some(isNaN) || v[2] < 16 || v[3] < 1 || v[4] < 1) return null;
    var outputs = workspace.screens || [];
    for (var i = 0; i < outputs.length; i++) {
        if (outputs[i].name !== screenName) continue;
        var g = outputs[i].geometry;
        if (Math.abs(g.width - v[5]) > 3 || Math.abs(g.height - v[6]) > 3) return null;
        return { x: v[0], y: v[1], cell: v[2], cols: v[3], rows: v[4] };
    }
    return null;
}

/** 窓を揃えるマス目。koma が渡したものがあればそれ、無ければ自分で計算する */
function cellsFor(box, screenName) {
    return komaGridFor(screenName) || grid(area(box), fixedFor(screenName));
}

/** 駒のために空ける列・行。設定は「DP-8=R2, DP-7=B1」（L・R＝列、T・B＝行） */
function reserveOf(screenName) {
    var reserved = { L: 0, R: 0, T: 0, B: 0 };
    String(readConfig("Reserve", "") || "")
        .split(",")
        .forEach(function (item) {
            var match = /^\s*(\S+?)\s*=\s*((?:[LRTB]\d\s*)+)$/.exec(item);
            if (!match || match[1] !== screenName) return;
            match[2].replace(/([LRTB])(\d)/g, function (_, side, count) {
                reserved[side] = Number(count);
            });
        });
    return reserved;
}

// ======== src/20-window.js ========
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

// ======== src/30-path.js ========
// 場所は「どちらの半分か」の並び（path）で表す。例 [D, L] ＝ 下半分の左半分。[] ＝ 全画面。

var AXIS = { L: "x", R: "x", U: "y", D: "y" };
var LOW = { x: "L", y: "U" };
var HIGH = { x: "R", y: "D" };
var SIZE = { x: "width", y: "height" };

/** マスの線。画面の端を必ず含む（余りは端のマスが引き受ける） */
function linesOf(box, screenName) {
    var whole = area(box);
    var cells = cellsFor(whole, screenName);
    if (!cells) return { x: [whole.x, whole.x + whole.width], y: [whole.y, whole.y + whole.height] };

    // koma のマス目は窓の範囲とずれることがあるので、範囲の内側の線だけ使う
    function axisLines(from, size, first, count) {
        var lines = [from];
        for (var i = 1; i < count; i++) {
            var at = first + i * cells.cell;
            if (at > from + MIN_SHARED / 2 && at < from + size - MIN_SHARED / 2) lines.push(at);
        }
        lines.push(from + size);
        return lines;
    }
    function withoutReserved(lines, low, high) {
        return low + high <= lines.length - 3 ? lines.slice(low, lines.length - high) : lines;
    }
    var reserved = reserveOf(screenName);
    return {
        x: withoutReserved(axisLines(whole.x, whole.width, cells.x, cells.cols), reserved.L, reserved.R),
        y: withoutReserved(axisLines(whole.y, whole.height, cells.y, cells.rows), reserved.T, reserved.B),
    };
}

/** path の四角。1 マスより細かくは割れない（割れなければ null） */
function rectOf(path, box, screenName) {
    var lines = linesOf(box, screenName);
    var range = { x: [0, lines.x.length - 1], y: [0, lines.y.length - 1] };
    for (var i = 0; i < path.length; i++) {
        var axis = AXIS[path[i]];
        var from = range[axis][0];
        var to = range[axis][1];
        if (to - from < 2) return null;
        var middle = from + Math.ceil((to - from) / 2);
        range[axis] = path[i] === LOW[axis] ? [from, middle] : [middle, to];
    }
    var x = lines.x[range.x[0]];
    var y = lines.y[range.y[0]];
    return { x: x, y: y, width: lines.x[range.x[1]] - x, height: lines.y[range.y[1]] - y };
}

/** 割った先がウィジェットの最小（2×1 マス）以上か */
function fitsGrid(path, box, screenName) {
    var rect = rectOf(path, box, screenName);
    var cells = cellsFor(area(box), screenName);
    if (!rect) return false;
    return !cells || (rect.width >= cells.cell * MIN_COLS - 1 && rect.height >= cells.cell * MIN_ROWS - 1);
}

/** 同じ大きさのまま 1 つ隣へ。はみ出すなら null（その軸で 2 進の繰り上げ・繰り下げ） */
function neighbour(path, direction) {
    var axis = AXIS[direction];
    var forward = direction === HIGH[axis];
    var next = path.slice();
    for (var i = next.length - 1; i >= 0; i--) {
        if (AXIS[next[i]] !== axis) continue;
        if (next[i] === (forward ? LOW[axis] : HIGH[axis])) {
            next[i] = direction;
            return next;
        }
        next[i] = forward ? LOW[axis] : HIGH[axis];
    }
    return null;
}

/** 反対の端に付いていれば、その向きへ伸ばした path。そうでなければ null */
function grown(path, direction) {
    for (var i = path.length - 1; i >= 0; i--) {
        if (AXIS[path[i]] !== AXIS[direction]) continue;
        if (path[i] === direction) return null;
        return path.slice(0, i).concat(path.slice(i + 1));
    }
    return null;
}

/** アプリの最小より小さくしない。寄せた側の端は動かさず、反対側へはみ出させる */
function fitApp(win, rect, path, box) {
    if (!rect) return null;
    var out = copy(rect);
    ["x", "y"].forEach(function (axis) {
        var size = SIZE[axis];
        var need = Math.min(minSizeOf(win)[size] || 0, box[size]);
        if (out[size] >= need) return;
        var lastHalf = path.filter(function (half) { return AXIS[half] === axis; }).pop();
        if (lastHalf === HIGH[axis]) out[axis] -= need - out[size];
        out[size] = need;
        out[axis] = clamp(out[axis], box[axis], box[axis] + box[size] - need);
    });
    return out;
}

// ======== src/40-place.js ========
// 窓を置き、置いた場所を覚える。手で動かした・大きさを変えた窓は、自由な窓として扱う。

var snapped = {}; // 窓 → { path, placed: 置いた形, free: 寄せる前の形, filled: 空きに収めた, settling: 落ち着き待ち }
var usual = {}; // 窓 → 寄せる前の、ふだんの形
var reopened = {}; // 窓 → 最小化から開き直したときに戻す形
var carried = {}; // 窓 → マウスで運んだばかり（次の矢印で、運んだ先の空きに収める）

/** 寄せてある窓なら、その記録。自由な窓なら null */
function current(win) {
    var state = snapped[idOf(win)];
    // 頼んだ直後の frameGeometry はまだ前の形（Wayland では窓が応じてから変わる）。落ち着くまでは比べない
    return state && (state.settling || near(state.placed, win.frameGeometry)) ? state : null;
}

/** 覚える。落ち着いた後の実際の形（アプリの都合で少しずれる）を、後で手で動かされたかの目安にする */
function remember(win, state) {
    var id = idOf(win);
    snapped[id] = state;
    state.settling = true;
    state.timer = runLater(SETTLE_MS, function () {
        state.settling = false;
        if (snapped[id] === state && !win.deleted) state.placed = copy(win.frameGeometry);
    });
}

function moveTo(win, rect, free) {
    if (win.maximizeMode) win.setMaximize(false, false);
    if (win.tile) win.tile = null;
    win.frameGeometry = rect;
    if (free) usual[idOf(win)] = free;
}

function place(win, path, free, screen) {
    var target = screen || win.output;
    var box = workAreaOf(target);
    var rect = fitApp(win, rectOf(path, box, target.name), path, box);
    if (!rect) return;
    moveTo(win, rect, free);
    remember(win, { path: path, placed: rect, free: free });
}

/** マス目ではない、ふだんの形。分からなければ画面の 6 割（アプリの最小より小さくしない） */
function usualRect(win) {
    var box = area(workAreaOf(win.output));
    var known = usual[idOf(win)];
    if (known && known.width >= box.width - SLACK && known.height >= box.height - SLACK) known = null; // 全画面は数えない
    var out = {};
    ["x", "y"].forEach(function (axis) {
        var size = SIZE[axis];
        var wanted = known ? known[size] : box[size] * DEFAULT_RATIO;
        out[size] = Math.min(box[size], Math.max(minSizeOf(win)[size], wanted));
        var start = known ? known[axis] : box[axis] + (box[size] - out[size]) / 2;
        out[axis] = clamp(start, box[axis], box[axis] + box[size] - out[size]);
    });
    return { x: out.x, y: out.y, width: out.width, height: out.height };
}

function forget(win) {
    [snapped, usual, reopened, carried].forEach(function (table) {
        delete table[idOf(win)];
    });
}

function watchHands(win) {
    if (!win || !win.normalWindow) return;
    var moving = false;
    // つかんだら、落ち着く前でも自由な窓に戻す
    win.interactiveMoveResizeStarted.connect(function () {
        moving = win.move;
        delete snapped[idOf(win)];
    });
    win.interactiveMoveResizeFinished.connect(function () {
        if (moving) carried[idOf(win)] = true;
    });
    // 最小化と同時に大きさを戻しても窓が応じないので、開き直したときに戻す
    win.minimizedChanged.connect(function () {
        var rect = reopened[idOf(win)];
        if (win.minimized || !rect) return;
        delete reopened[idOf(win)];
        delete snapped[idOf(win)];
        win.frameGeometry = rect;
    });
}
workspace.windowList().forEach(watchHands);
workspace.windowAdded.connect(watchHands);
workspace.windowRemoved.connect(forget);

// ======== src/50-keys.js ========
// 矢印キー: 寄せる・割る・伸ばす・最小化する・隣へ動かす・戻す。

var OPPOSITE = { U: "D", D: "U", L: "R", R: "L" };
var restUntil = 0; // この時刻まで矢印を無視する
var away = null; // 矢印で最小化したばかりの窓。ほかの窓を選ぶまで、↑ で戻せる

function press(direction) {
    if (away && direction === "U" && comeBack()) return;
    if (Date.now() < restUntil) return;
    away = null;

    var win = workspace.activeWindow;
    if (!usable(win)) return;
    var box = workAreaOf(win.output);
    var state = current(win);
    var wasCarried = carried[idOf(win)];
    delete carried[idOf(win)];

    if (!state && wasCarried && fillCarried(win)) return;
    // 最大化してある窓も「全画面」から始める
    if (!state && near(box, win.frameGeometry)) {
        state = { path: [], free: win.maximizeMode ? null : copy(win.frameGeometry) };
    }
    // すき間を埋めて画面いっぱいになった窓は、ふつうの全画面として割る。埋める前の半分（from）に戻すと、
    // Meta+↑ で左右の半分になってしまった（2026-12-04 本人）
    if (state && state.filled && near(box, win.frameGeometry)) state = { path: [], free: state.free };
    // 窓と窓のすき間に挟まっていれば、まずすき間を埋める（2026-12-02 本人）。
    // 押した向きに空きが無くても、同じ縦（横）の反対側にすき間があればそちらを埋める
    // 押した向きに別の窓があれば、まずその窓の手前で止める。次の一押しで端まで（2026-12-03 本人）
    // キーで半分に寄せた窓では、反対側は埋めない。縮めてできたすき間を次の一押しで埋め戻し、
    // 「1 マス下がる → 元に戻る」を繰り返して小さくできなかった（2026-12-03 本人。縮めるときは 1/2 を繰り返す）
    var halving = state && !state.filled;
    if (
        extendToGap(win, direction, true, state) ||
        extendToGap(win, direction, false, state) ||
        (!halving && extendToGap(win, OPPOSITE[direction], false, state))
    )
        return;
    if (state && state.filled && direction === "U") {
        // 埋めた窓の ↑ は、左右の半分を保ったまま上まで（半分でなければ全画面）
        var from = state.from ? grown(state.from, direction) || state.from : sidePath(win, box);
        return place(win, from, state.free);
    }
    if (!state || state.filled) {
        var free = state ? state.free : copy(win.frameGeometry);
        return place(win, direction === "U" ? [] : [direction], free);
    }
    // 反対の端に付いていれば伸ばす（ほかの窓に重なってもよい）。それ以外は割る
    var bigger = grown(state.path, direction);
    if (bigger) return place(win, bigger, state.free);
    var smaller = state.path.concat(direction);
    if (canShrink(win, state.path, smaller, box)) return place(win, smaller, state.free);
    putAway(win, state, direction);
}

/**
 * 窓と窓のすき間を埋める。
 * loose=false: 反対側が窓か画面の端に接していて、先に別の窓があるときだけ、その窓の手前まで。
 * loose=true : 押した向きの空きを、次の窓か画面の端まで（2026-12-02 本人）。
 *              ただし、画面の幅（高さ）いっぱいで、ほかの窓と積まれている窓だけ。それ以外は今までどおり
 */
function extendToGap(win, direction, loose, before) {
    var axis = AXIS[direction], size = SIZE[axis], side = axis === "x" ? "y" : "x", forward = direction === HIGH[axis];
    var g = copy(win.frameGeometry), box = area(workAreaOf(win.output));
    var edge = forward ? g[axis] + g[size] : g[axis];
    var back = forward ? g[axis] : g[axis] + g[size];
    var anchored = Math.abs(back - (forward ? box[axis] : box[axis] + box[size])) <= SLACK;
    var limit = null, stacked = false;
    visibleWindows(win.output, function (other) { return copy(other.frameGeometry); }).forEach(function (other) {
        if (idOf(other) === idOf(win) || other.keepBelow) return;
        var o = copy(other.frameGeometry);
        var shared = Math.min(g[side] + g[SIZE[side]], o[side] + o[SIZE[side]]) - Math.max(g[side], o[side]);
        if (shared < MIN_SHARED) return;
        var near = forward ? o[axis] : o[axis] + o[size], far = forward ? o[axis] + o[size] : o[axis];
        stacked = true;
        if (Math.abs(far - back) <= SLACK) anchored = true;
        var ahead = forward ? near >= edge - SLACK : near <= edge + SLACK;
        if (ahead && (limit === null || (forward ? near < limit : near > limit))) limit = near;
    });
    if (loose) {
        // 画面の幅いっぱい（横の動きなら高さいっぱい）で、ほかの窓と積まれている窓だけ
        if (!stacked || g[SIZE[side]] < box[SIZE[side]] - TOUCH * 2) return false;
        if (limit === null) limit = forward ? box[axis] + box[size] : box[axis];
    } else if (!anchored || limit === null) return false;
    if (Math.abs(limit - edge) <= SLACK * 2) return false; // 空きが無い
    // 隣の窓よりコマのマス目を優先する（2026-12-02 本人）。少し重なっても、すき間が残ってもよい
    if (GRID_ON) limit = nearestLine(linesOf(workAreaOf(win.output), win.output.name)[axis], limit);
    if (forward ? limit <= edge + SLACK : limit >= edge - SLACK) return false; // マス目で合わせたら伸びなかった
    var free = copy(win.frameGeometry);
    if (forward) g[size] = limit - g[axis]; else { g[size] += g[axis] - limit; g[axis] = limit; }
    moveTo(win, g, free);
    var from = before ? (before.filled ? before.from : before.path) : null;
    remember(win, { path: [], placed: g, free: before ? before.free || free : free, filled: true, from: from });
    return true;
}

/** 窓が画面の左端か右端に付いていて、幅が画面の 3/4 より狭ければ、その側の半分（["L"] / ["R"]）。それ以外は全画面 */
function sidePath(win, box) {
    var g = win.frameGeometry, b = area(box);
    if (g.width >= b.width * 0.75) return [];
    if (Math.abs(g.x - b.x) <= TOUCH * 2) return ["L"];
    if (Math.abs(g.x + g.width - (b.x + b.width)) <= TOUCH * 2) return ["R"];
    return [];
}

/** lines のうち value に一番近い線 */
function nearestLine(lines, value) {
    return lines.reduce(function (best, line) { return Math.abs(line - value) < Math.abs(best - value) ? line : best; });
}

/** まだ割れるか。アプリの最小に届いて、押しても形が変わらないなら割れない */
function canShrink(win, path, smaller, box) {
    var name = win.output.name;
    if (!fitsGrid(smaller, box, name)) return false;
    return !near(fitApp(win, rectOf(smaller, box, name), smaller, box), fitApp(win, rectOf(path, box, name), path, box));
}

/** これ以上小さくできないので最小化する。ほかに見えている窓があるときだけ */
function putAway(win, state, direction) {
    if (!win.minimizable || isSkipped(win)) return;
    var others = workspace.stackingOrder.some(function (other) {
        return idOf(other) !== idOf(win) && shownOn(other, win.output) && isOrdinary(other);
    });
    if (!others) return;
    away = {
        window: win,
        rect: copy(win.frameGeometry),
        path: state.path,
        free: state.free,
        by: direction,
        at: Date.now(),
    };
    win.minimized = true;
    reopened[idOf(win)] = usualRect(win);
    restUntil = Date.now() + REST_MS; // 押し続けた勢いで、次の窓まで動かさない
}

/** 最小化したばかりの窓を、消える直前の形で戻す */
function comeBack() {
    var last = away;
    var win = last.window;
    if (win.deleted || !win.minimized) {
        away = null;
        return false;
    }
    if (last.by === "U" && Date.now() < restUntil) return true; // ↑ の押し過ぎでは戻さない
    away = null;
    reopened[idOf(win)] = last.rect;
    win.minimized = false;
    workspace.activeWindow = win;
    remember(win, { path: last.path, placed: last.rect, free: last.free });
    return true;
}
// 最小化した直後に KWin が自動で選ぶ窓は数えない。その後に本人が選んだら、↑ はその窓のもの
workspace.windowActivated.connect(function (win) {
    if (!away || !win || idOf(win) === idOf(away.window)) return;
    if (Date.now() - away.at > AUTO_FOCUS_MS) away = null;
});

/** 1 段戻す。全画面からは、寄せる前の形へ */
function back() {
    var win = workspace.activeWindow;
    if (!usable(win)) return;
    var state = current(win);
    if (!state) return;
    if (state.path.length) return place(win, state.path.slice(0, -1), state.free);
    delete snapped[idOf(win)];
    if (state.free) win.frameGeometry = state.free;
}

/** 同じ大きさのまま隣へ。端なら隣の画面の手前の端へ。自由な窓は隣の画面へ */
function move(direction) {
    var win = workspace.activeWindow;
    if (!usable(win)) return;
    var state = current(win);
    var screen = screenTowards(win.output, direction);
    if (!state || state.filled) {
        if (screen) workspace.sendClientToScreen(win, screen);
        return;
    }
    var next = neighbour(state.path, direction);
    if (next) return place(win, next, state.free);
    if (!screen) return;
    var axis = AXIS[direction];
    var entry = direction === HIGH[axis] ? LOW[axis] : HIGH[axis];
    var path = state.path.map(function (half) { return AXIS[half] === axis ? entry : half; });
    place(win, path, state.free, screen);
}

/** その向きで一番近い画面 */
function screenTowards(from, direction) {
    var axis = AXIS[direction];
    var side = axis === "x" ? "y" : "x";
    var here = from.geometry;
    var best = null;
    var bestGap = 0;
    workspace.screens.forEach(function (screen) {
        if (screen.name === from.name) return;
        var there = screen.geometry;
        var gap =
            direction === HIGH[axis]
                ? there[axis] - (here[axis] + here[SIZE[axis]])
                : here[axis] - (there[axis] + there[SIZE[axis]]);
        var overlap =
            Math.min(here[side] + here[SIZE[side]], there[side] + there[SIZE[side]]) -
            Math.max(here[side], there[side]);
        if (gap < -SLACK || overlap <= 0) return;
        if (!best || gap < bestGap) {
            best = screen;
            bestGap = gap;
        }
    });
    return best;
}

[
    ["Up", "U", "上"],
    ["Down", "D", "下"],
    ["Left", "L", "左"],
    ["Right", "R", "右"],
].forEach(function (key) {
    var name = key[0];
    var direction = key[1];
    var label = key[2];
    registerShortcut(
        "Half Snap " + name,
        "半分寄せ: " + label + "の半分へ（自由な窓の上は全画面）",
        "Meta+" + name,
        function () { press(direction); }
    );
    registerShortcut(
        "Half Snap Move " + name,
        "半分寄せ: 同じ大きさのまま" + label + "へ",
        "Meta+Shift+" + name,
        function () { move(direction); }
    );
});
registerShortcut("Half Snap Back", "半分寄せ: 1 段戻す", "Meta+Shift+Backspace", back);

// ======== src/60-fill.js ========
// 空いている所に収める: 見えている窓で囲まれた空きの四角に、いまの窓をぴったり入れる。
// マウスの下にある空き（無ければ一番広い空き）に入る。後ろに隠れている窓は、無いものとして考える。

function areaOf(rect) {
    return rect.width * rect.height;
}
function overlapArea(a, b) {
    var width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    var height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return Math.max(0, width) * Math.max(0, height);
}
/** box の中にある、四角たちの端の線（box の端も含む・小さい順・重複なし） */
function edgeLines(box, rects, axis) {
    var from = box[axis];
    var to = box[axis] + box[SIZE[axis]];
    var lines = [from, to];
    rects.forEach(function (rect) {
        [rect[axis], rect[axis] + rect[SIZE[axis]]].forEach(function (line) {
            if (line > from && line < to) lines.push(line);
        });
    });
    lines.sort(function (a, b) { return a - b; });
    return lines.filter(function (line, i) { return i === 0 || line - lines[i - 1] > 0.5; });
}
/** 手前の窓に隠れていない広さ（四角を刻んで数える） */
function visibleArea(rect, covers) {
    var xs = edgeLines(rect, covers, "x");
    var ys = edgeLines(rect, covers, "y");
    var sum = 0;
    for (var i = 0; i + 1 < xs.length; i++) {
        for (var j = 0; j + 1 < ys.length; j++) {
            var cell = { x: xs[i], y: ys[j], width: xs[i + 1] - xs[i], height: ys[j + 1] - ys[j] };
            var hiddenCell = covers.some(function (cover) { return overlapArea(cover, cell) > 0.5; });
            if (!hiddenCell) sum += areaOf(cell);
        }
    }
    return sum;
}
/** 手前から見て、半分以上見えている窓を選ぶ。shapeOf は窓の形を答える関数 */
function visibleWindows(screen, shapeOf) {
    var covers = [];
    var found = [];
    workspace.stackingOrder
        .slice()
        .reverse()
        .forEach(function (win) {
            var rect = shownOn(win, screen) ? shapeOf(win) : null;
            if (!rect) return;
            if (visibleArea(rect, covers) >= areaOf(rect) * VISIBLE_RATIO) found.push(win);
            covers.push(rect);
        });
    return found;
}

/** box の中で、どの窓にも重ならない四角（これ以上広げられないもの）を全部 */
function emptyRects(box, obstacles, minWidth, minHeight) {
    var xs = edgeLines(box, obstacles, "x");
    var ys = edgeLines(box, obstacles, "y");
    var found = [];
    for (var left = 0; left < xs.length; left++) {
        for (var right = left + 1; right < xs.length; right++) {
            if (xs[right] - xs[left] < minWidth) continue;
            for (var top = 0; top < ys.length; top++) {
                for (var bottom = top + 1; bottom < ys.length; bottom++) {
                    if (ys[bottom] - ys[top] < minHeight) continue;
                    var rect = {
                        x: xs[left],
                        y: ys[top],
                        width: xs[right] - xs[left],
                        height: ys[bottom] - ys[top],
                    };
                    if (isFree(rect, obstacles)) found.push(rect);
                }
            }
        }
    }
    return found.filter(function (rect) {
        return !found.some(function (other) {
            return areaOf(other) > areaOf(rect) && Math.abs(overlapArea(other, rect) - areaOf(rect)) < 1;
        });
    });
}
function isFree(rect, obstacles) {
    return !obstacles.some(function (obstacle) { return overlapArea(obstacle, rect) > 1; });
}

/** 点のある画面の空きに収める。needUnder なら、ほかの窓で囲まれた空きの上に点があるときだけ。収めたら true */
function fillAt(win, point, needUnder) {
    var screen = screenAt(point, win.output);
    var box = area(workAreaOf(screen));
    var obstacles = visibleWindows(screen, function (other) {
        return idOf(other) === idOf(win) ? null : copy(other.frameGeometry);
    })
        .filter(function (other) { return !other.keepBelow; })
        .map(function (other) { return copy(other.frameGeometry); });
    if (needUnder && !obstacles.length) return false;

    var min = minSizeOf(win);
    var spaces = emptyRects(box, obstacles, Math.max(MIN_WIDTH, min.width), Math.max(MIN_HEIGHT, min.height));
    var under = spaces.filter(function (space) { return contains(space, point); });
    if (!spaces.length || (needUnder && !under.length)) return false;

    var best = (under.length ? under : spaces).sort(function (a, b) { return areaOf(b) - areaOf(a); })[0];
    var state = current(win);
    var free = state ? state.free : copy(win.frameGeometry);
    moveTo(win, best, free);
    remember(win, { path: [], placed: best, free: free, filled: true });
    return true;
}
function fit() {
    var win = workspace.activeWindow;
    if (usable(win)) fillAt(win, workspace.cursorPos, false);
}
/** マウスで運んだ直後の最初の矢印: 運んだ先の空きに収める */
function fillCarried(win) {
    var rect = win.frameGeometry;
    var point = workspace.cursorPos;
    if (!contains(rect, point)) point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    return fillAt(win, point, true);
}
registerShortcut("Half Snap Fit", "半分寄せ: 空いている所に収める", "Meta+Shift+Return", fit);

// ======== src/70-link.js ========
// 境目の連動: 端がぴったり付いた窓の 1 枚の大きさを変えると、同じ境目を共有する窓も全部合わせて変わる。
// 離したとき、動かした端をマス目の線に揃える。帯（タブの列）だけまで縮めて離すと、相手を最小化して、その分まで広がる。
// 後ろに隠れた窓と、移動では連動しない。

var EDGES = {
    top: { axis: "y", low: true, opposite: "bottom" },
    bottom: { axis: "y", low: false, opposite: "top" },
    left: { axis: "x", low: true, opposite: "right" },
    right: { axis: "x", low: false, opposite: "left" },
};
var linking = {}; // 大きさを変えている窓 → { start: つかむ前の形, groups: 辺 → 一緒に動く窓 [member] }
// member = { window, start: 動かす前の形, edge: その窓の動く辺 }

function edgeAt(rect, edge) {
    var axis = EDGES[edge].axis;
    return EDGES[edge].low ? rect[axis] : rect[axis] + rect[SIZE[axis]];
}
/** 動かない側の端を fixed に置き、動く側の端を to に置いた形 */
function withEdge(rect, edge, to) {
    var axis = EDGES[edge].axis;
    var fixed = edgeAt(rect, EDGES[edge].opposite);
    var out = copy(rect);
    out[SIZE[axis]] = Math.abs(fixed - to);
    if (EDGES[edge].low) out[axis] = to;
    return out;
}
function linkable(win) {
    return (
        win &&
        win.normalWindow &&
        !win.minimized &&
        !win.fullScreen &&
        !win.maximizeMode &&
        win.resizeable &&
        !win.deleted &&
        !isSkipped(win)
    );
}

// ---- 一緒に動く窓を集める ----

function linkCandidates(win, start) {
    return visibleWindows(win.output, function (other) {
        return idOf(other) === idOf(win) ? start : copy(other.frameGeometry); // 動かしている窓は、つかむ前の形で見る
    }).filter(function (other) {
        return idOf(other) !== idOf(win) && linkable(other) && other.minimizable && isOrdinary(other);
    });
}
/** win の辺と境目を共有する窓を、つながりをたどって全部集める（向かいの窓も、同じ側の隣の窓も） */
function groupOf(win, start, edge) {
    var side = EDGES[edge].axis === "x" ? "y" : "x";
    var line = edgeAt(start, edge);
    var rest = linkCandidates(win, start).map(function (other) {
        return { window: other, start: copy(other.frameGeometry) };
    });
    var group = [];
    var queue = [{ start: start, edge: edge }];

    function sharedLength(a, b) {
        return Math.min(a[side] + a[SIZE[side]], b[side] + b[SIZE[side]]) - Math.max(a[side], b[side]);
    }
    while (queue.length) {
        var from = queue.pop();
        var facing = EDGES[from.edge].opposite;
        rest = rest.filter(function (member) {
            var touches = Math.abs(edgeAt(member.start, facing) - line) <= TOUCH;
            if (!touches || sharedLength(from.start, member.start) < MIN_SHARED) return true;
            member.edge = facing;
            group.push(member);
            queue.push(member);
            return false;
        });
    }
    return group;
}

// ---- 1 枚ずつの大きさ ----

function farOf(member) {
    return edgeAt(member.start, EDGES[member.edge].opposite);
}
/** 境目が at に来たとき、その窓に残る大きさ */
function roomOf(member, at) {
    return EDGES[member.edge].low ? farOf(member) - at : at - farOf(member);
}
function tabBarOf(member) {
    return EDGES[member.edge].axis === "y" ? TAB_BAR_HEIGHT : TAB_BAR_WIDTH;
}
function smallestOf(member) {
    return Math.max(tabBarOf(member), minSizeOf(member.window)[SIZE[EDGES[member.edge].axis]] || 0);
}
/** 境目を at に置いたときの形（アプリの最小・最大で止まる） */
function rectAt(member, at) {
    var axis = EDGES[member.edge].axis;
    var size = Math.max(smallestOf(member), roomOf(member, at));
    var max = (member.window.maxSize || {})[SIZE[axis]] || 0;
    if (max >= smallestOf(member)) size = Math.min(size, Math.max(max, member.start[SIZE[axis]]));
    var far = farOf(member);
    return withEdge(member.start, member.edge, EDGES[member.edge].low ? far - size : far + size);
}
function isAlive(member) {
    return !member.window.deleted && !member.window.minimized;
}

// ---- ドラッグの途中と終わり ----

function linkStep(win, now) {
    var link = linking[idOf(win)];
    if (!link) return;
    Object.keys(EDGES).forEach(function (edge) {
        var moved = Math.abs(edgeAt(now, edge) - edgeAt(link.start, edge)) > 1;
        if (moved && !(edge in link.groups)) link.groups[edge] = LINK_ON ? groupOf(win, link.start, edge) : [];
        (link.groups[edge] || []).filter(isAlive).forEach(function (member) {
            member.window.frameGeometry = rectAt(member, edgeAt(now, edge));
        });
    });
}

function linkEnd(win) {
    var link = linking[idOf(win)];
    if (!link) return;
    delete linking[idOf(win)];
    if (win.deleted) return;
    var rect = copy(win.frameGeometry);
    var before = copy(rect);
    Object.keys(link.groups).forEach(function (edge) {
        rect = settleEdge(win, link, edge, rect);
    });
    if (Math.abs(before.x - rect.x) >= 1 || Math.abs(before.y - rect.y) >= 1 || sizeChanged(before, rect)) {
        win.frameGeometry = rect;
    }
}
function sizeChanged(a, b) {
    return Math.abs(a.width - b.width) >= 1 || Math.abs(a.height - b.height) >= 1;
}

/** 1 つの境目を落ち着かせ、動かした窓の形を返す */
function settleEdge(win, link, edge, rect) {
    var at = edgeAt(rect, edge);
    var group = link.groups[edge].filter(isAlive);
    var cancelled = Math.abs(at - edgeAt(link.start, edge)) <= 1; // Esc で取り消した
    if (cancelled) {
        group.forEach(function (member) { member.window.frameGeometry = member.start; });
        return rect;
    }
    var gone = group.filter(function (member) { return roomOf(member, at) <= tabBarOf(member); });
    var stay = group.filter(function (member) { return gone.indexOf(member) < 0; });
    gone.forEach(minimizeMember);

    var to = settledLine(win, rect, edge, at, gone, stay);
    stay.forEach(function (member) { member.window.frameGeometry = rectAt(member, to); });
    return Math.abs(to - at) < 1 ? rect : withEdge(rect, edge, to);
}
function minimizeMember(member) {
    var win = member.window;
    win.minimized = true;
    reopened[idOf(win)] = usual[idOf(win)] ? usualRect(win) : member.start;
}

/** 境目を最後に置く線 */
function settledLine(win, rect, edge, at, gone, stay) {
    var facing = function (member) { return member.edge !== edge; };
    var goneFacing = gone.filter(facing);
    // 向かいが全部最小化したら、その分まで広がる（手前で止まる方に合わせる）
    if (goneFacing.length && !stay.some(facing)) {
        return (EDGES[edge].low ? Math.max : Math.min).apply(null, goneFacing.map(farOf));
    }
    var limit = allowedRange(win, rect, edge, stay);
    if (limit.low > limit.high) return at;
    // 隣の窓と分け合う境目は、1/3・1/2・2/3 の線の近くで離したらその線に合わせる（2026-12-02 本人）
    var ratio = stay.length ? ratioLine(workAreaOf(win.output), win.output.name, EDGES[edge].axis, at, limit) : null;
    if (ratio !== null) return ratio;
    if (GRID_ON) {
        var lines = linesOf(workAreaOf(win.output), win.output.name)[EDGES[edge].axis].filter(function (line) {
            return line >= limit.low - 1 && line <= limit.high + 1;
        });
        if (lines.length) {
            return lines.reduce(function (best, line) {
                return Math.abs(line - at) < Math.abs(best - at) ? line : best;
            });
        }
    }
    return clamp(at, limit.low, limit.high);
}
/**
 * at に近い比率の線。コマのマス目の線の上で、1/3・1/2・2/3 にあたる線を選ぶ（マス目が奇数なら 1/2 は両隣）。
 * マス目を使わない設定なら、画面の広さの比率。近くに無ければ null
 */
function ratioLine(box, screenName, axis, at, limit) {
    var candidates = [];
    if (GRID_ON) {
        var lines = linesOf(box, screenName)[axis], count = lines.length - 1;
        RATIOS.forEach(function (ratio) {
            candidates.push(lines[Math.floor(count * ratio)], lines[Math.ceil(count * ratio)]);
        });
    } else {
        RATIOS.forEach(function (ratio) { candidates.push(Math.round(box[axis] + box[SIZE[axis]] * ratio)); });
    }
    var best = null;
    candidates.forEach(function (line) {
        if (line === undefined || line < limit.low - 1 || line > limit.high + 1 || Math.abs(line - at) > RATIO_PULL) return;
        if (best === null || Math.abs(line - at) < Math.abs(best - at)) best = line;
    });
    return best;
}
/** 自分と残る窓がアプリの最小を割らずに、境目を置ける範囲 */
function allowedRange(win, rect, edge, stay) {
    var axis = EDGES[edge].axis;
    var own = Math.max(axis === "y" ? MIN_HEIGHT : MIN_WIDTH, minSizeOf(win)[SIZE[axis]] || 0);
    var range = { low: -Infinity, high: Infinity };
    function keep(isLow, far, size) {
        if (isLow) range.high = Math.min(range.high, far - size);
        else range.low = Math.max(range.low, far + size);
    }
    keep(EDGES[edge].low, edgeAt(rect, EDGES[edge].opposite), own);
    stay.forEach(function (member) { keep(EDGES[member.edge].low, farOf(member), smallestOf(member)); });
    return range;
}

function watchResize(win) {
    if (!win || !win.normalWindow) return;
    win.interactiveMoveResizeStarted.connect(function () {
        if (win.resize && linkable(win)) linking[idOf(win)] = { start: copy(win.frameGeometry), groups: {} };
        else delete linking[idOf(win)];
    });
    win.interactiveMoveResizeStepped.connect(function (rect) { linkStep(win, rect); });
    win.interactiveMoveResizeFinished.connect(function () {
        var link = linking[idOf(win)];
        if (!link) return;
        link.timer = runLater(RELEASE_MS, function () {
            if (linking[idOf(win)] === link) linkEnd(win); // 離した直後にまたつかんだら、前の後始末はしない
        });
    });
}
if (LINK_ON || GRID_ON) {
    workspace.windowList().forEach(watchResize);
    workspace.windowAdded.connect(watchResize);
    workspace.windowRemoved.connect(function (win) { delete linking[idOf(win)]; });
}

// ======== src/80-restore.js ========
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
