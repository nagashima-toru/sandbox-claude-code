# Penpot のデザインの値を、コードと検査にどこまで使えるか（Issue #362）

Penpot（無料のデザインツール）の値を、AI に描かせる、ブラウザの表示と比べる、CI で変更を見つける、の順に、お知らせの一覧の1画面で試した。実施日は 2027-01-01。

## 結論

- **指定した値を描かせることはできた。** 3回とも、75の部位で不足、余分、値の違いが0だった。指示には値をすべて書いてあるので、確かめたのは「数値を正確に写せるか」で、デザインの良し悪しではない。
- **Penpot が書き出す HTML と CSS は、そのままでは画面にならない。** クラス名が数字で始まるため指定が効かず、層のコピーが余分に並び、書体の読み込みも無い。
- **数値が合っていても、画面が見えるとは限らない。** 違いが1件だけの状態で、画面はほぼ真っ白だった。
- **トークン（名前を付けた色や寸法）の変更は、ブラウザを開かずに API で見つけられた。** ただし見ているのはトークンの一覧だけで、画面の色は見ていない。
- **次の実験に使える。** 正しい値には、書き出した CSS ではなく、層から読んだ値を使う。

## 使った版

| もの | 版 |
| --- | --- |
| Penpot（design.penpot.app、無料プラン） | 2.20.2 |
| Claude Code | 2.1.358 |
| 描かせたモデル | claude-sonnet-5-6 |
| 値を読み出すのに使ったモデル | claude-haiku-5-5 |
| ヘッドレスの Chromium | 161.0.8219.4 |

## 4つの問いの答え

### 問い1: 手間なくつながるか

**手順は少ない。ただし公式の手順の1つは途中で止まり、接続は切れたり戻したりが要る。**

人がする手順は次のとおり。

1. Penpot のアカウントと、実験用のファイルを作る。
2. `claude mcp add` で接続先を登録する。
3. Penpot の「連携 → MCPサーバー」で MCP キーを作り、キー入りの URL で登録する。
4. ファイルを開いて「MCP → Connect」を押す。
5. API 用に、アクセストークンを作る。MCP 用のキーとは別のもの。

かかった時間は測っていない。

公式の MCP のページは「MCP は Penpot のタブの中で動くので、タブが止まると動かない」と説明している。そのとおりだった。

- タブを閉じると、読み取りは `No Penpot sessions are connected. Please connect the Penpot MCP plugin and retry.` で失敗した。
- 開き直して「MCP → Connect」を押すと、接続は戻った。ただし直後はファイルが開いていない状態で、ページの一覧を読むと `Cannot read properties of null (reading 'pages')` になった。MCP からファイルを開くと読めた。
- 描かせる間は、Chrome の「常にアクティブなサイト」に design.penpot.app を足すよう頼み、PC がスリープしないことを確かめた。その間に接続は切れなかった。

自分の PC で動かす MCP（`npx @penpot/mcp@stable`）は、画面の準備が増えるので試していない。

### 問い2: 指定した値のとおりに描けるか

**3回とも描けた。** 結果は下の「3回描かせた結果」の表。

### 問い3: デザインの値は、ブラウザの表示と合うか

**書き出したままでは合わない。3つ直すと数値はほぼ合うが、見えない部品が残る。**

1回目の画面を `generateMarkup` と `generateStyle` で書き出し（[export/](export/)）、ヘッドレスの Chromium で表示して、層から読んだ値と比べた。下の4つは、上から順に直しを1つずつ足したもの。

| 状態 | 値の違い | 余分な要素 | 隠れた部位 | アートボード | 画像 |
| --- | --- | --- | --- | --- | --- |
| そのまま | 479 | 576 | 4 | 1120×912 | [browser-as-is.png](images/browser-as-is.png) |
| 数字で始まるクラス名を書き直す | 23 | 576 | 74 | 1280×722 | （無し） |
| さらに Noto Sans JP を読み込む | 1 | 576 | 74 | 1280×722 | [browser-escaped-font.png](images/browser-escaped-font.png) |
| さらに層のコピーを取り除く | 1 | 0 | 3 | 1280×800 | [browser-tree-only.png](images/browser-tree-only.png) |

部位の不足は、どの状態でも0。「隠れた部位」は、部位の中心を、背景色のある別の要素が覆っているか、そこに部位が表示されていないもの（背景は数えない）。詳しい結果は [results/browser.json](results/browser.json)。

ずれた場所は次のとおり。

