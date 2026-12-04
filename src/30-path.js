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
