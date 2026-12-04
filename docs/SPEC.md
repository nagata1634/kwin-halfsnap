# Half Snap — behaviour specification

This file is for people who change the code. It lists every rule the script follows and **why**.
Users read the [guide](https://nagata1634.github.io/kwin-halfsnap/) instead.
日本語は下にあります（[日本語](#日本語)）。

When you change a rule, change this file in the same commit, and add a test in `test.js` / `test-link.js`
that fails before the change.

## Dependency

Half Snap **requires koma** (it is koma's window part). The grid math is koma's `core/grid.js`, built in by `build.mjs`;
the grid settings (`Grids`, `Reserve`) are shared with the koma desktop and written by `koma grid`. Since 1.1 the koma
desktop (1.2 or later) also hands over the grid it actually draws (`Koma_<output>`); Half Snap follows it and computes
the grid itself only when it is missing or stale (screen size changed).
日本語: Half Snap は **koma が前提**（koma の窓の部分）。1.1 から、koma のデスクトップ（1.2 以降）が実際に描くマス目（`Koma_<画面名>`）に従う。無い・古い（画面の大きさが変わった）ときだけ自分で計算する。

## Words

| Word | Meaning |
|---|---|
| grid | The [koma](https://github.com/nagata1634/koma) cell grid of the screen (`core/grid.js`). Every edge Half Snap makes lies on a grid line. |
| path | Where a snapped window is, as a list of halves. `[]` = full, `[D]` = lower half, `[D, L]` = left half of the lower half. |
| snapped window | A window Half Snap placed and that has not been moved by hand since. It has a path. |
| free window | Any other window. Its size is the user's own. |
| filled window | A window that Half Snap stretched into a gap between windows. It remembers the path it had before (`from`). |

## Rules

### Meta+Arrow

1. **Free window, Meta+Up** → full screen (work area). Other arrows → that half of the screen.
2. **Snapped window, same arrow again** → half of the current half, keeping the pressed edge.
   Shrinking always halves (1/2, 1/4, …). Other fractions (1/3, 2/3) are made with the mouse only.
3. **Snapped window, opposite arrow** → the window grows back towards that side (it may overlap other windows).
4. The smallest size is 2 × 1 cells (the smallest koma piece). Below the application's own minimum size the
   window stops at that minimum; the next press **minimizes** it — only when another window is visible on that
   screen, so the screen never becomes empty by accident.
5. For 0.8 s after minimizing, arrows are ignored (a held key must not hit the next window).
6. Right after minimizing, before the user picks another window, **Meta+Up** brings the window back in its last,
   smallest shape. The window KWin focuses automatically in the first second does not count
   (the author uses focus-follows-mouse).
7. **Gaps between windows** (added 2026-12-02, changed 2026-12-03):
   - If another window is in the pressed direction, the window first grows only up to that window's edge
     (on the nearest grid line). The next press goes to the screen edge, keeping the left / right half.
   - A full-width window stacked with others grows into the empty space in the pressed direction.
   - A free or filled window with no gap in the pressed direction fills the gap on the opposite side.
     **A snapped window does not** — otherwise the gap it just made by shrinking is filled again on the next press,
     and the window jumps between two sizes forever (bug fixed 2026-12-03).
8. The first arrow after the window was **carried with the mouse** fits it into the free space it was dropped in.

### Other keys

| Key | Rule |
|---|---|
| Meta+Shift+Arrow | Move one step with the same size. At the screen edge → the nearest screen in that direction, entering at its near edge. A free window is sent to the next screen as is. |
| Meta+Shift+Enter | Fit into free space: the free area under the mouse, otherwise the largest free area. |
| Meta+Enter | Restore minimized windows, newest first, one per press. |
| Meta+Shift+Backspace | One step back. From full screen, back to the shape before snapping. |

### Mouse

- **GridResize** (default on): after resizing by hand, the moved edges snap to the nearest grid line
  (or to 1/3, 1/2, 2/3 of the grid when closer than 48 px). Moving never snaps.
- **Link** (default on): windows whose edges touch share the border. Resizing one resizes every window on the
  same border. Shrinking a neighbour down to its tab bar (44 px) minimizes it and takes its space.
  Moving never links. Apps matching **LinkSkip** (default `zoom`) are never resized or minimized by links.

### Never touched

Full-screen windows, windows on other desktops / activities, windows less than half visible, and the 2-px
ownerless border lines KWin shows around the active window (they appear in the window list; ignoring them
fixed gap filling on real hardware, 2026-12-03).

## Settings (`kwinrc`, group `[Script-halfsnap]`)

| Key | Default | Meaning |
|---|---|---|
| `GridResize` | `true` | Snap hand-resized edges to the grid |
| `Link` | `true` | Resize windows that share a border together |
| `LinkSkip` | `zoom` | Regular expression of apps that links never touch |
| `Grids` | empty | Fixed columns × rows per screen size, e.g. `1108x1969=9x16`. Empty = automatic. Written by `koma grid` together with the koma desktop |
| `Koma_<output>` | — | Grid handed over by the koma desktop: `x,y,cell,cols,rows,screenWidth,screenHeight`. Written by koma, not by hand |
| `Reserve` | empty | Columns / rows kept free for koma pieces, e.g. `DP-8=R2, DP-7=B1` |

## Things that only show on a real KWin

- Right after setting `frameGeometry` it still reports the old size (Wayland: the app answers later).
  Compare only after it settles (`SETTLE_MS` = 500). Mocks do not show this; test in the koma-dev container.
- `console.log` prints nothing. Debug with `callDBus` to a fake service and `dbus-monitor`.

---

## 日本語

コードを直す人向けの、すべての決まりとその理由です。使う人向けの説明は[サイト](https://nagata1634.github.io/kwin-halfsnap/)にあります。
決まりを変えたら、同じコミットでこのファイルも直し、変える前の版では落ちる試験を `test.js` / `test-link.js` に足してください。

### 言葉

| 言葉 | 意味 |
|---|---|
| マス目 | 画面の [koma](https://github.com/nagata1634/koma) のマス目。半分寄せが作る端は、すべてマス目の線の上 |
| path | 寄せた窓の場所を「どちらの半分か」の並びで表す。`[]`＝全画面、`[D]`＝下半分、`[D, L]`＝下半分の左半分 |
| 寄せた窓 | 半分寄せが置き、その後手で動かしていない窓 |
| 自由な窓 | それ以外の窓 |
| 埋めた窓 | すき間に広げた窓。広げる前の path を覚えている |

### 決まり

1. 自由な窓の `Meta+↑` は全画面、ほかの矢印はその向きの半分。
2. 寄せた窓に同じ矢印 → 今の半分の、さらに半分（押した側の端は動かさない）。**縮めるときは必ず 1/2 ずつ**。1/3・2/3 はマウスだけ（本人 2026-12-03）。
3. 反対の矢印 → その向きへ伸びる（ほかの窓と重なってよい）。
4. 最小は 2×1 マス（コマの一番小さい駒）。アプリの最小より小さくはせず、そこで止め、次の一押しで**最小化**。ほかに見えている窓があるときだけ（画面が空にならないように）。
5. 最小化から 0.8 秒は矢印を無視（押し続けた勢いで次の窓を動かさない）。
6. 最小化した直後、ほかの窓を選ぶ前の `Meta+↑` は、消える直前の一番小さい形で戻す。最初の 1 秒に KWin が自動で選ぶ窓は数えない（本人はフォーカスがマウスに付いていく設定）。
7. **窓と窓のすき間**（12-02 追加・12-03 変更）:
   - 押した向きに別の窓があれば、まずその窓の手前（近いマス目の線）で止める。次の一押しで左右の半分のまま画面の端まで。
   - 画面の幅いっぱいで、ほかの窓と積まれている窓は、押した向きの空きへ伸びる。
   - 自由な窓・埋めた窓は、押した向きに空きが無ければ反対側のすき間を埋める。**寄せた窓は埋めない**。埋めると、縮めてできたすき間を次の一押しで埋め戻し、2 つの大きさを行き来して小さくできなくなる（12-03 に直した不具合）。
8. マウスで運んだ直後の最初の矢印は、運んだ先の空きに収める。

その他のキー・マウス・触らない窓・設定は、上の英語の表と同じです（`Meta+Shift+矢印`＝同じ大きさで隣へ／端なら隣の画面、`Meta+Shift+Enter`＝空きに収める、`Meta+Enter`＝最小化した窓を新しい順に戻す、`Meta+Shift+Backspace`＝1 段戻す。GridResize・Link・LinkSkip・Grids・Reserve）。

### 実機の KWin でしか出ないこと

- `frameGeometry` を設定した直後は、まだ前の大きさを返す。落ち着くまで比べない（模擬では出ないので、koma-dev のコンテナで確かめる）。
- `console.log` は何も出さない。`callDBus` で架空の宛先へ送り、`dbus-monitor` で受ける。
- 窓一覧に、選んだ窓の枠の線（持ち主のない幅 2px の窓）が入る。窓として数えない。
