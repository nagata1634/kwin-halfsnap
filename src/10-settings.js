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
