# 独立確認

- `node build.mjs` と `node --test tests/model.test.mjs`。
- Node.js（グローバル WebSocket が利用可能な版）と Chromium がある場合は `BEAM_BROWSER_BIN` に実行ファイルを指定し、`node tests/browser.mjs`。
- Chromium の 320、390、1120 CSS px で、点荷重の前後、等分布荷重のみ、左右の支点に載る荷重、支点外を「梁外」と区別、無載荷の最大値、入力エラー、長い数字、リセット、外部リクエストの有無を確認。ブラウザーで `file:` から開く経路も検査する。iOS Safari 実機は未検証。
- 初期条件の独立照合：Aの反力 17 kN、Bの反力 13 kN、最大曲げモーメント 28 kN·m、荷重点でのせん断力は左 11 kN、右 −1 kN。等分布荷重のみの独立照合：8 m、2 kN/m の梁では両反力 8 kN、中央で最大曲げ 16 kN·m。

参考：[Engineering Statics・支持と反力の例](https://engineeringstatics.org/pdf/statics.pdf#page=291)。
