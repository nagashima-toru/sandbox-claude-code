# Astryx の「AI向けの案内」で、AI が作る画面の誤りは減るか

Issue #357 の実験。同じ土台・同じ依頼文・同じモデルで、案内（CLAUDE.md の Astryx ブロック）の有無だけを変えて6回作らせた。

## 結論

- 6回とも確認8項目は 8/8。案内の有無で差があるとは言えず、この回数では分からなかった。
- 中身（不足・余分・値）も、6回とも不足は0、値と列の順は正しかった。余分は「Clear 検索」ボタン（検索欄に文字を入れたとき出る）が案内なし1回・案内あり1回だけ。案内の有無で差は出なかった。
- 8/8 に張り付いたため、この課題は差が出にくい。3回ずつなので断定はしない。
- 確認8項目目は「ページ全体が横にはみ出さない」だけを見る（注1）。

## 結果

| 回 | 条件 | 確認(8項目中) | 途中の型検査・ビルド失敗 | doctor: core-props / button-actions / built-astryx-purity | 部品検索0件 | 費用(USD) | 時間(秒) | 出力トークン |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 案内なし | 8 | 0 | 0 / 0 / 1 | 0 | 0.252 | 66 | 6,566 |
| 2 | 案内あり | 8 | 1 | 0 / 0 / 0 | 0 | 0.294 | 90 | 8,461 |
| 3 | 案内なし | 8 | 0 | 0 / 0 / 0 | 0 | 0.216 | 56 | 5,402 |
| 4 | 案内あり | 8 | 0 | 0 / 0 / 0 | 0 | 0.252 | 64 | 5,892 |
| 5 | 案内なし | 8 | 0 | 0 / 0 / 2 | 0 | 0.233 | 52 | 4,983 |
| 6 | 案内あり | 8 | 0 | 0 / 0 / 0 | 0 | 0.244 | 80 | 7,681 |

- 最後の型検査とビルドは6回とも成功。費用の合計は約1.6ドル（事前確認を含む）。画像は `images/without-guide.png`（案内なし1回目）と `images/with-guide.png`（案内あり2回目）。
- 「差があった」と書けるのは、案内ありの3回すべてが案内なしより良く、もう片方で悪くならないとき。今回は確認が全回8で差がなく、型検査失敗は案内ありの方が1回多い。
- 注1: 最終報告で、表の中だけが横にスクロールすると書いた回が5回あった（r1・r2・r3・r5・r6）。r2・r3・r5 は削除ボタンが画面の外に出ると書いたが、未確認の自己申告。

## 気づき

- 案内なしの AI も `npx astryx component` で部品を調べた。違いは CLAUDE.md の案内だけ。
- 回2は、案内の「テンプレートから始める」に従って Astryx のテンプレートを使った。テンプレートは npm の部品 `@heroicons/react` を使うが、土台に入っていなかった。実験は npm install を許可していなかったため、型検査が落ち、AI はそのファイルを消して直した（回6は同じ案内が出たが落ちなかった）。
- 案内なしの回には生の `<div>` や `style` の指摘が出た（計3件）。案内ありは0。doctor は案内が勧める検査なので、有利に出る参考値。
- 権限拒否が1回あたり2〜5件あった（`cd ... && ...` などの複合コマンド、作業フォルダ外の `ls`）。両条件で同程度。
- 日本語の検索語は CLI で0件になる（「検索」「ボタン」「削除の確認」を確認済み）。この実行で、日本語の検索で0件になった回はない。回2・回4は説明文に日本語を混ぜて `astryx build` に渡し、英語の部品名で引いた。

## kumiko に取り入れたい点・やめておく点

- 取り入れたい: 画面の確認を役割と名前で書く（check.mjs の方式）。
- 取り入れたい: 仕上げに機械の検査（doctor 相当）を回す。案内なしの回で指摘が出た。
- 今回は判断できない: 「テンプレートから始める」指示。回2の型検査失敗は、依存を入れられない実験条件の影響があり、1回だけなので判断しない。

## 中身の確認（不足・余分・値）

依頼文にあるもの・余分なものを `inventory.mjs` で数えた。依頼文から決めた一覧は `expected-items.md` で、画面を見る前に、このPRの1つ目のコミットとして入れた。画面は作業フォルダにあり、ビルド済みの `dist` を読み取り専用で配信して調べた。画面のコードは変えていない。

| 回 | 条件 | 不足 | 余分 | 値の誤り（23件） | 列の順 | 文字（余分に数えない） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 案内なし | 0 | 0 | 0 | 正しい | 1 / 3ページ |
| 2 | 案内あり | 0 | 0 | 0 | 正しい | 1 / 3 |
| 3 | 案内なし | 0 | 0 | 0 | 正しい | 1 / 3 |
| 4 | 案内あり | 0 | 0 | 0 | 正しい | 1 / 3ページ |
| 5 | 案内なし | 0 | 1（「Clear 検索」ボタン、0件の検索後） | 0 | 正しい | 1 / 3ページ |
| 6 | 案内あり | 0 | 1（同上） | 0 | 正しい | 1 / 3ページ |

- 状態の選択肢は6回とも「すべて」「公開中」「下書き」だけだった。
- 件数・「0件」の文言・確認画面の件名・「キャンセル」「削除する」は6回とも見つかった。
- 余分の「Clear 検索」は依頼文に無いボタンなので、ルールどおり余分に数えた。検索欄に文字を入れたときだけ出る。この実験では、役に立つ補助かどうかは判断しない。

### 数える仕組みの確かめ

