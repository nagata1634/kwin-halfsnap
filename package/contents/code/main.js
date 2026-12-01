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

// ======== src/10-settings.js ========
// 設定と、動きを決める数字。

var MIN_COLS = 2; // 一番小さい窓（ウィジェットの最小と同じ 2×1 マス）
var MIN_ROWS = 1;
var MIN_WIDTH = 224; // 2×1 マスの、あり得る一番小さい大きさ
var MIN_HEIGHT = 112;
var SLACK = 4; // 同じ形とみなす差
var TOUCH = 6; // 端が付いているとみなす差
var MIN_SHARED = 40; // 境目を共有しているとみなす長さ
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
    return win.normalWindow && !win.minimized && win.output && win.output.name === screen.name && isHere(win);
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
    var cells = grid(whole);
    if (!cells) return { x: [whole.x, whole.x + whole.width], y: [whole.y, whole.y + whole.height] };

    function axisLines(from, size, first, count) {
        var lines = [from];
        for (var i = 1; i < count; i++) lines.push(first + i * cells.cell);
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
    var cells = grid(area(box));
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
