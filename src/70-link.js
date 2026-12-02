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