| ずれ | Penpot の値 | 書き出した CSS や HTML | ブラウザ |
| --- | --- | --- | --- |
| クラス名 | 正しい | `.2f9a...` のように数字で始まる指定が219個 | 指定を読み捨てる。位置も色も効かない |
| 層のコピー | 層は1つずつ | アートボードの中身が、外側にもう一度並ぶ | コピーの背景が画面を覆う |
| 書体 | Noto Sans JP | 書体の読み込みが無い | 別の書体になり、文字の幅が変わる |
| 重なり順 | 背景が一番下 | 背景は `position: absolute`、文字の層は指定なし | 背景が「検索」と「10件」を隠す |
| 表の内側の線 | 線は幅を取らない | `border: 1px` | 表の中身が右と下に 1px ずれる。10行目の下の線は見えなくなる |
| 文字の幅 | ページ送りは右寄せ | 幅の指定が無い | 「前へ」が 1.34px 左にずれる（残った1件） |

1px のずれは許容差の中なので、値の違いの数には出ない。

### 問い4: 値の変更を CI で見つけられるか

**トークンの変更は見つけられた。**

[check-tokens.mjs](check-tokens.mjs) は、API の `get-file-tokens` だけでトークンを読み、[tokens.css](tokens.css) の CSS 変数と比べる。違えば内容を出して終了コード1、読めなければ2になる。

| 操作（デザインは MCP で変えた） | 結果 |
| --- | --- |
| 何も変えない | 合格（87個が一致） |
| 主な色（新規作成ボタンの色）を変える | 不合格。その1つだけ |
| 元に戻す | 合格 |
| トークンを1つ足す | 不合格。「コードに無い」がその1つ |
| トークンを1つ消す（足したものは先に消した） | 不合格。「デザインに無い」がその1つ |
| 戻す | 合格 |
| トークンを使わず、ボタンを直接塗り替える | **合格（気づけない）** |
| 存在しないファイルの ID を渡す | `HTTP 404 object-not-found`、終了コード2 |

変更は、30秒待たなくても最初の呼び出しに反映された。

限界は次のとおり。

- 直接の塗り替え、トークンを使っていない部品、位置や大きさは、この方法では分からない。
- MCP（プラグイン）でトークンの値を変えても、そのトークンを使うボタンの色は、10秒待っても変わらなかった。CI は不合格になるが、画面は古い色のまま、という状態がありえる。Penpot の画面から値を変えた場合は確かめていない。
- トークンを消して同じ名前で作り直しても、部品との結び付きは戻らなかった。
- 有効になっているセットが全部まとめて返る。今回は3回分のセットが混ざって87個になった。
- tokens.css は、Penpot の今の値から `--write` で作った。実際の開発では、コード側の変数名と対応させる必要がある。

#### GitHub Actions に入れるとき（今回は入れていない）

1. 必要な秘密の値は2つ。`PENPOT_ACCESS_TOKEN`（アクセストークン）と `PENPOT_FILE_ID`（ファイルの ID）。どちらもリポジトリの Secrets に入れる。
2. 手順は Node を用意して `node experiments/penpot/check-tokens.mjs experiments/penpot/tokens.css` を実行するだけ。依存パッケージは無い。
3. 終了コード2（読めない）も失敗にする。成功扱いにすると、検査が止まったことに気づけない。
4. フォークからの PR には Secrets が渡らない。その場合は検査を飛ばす。`pull_request_target` で回避しない。
5. アクセストークンには期限を付けられる。切れる前に作り直す。
6. トークンの権限を絞れるかは確かめていない。仕事で使うなら、専用のアカウントを検討する。
7. 外のサービスを呼ぶので、Penpot が止まると CI も止まる。呼び出し回数の上限は確かめていない。

## 何を確認したか

確認したこと:

- 比べ方（[test-compare.mjs](test-compare.mjs)）、層の読み方（[test-extract.mjs](test-extract.mjs)）、トークンの比較（[test-check-tokens.mjs](test-check-tokens.mjs)）のテストが通る。値を1つ変えると、違いはその1つだけになる。
- 描かせる前に、指示と比べ方をコミットした。
- 問い3の画面は、数値に加えて画像を目で見た。

確認していないこと:

- 値を指示に書かない場合の描き方。
- 1回目以外の画面の書き出し。
- Penpot の画面からトークンを変えた場合。
- GitHub Actions 上での実行。
- 影と、辺ごとに違う線を持つ画面（今回のデザインには無い）。

### 比べ方

- 位置と大きさは 1px まで、色は RGB の各値で 2 まで許す。
- 枠線の太さ、角丸、指定が 2px 以下の幅と高さは、完全に同じときだけ合格にする。
- 指定に無い枠線、角丸、影は「余分」にする。
- ボタンと札の中の文字の層は、親の文字として読み、余分には数えない。2つ目の文字の層は余分にする。
- 名前が「配置」で始まる箱は、部位に数えない。
- 行の高さは「倍率×文字の大きさ」で px にし、整数との差が 0.1px 以内なら整数とみなす。
- 文字の長さで決まる幅は指定に入れていない。

