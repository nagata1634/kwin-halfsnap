# Changelog / 変更履歴

Newest first. A release is made from the section of its version (`## 1.2`) — see [releasing](https://github.com/nagata1634/koma/blob/main/docs/RELEASING.md).
新しい順。リリースは、その版の見出し（`## 1.2`）の下から作られます。

## Unreleased

- Meta+Up on a window that had filled the whole screen (from a half, by filling the gap) now halves it to the top, instead of going back to the left or right half.
- すき間を埋めて画面いっぱいになった窓で Meta+↑ を押すと、上半分になる（埋める前の左右の半分に戻っていた）。

## 1.1

- Follows the grid the koma desktop hands over (koma 1.2 or later), so window edges land on exactly the lines the widgets use, and grid changes need only a koma update. Without it (older koma, or no koma), Half Snap computes the grid itself as before.
- The grid it computes itself has an even number of columns and rows, like koma 1.1.
- koma のデスクトップ（1.2 以降）が渡すマス目に従う。窓の端がウィジェットとまったく同じ線に揃い、マス目の決まりが変わっても koma の更新だけで済む。渡されないとき（古い koma・koma なし）は今まで通り自分で計算する。
- 自分で計算するマス目も、koma 1.1 と同じく列・行が必ず偶数。

## 1.0

- First release.
- 最初の公開版。