正しい見本は `sample/index.html`（notices.ts の23件を手で入れた）。不足0・余分0・値の誤り0になった。`sample/mutants.mjs` で作った改変は、いずれも見つかった。

| 改変 | 見つかった内容 |
| --- | --- |
| 列「公開日」を消す | 不足: 列「公開日」 0/1 |
| ボタン「再読み込み」を足す | 余分: ボタン「再読み込み」 |
| 列「状態」と「公開日」を入れ替える | 列の順が誤り（件名 → 公開日 → 状態 → 操作） |
| 1件目の公開日を 07-01 から 07-02 にする | 値の誤り 1件 |
| 検索欄をもう1つ足す（同じ名前） | 余分: 検索欄（同じ名前が期待より多い） |

### 決めたこと

- 「削除」は名前が「削除」と完全に一致するものだけ数える（check.mjs と同じ）。
- 0件のときは、0件の文言と「0件」だけを不足として見る。一覧の項目は、0件でも余分かどうかだけ見る（0件で「削除」ボタンが出れば余分）。
- 件数・文言は、有るか無いかだけを見る。「1 / 3」などは余分に数えず、別に書き出す。
- 値は表示の順で `notices.ts` と比べる。公開日は `YYYY-MM-DD` のまま比べる。
- 表示の中身（動くか）は見ない。それは check.mjs の仕事。

## 方法

- 土台: Vite 8.4.6、React 19.3.1、TypeScript 5.9.3。Astryx（core・theme-neutral・cli）は 0.7.36 固定、StyleX は 0.19.2。CLAUDE.md は「説明は日本語で書く。」の1行。Node 24.12.0、Claude Code 2.1.358、Playwright 1.66.1（frontend と同じ版）。
- 案内あり: 同じ土台で `npx astryx init` を1回だけ実行。増えたのは CLAUDE.md の ASTRYX ブロック、AGENTS.md、GEMINI.md。
- 実行: 各回、新しい `claude -p` を別フォルダで1回。モデルは `claude-sonnet-5-6`、`--max-budget-usd 3`。順番はなし・あり・なし・あり・なし・あり。やり直しはなし。
- 事前確認: `claude -p` は応答した（1+1=2）。案内は案内ありの CLAUDE.md にだけ読み込まれた。
- 確認スクリプトは、手順4の修正後の再採点で、「該当するお知らせはありません」を見えない通知領域でも数えて、r2・r4 が手順5で落ちた（画面は正しかった）。見えている要素だけを数えるよう直し、6回分と見本・空の画面を全部採点し直した。
- 確認: 空の画面は 0/8、手で書いた見本は 8/8。見本で「状態を変えても1ページ目に戻らない」「Esc で消える」にすると、それぞれ手順4・6だけが落ちた。
- 件数と「該当するお知らせ…」の文言には role がないため `getByText` で探す。ほかは role と名前で探す。

## 動かし方

1. 土台を作る。
   - `npm i --save-exact @astryxdesign/core@0.7.36 @astryxdesign/theme-neutral@0.7.36 @stylexjs/stylex@0.19.2 react@19.3.1 react-dom@19.3.1`
   - `npm i -D --save-exact @astryxdesign/cli@0.7.36 @stylexjs/unplugin@0.19.2 vite@8.4.6 @vitejs/plugin-react@6.4.0 typescript@5.9.3 @types/react@19 @types/react-dom@19`
   - `npx astryx theme add neutral`。`vite.config.ts` に `react()` と `stylex.vite()`。
   - `main.tsx` で `reset.css`・`astryx.css` を読み、`<Theme>` で包む。`App.tsx` は空。
   - scripts に `"typecheck": "tsc -b"` と `"build": "tsc -b && vite build"`。
   - テンプレートを使う場合は `npm i @heroicons/react@^2.2.0` も入れる（ひな形が使う npm の部品。CLI も同じ案内を出す）。
2. `src/notices.ts` に、check.mjs の NOTICES と同じ23件を書く。`CLAUDE.md` は1行。
3. 案内ありは、そのフォルダで `npx astryx init`（`--user` は使わない）。
4. 各回は、prompt.md のコードブロックの中身を stdin で渡す。

   ```sh
   sed '1,/^```text$/d;/^```$/,$d' prompt.md | claude -p --setting-sources project --strict-mcp-config \
     --output-format stream-json --verbose --permission-mode acceptEdits \
     --max-budget-usd 3 --model claude-sonnet-5-6 \
     --allowedTools "Bash(npx astryx:*)" "Bash(npx tsc:*)" "Bash(npm run:*)" \
     --disallowedTools "WebSearch" "WebFetch" "Agent" "Task" "Bash(npx astryx init:*)"
   ```

5. 確認: 別フォルダで `npm i playwright@1.66.1` と `npx playwright install chromium`。check.mjs を置く。
   `npm run build` の後、別のターミナルで `npm run preview -- --port 4173 --strictPort` を起動し、
   `node check.mjs http://localhost:4173/ out` を実行する。終了コードは 8/8 なら 0、それ以外は 1。
6. 仕上げの検査: `npx astryx doctor --built . --json` の `core-props`・`button-actions`・`built-astryx-purity` を数える。`--built dist` にすると purity は Not inspected になり、数えられない。
7. 中身の確認: `inventory.mjs` と `expected-items.md` を同じフォルダに置き、`playwright` が入ったフォルダで実行する。
   `node inventory.mjs <url> <notices.ts> <out.json>`。`notices.ts` は画面と同じファイル。
   改変版の見本は `node sample/mutants.mjs <outDir>` で作れる。
