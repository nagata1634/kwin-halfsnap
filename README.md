# Half Snap（半分寄せ）

KWin（Plasma 6）の拡張。窓は自由に動かせるまま、キーで **全画面 → 半分 → さらに半分** に寄せます。

| キー | 動き |
|---|---|
| `Meta+↑`（自由な窓） | 全画面 |
| `Meta+矢印` | その方向の半分。続けて押すとさらに半分。反対の向きを押すと、その向きへ伸びる。ウィジェットの最小（2×1 マス）より小さくなる所で最小化（ほかに見えている窓があるとき） |
| `Meta+Shift+矢印` | 同じ大きさのまま隣へ。端なら隣の画面へ |
| `Meta+Shift+Enter` | 空いている所に収める（マウスの下の空き。無ければ一番広い空き） |
| 最小化した直後の `Meta+↑` | ほかの窓を選ぶ前なら、消える直前の一番小さい形で戻す |
| `Meta+Enter` | 最小化した窓を、新しい順に 1 枚ずつ戻す |
| `Meta+Shift+Backspace` | 1 段戻す（最後は元の場所） |

マウスで運んだ直後の最初の `Meta+矢印` は、運んだ先の空きに収めます。

手で大きさを変えると、離したとき、動かした端がマス目の線に揃います（使わないときは `GridResize` を false に）。

**境目の連動**: 端がぴったり付いた窓は、1 枚の大きさを変えると、同じ境目を共有する窓も全部合わせて変わります。タブの帯だけになるまで縮めて離すと、相手を最小化して、その分まで広がります。移動では連動しません。連動させないアプリは設定 `LinkSkip`（はじめは zoom）、使わないときは `Link` を false に。

境目は [koma](https://github.com/nagata1634/koma) のマス目に揃います。全画面表示の窓には触りません。

入れ方: `kpackagetool6 -t KWin/Script -i package` のあと、システム設定の「KWin スクリプト」で有効に。ほかの機能が同じキーを使っていると、先にそちらを外す必要があります。自動で並べる拡張（HyprKwin など）と一緒に使うと、打ち消し合うことがあります。

## 作る・直す

| ファイル | 役割 |
|---|---|
| `src/10-settings.js` | 設定と数字 |
| `src/20-window.js` | 窓について尋ねる小さな関数 |
| `src/30-path.js` | 「どちらの半分か」の並びと四角の計算 |
| `src/40-place.js` | 置く・覚える |
| `src/50-keys.js` | 矢印キー |
| `src/60-fill.js` | 空いている所に収める |
| `src/70-link.js` | 境目の連動 |
| `src/80-restore.js` | 最小化した窓を戻す |

`node build.mjs` が、これらと [koma](https://github.com/nagata1634/koma) の `core/grid.js`（隣のフォルダか `KOMA=`）を 1 つにまとめます。

- `dist/readable.js` … 読みやすい版。`package/` に入るのはこちら
- `dist/min.js` … 圧縮した版（`npm install` した esbuild が要る）。`node build.mjs --min` で `package/` に入る
- 難読化はしません。誰でも読んで直せるようにするためです

試験: `npm test`（圧縮した版は `TARGET=$PWD/dist/min.js npm test`）、`node build.mjs --check`

許諾: MIT

**English:** A KWin script for Plasma 6. Windows stay free; the keyboard snaps them to full, half, half of the half, aligned to the koma grid. Early stage.
