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
