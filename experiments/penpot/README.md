# Penpot のデザインの値を、コードと検査にどこまで使えるか（Issue #362）

**状態: 途中（オーナーの作業待ち）。** 描かせる前の準備（指示、値の一覧、比べるスクリプト）は終えた。Penpot への接続と、4つの問いの答えはまだ無い。

## 結論

まだ出ていない。問い1〜4の答えは、下の「4つの問いの答え」の欄に、やった結果を書く。

## 使った版と日付

- 準備: 2026-12-31
- Penpot: 2.20 以降（Issue の記述による。実際の版は接続後に画面で確かめて書く）
- @penpot/mcp: 未起動
- Claude Code: 2.1.358
- 描かせるモデル: claude-sonnet-5-6（予定）

## 公式の説明と、Issue の手順の違い

公式の説明（[MCP のページ](https://help.penpot.app/mcp/)と[連携のページ](https://help.penpot.app/technical-guide/integration/)）を読んだ。違いは次のとおり。

- **ローカル版の起動コマンド**: Issue は `npx -y @penpot/mcp@latest`。公式は `npx @penpot/mcp@stable`（`@latest` の記載は無い）。公式に合わせ、`@stable` を使う。
- **アクセストークンは2種類ある**:
  - MCP 用の「MCP Server」のキー（Your account → Integrations → MCP Server）。MCP の接続に使う。再表示できず、再生成すると旧キーは即座に無効になる。
  - API 用の「Personal access tokens」（Your account → Integrations → Personal access tokens）。期限は Never・30・60・90・180 日から選ぶ。API の呼び出しに使う。Issue の「期限30日」はこちら。
- **リモート MCP の接続**: `claude mcp add --transport http penpot https://design.penpot.app/mcp/stream` のあと、`/mcp` で penpot を選び、Authenticate → Allow access。公式によると、この方法ではキーを手で作る必要は無い。
- **タブ**: 公式の MCP のページは、ブラウザのタブがスリープや解放されると MCP は動かない、と書いている。Issue の「タブを閉じても動くか」は、公式の説明と食い違う可能性がある。問い1で確かめる。
- **ローカル版の画像**: 公式によると、ローカル版にはファイルの画像を扱うツール（`import_image`、`export_shape`）がある。リモート版では、ローカルのパス指定は使えず、`export_shape` は機能が制限される。

## 4つの問いの答え

まだ無い。各問いの結果は、やった後にここへ書く。

| # | 問い | 結果 |
| --- | --- | --- |
| 1 | 手間なくつながるか | 未実施 |
| 2 | 指定した値のとおりに描けるか | 未実施 |
| 3 | 値は、ブラウザの表示と合うか | 未実施 |
| 4 | CI で値の変更を見つけられるか | 未実施 |

## 3回描かせた結果

未実施。

## つまずいた所

未実施。

## 次の実験で気をつけること

未実施。

## 作ったもの（準備）

- [prompt.md](prompt.md): 描かせる指示。画面の値は [spec.json](spec.json) と同じ。
- [make-spec.mjs](make-spec.mjs): spec.json を作る。値は、このスクリプトに書いてある。
- [spec.json](spec.json): 部位ごとの指定値（位置、大きさ、色、線、角丸、文字）。
- [compare.mjs](compare.mjs): 描いた値と spec.json を比べ、違いを全部出す。
  - 位置と大きさは 1px まで、色は RGB の各値で 2 まで許す。
  - 枠線の太さ、角丸、指定が 2px 以下の幅と高さは、完全に同じときだけ合格にする。
  - 指定に無い枠線、角丸、影は「余分」として出す。
  - 文字の書体（ID）は、文字だけの部位でも、ボタンと札の中の文字でも比べる。
  - 部位が足りない、余分にある、も違いとして数える。
  - 配置用の箱（名前が「配置」で始まるもの）は、余分として数えない。
- [test-compare.mjs](test-compare.mjs): compare.mjs のテスト。値を1つ変えると、違いがその1つだけ出ることを確かめる（枠線 1px→0px・1px→2px、角丸 4px→3px、無い枠線・角丸・影、書体の違いなど）。

文字の長さで決まる幅（件名、ボタンの幅）は spec に入れていない。ボタンは、高さ、角丸、色、文字の大きさと書体、右の端の位置だけを比べる。

## 動かし方

```sh
cd experiments/penpot
node test-compare.mjs   # 比べるスクリプトのテスト
node make-spec.mjs > spec.json   # spec.json を作り直す
```

Penpot に接続する手順と、CI で値を読む手順は、接続してから書く。
