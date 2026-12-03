# Half Snap

**Requires [koma](https://github.com/nagata1634/koma).** Half Snap is the window part of koma, a grid desktop for
KDE Plasma 6: install the koma desktop first. Set the grid once with `koma grid`; the desktop and Half Snap both follow it.

A KWin script for Plasma 6. Windows stay free; the keyboard snaps them to **full → half → half of the half**,
always on the koma cell grid.

**Guide with pictures: <https://nagata1634.github.io/kwin-halfsnap/>** ・ Specification for developers: [docs/SPEC.md](docs/SPEC.md)
・ 日本語は下にあります（[日本語](#日本語)）

| Key | What it does |
|---|---|
| `Meta+↑` (free window) | Full screen |
| `Meta+Arrow` | That half. Press again: half of the half (shrinking is always 1/2). Opposite arrow: grow back. Below the app's minimum size the window is minimized (only if another window is visible) |
| `Meta+Shift+Arrow` | Move one step with the same size; at the edge, to the next screen |
| `Meta+Shift+Enter` | Fit into free space (under the mouse, or the largest) |
| `Meta+↑` right after minimizing | Bring it back in its last, smallest shape |
| `Meta+Enter` | Restore minimized windows, newest first |
| `Meta+Shift+Backspace` | One step back |

With the mouse: resized edges snap to the grid (`GridResize`), and windows that share a border resize together
(`Link`; apps in `LinkSkip`, default `zoom`, are left alone). Full-screen windows are never touched.

## Install

From the KDE Store: System Settings → Window Management → KWin Scripts → Get New… → search "Half Snap".
Or from source: `kpackagetool6 -t KWin/Script -i package`, then enable it in KWin Scripts.

If another feature already uses these keys (built-in Quick Tile on `Meta+Arrow`, tiling scripts such as
HyprKwin), remove those keys first. Auto-tiling scripts and Half Snap undo each other.

## Build and test

The code is the small files in `src/` (settings, window helpers, paths, placing, keys, free space, linked
borders, restore). `node build.mjs` joins them with koma's `core/grid.js` (next folder, or `KOMA=`).

- `dist/readable.js` — readable build; this goes into `package/`
- `dist/min.js` — minified (`npm install` for esbuild); `node build.mjs --min` puts it into `package/`
- Never obfuscated, so anyone can read and fix it.

Tests: `npm test` (minified: `TARGET=$PWD/dist/min.js npm test`), `node build.mjs --check`.
Behaviour that only real KWin shows is tested in koma's `dev/` container.

License: MIT

---

## 日本語

**[koma](https://github.com/nagata1634/koma) が前提です。** Half Snap は、マス目のデスクトップ koma の「窓」の部分です。先に koma のデスクトップを入れてください。
マス目は `koma grid` で一度決めれば、デスクトップと Half Snap の両方が従います。

KWin（Plasma 6）の拡張です。窓は自由に動かせるまま、キーで **全画面 → 半分 → さらに半分** に寄せます。
境目はいつも [koma](https://github.com/nagata1634/koma) のマス目に揃います。

**使い方（画像つき）: <https://nagata1634.github.io/kwin-halfsnap/>** ・ 作る人向けの決まり: [docs/SPEC.md](docs/SPEC.md)

| キー | 動き |
|---|---|
| `Meta+↑`（自由な窓） | 全画面 |
| `Meta+矢印` | その向きの半分。続けて押すとさらに半分（縮めるときは必ず 1/2 ずつ。1/3・2/3 はマウスで）。反対の向きで伸びる。アプリの最小より小さくなる所で最小化（ほかに見えている窓があるとき） |
| `Meta+Shift+矢印` | 同じ大きさのまま隣へ。端なら隣の画面へ |
| `Meta+Shift+Enter` | 空いている所に収める（マウスの下の空き。無ければ一番広い空き） |
| 最小化した直後の `Meta+↑` | 消える直前の一番小さい形で戻す |
| `Meta+Enter` | 最小化した窓を、新しい順に 1 枚ずつ戻す |
| `Meta+Shift+Backspace` | 1 段戻す |

マウスでは、手で大きさを変えた端がマス目に揃い（`GridResize`）、端が付いた窓どうしは一緒に大きさが変わります
（`Link`。`LinkSkip` のアプリ、はじめは zoom は除く）。全画面表示の窓には触りません。

入れ方: システム設定 → ウィンドウの管理 → KWin スクリプト → 「新しいスクリプトを入手」で「Half Snap」。
ソースからは `kpackagetool6 -t KWin/Script -i package` のあと有効に。ほかの機能が同じキーを使っていれば先に外してください。

作り・試験は上の英語の節のとおりです（`src/` の小さなファイル、`node build.mjs`、`npm test`）。許諾: MIT
