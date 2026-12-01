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
