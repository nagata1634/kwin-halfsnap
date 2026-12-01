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