## 3回描かせた結果

同じ [prompt.md](prompt.md) を、毎回新しい `claude -p` に渡した。使える道具は Penpot の MCP だけ、上限は1回3ドル。

| 回 | 最後まで描けたか | 部位の不足 | 余分な部位 | 値の違い | 時間 | 費用 | 結果 | 画像 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 描けた | 0 | 0 | 0 | 102秒 | 0.29ドル | [run1.json](results/run1.json) | [run1.png](images/run1.png) |
| 2 | 描けた | 0 | 0 | 0 | 133秒 | 0.30ドル | [run2.json](results/run2.json) | [run2.png](images/run2.png) |
| 3 | 描けた | 0 | 0 | 0 | 119秒 | 0.34ドル | [run3.json](results/run3.json) | [run3.png](images/run3.png) |

- 時間は、`claude -p` の開始から終了まで。
- 3回とも、部品（コンポーネント）6個、トークン28〜30個、フレックスレイアウトを使った。部品の元はアートボードの右外に置かれた。これは部位の数に入れていない。
- 違いの数が同じなので、問い3と問い4には1回目を使った。
- 前の回を写したかを記録で確かめた。2回目は前の回の内容を読んでいない。3回目は、トークンのセット名が2回目と重なってエラーになり、その名前のセットがあることを知った。その後、開いていたページの名前（2回目）と直下の要素数だけを受け取った。中身は読んでいない。
- 描かせた費用は合計約0.94ドル。値の読み出しと接続の確認を含めた `claude -p` の合計は約1.2ドル（やり直して記録を上書きした2回分を含む）。この作業全体を進めた会話の費用は測っていない。

## つまずいた所

- 公式の手順（キーなしの URL を登録してログイン。`claude mcp login penpot --no-browser`）は、`SDK auth failed: JSON Parse error: Unrecognized token '<'` で止まった。公式のもう1つの方法（MCP キー入りの URL）に変えて進めた。原因は確かめていない。JSON の代わりに HTML が返ったと推測している。
- 作業の開始時、接続したはずが、接続が無いというエラーになった。「MCP → Connect」を押し直すと直った。
- `claude -p` に `--setting-sources ""` を付けると、登録した MCP が読まれなかった。`--setting-sources user` にした。
- MCP の結果が大きいと、Claude Code はファイルに保存して場所だけを記録に残す。読み出しの処理で、そのファイルを読むようにした。

## 次の実験で気をつけること

- **正しい値は、層から読んだ値にする**（[dump.js](dump.js) と [extract.mjs](extract.mjs)）。書き出した CSS は参考にとどめる。
- **数値の比較に、見えるかどうかの確認を足す。** 画像の比較が候補。
- 書体は、コード側で読み込む。
- Penpot の内側の線は幅を取らない。CSS の `border` は幅を取るので、1px ずれる。
- 行の高さは倍率で持たれている。px に直して比べる。
- 文字の幅は比べない。
- 検査をトークンだけにすると、直接の塗り替えを見逃す。層の値の検査も要る。
- 描かせるたびに、トークンと部品がファイルに残る。独立に描かせたいなら、回ごとにファイルを分ける。

## 動かし方

`experiments/penpot/` で実行する。`<外>` はリポジトリの外のフォルダ。

```sh
node test-compare.mjs && node test-extract.mjs && node test-check-tokens.mjs   # テスト

# 描かせる（Penpot のタブで MCP → Connect 済みのこと）
claude -p "$(cat prompt.md)" --model claude-sonnet-5-6 --tools "" --setting-sources user \
  --permission-mode dontAsk \
  --allowedTools "mcp__penpot__execute_code,mcp__penpot__high_level_overview,mcp__penpot__penpot_api_info,mcp__penpot__export_shape" \
  --disallowedTools "mcp__claude_ai_*,mcp__penpot__submit_feedback,mcp__penpot__import_image" \
  --max-budget-usd 3 --output-format stream-json --verbose < /dev/null > <外>/log.jsonl

# 描いたページから値を読んで比べる
node read-penpot.mjs dump.js <外>/dump.json <外>/dump.jsonl "PAGE=1回目"
node measure.mjs <外>/dump.json <外>/result.json

# 書き出した HTML と CSS をブラウザで比べる（frontend/ の Playwright を使う）
node render.mjs results/run1-dump.json export/screen.body.html export/screen.css <外>/render

# トークンを比べる（PENPOT_ACCESS_TOKEN と PENPOT_FILE_ID が必要）
node check-tokens.mjs tokens.css
```

[make-spec.mjs](make-spec.mjs) は、指定値の一覧 [spec.json](spec.json) を作る。[markup.js](markup.js) は HTML と CSS を書き出す（`read-penpot.mjs` で実行する）。
