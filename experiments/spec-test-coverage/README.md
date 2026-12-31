# dynamic workflows で、受け入れ条件とテストの対応を調べる

受け入れ条件 3ファイル・22 Scenario のそれぞれに対応するテストがあるかを、Claude Code の dynamic workflows で判定した記録（Issue #366）。
各回は1〜2回しか流していないので、ここの数字から傾向は断定しない。判定が正しいかの採点はしていない（別に行う）。

## 結論

- workflow（調べる係3＋疑う係3）の A と、係1つの「元」は、22件中21件が同じ判定だった。料金は A が約1.8倍、時間は同じくらい。
- もう一度流した B は、A と 22件中21件が同じだった。
- 止めて再開すると、終わった係1つは保存した結果が返り、残り5つは動き直して、最後まで終わった。
- 調べる係を Haiku 5.5 に替えた H は、料金が A の半分以下になり、最終判定は 22件中20件が同じだった。

| 回 | やり方 | 調べる係 | 疑う係 | あり / 一部 / なし |
| --- | --- | --- | --- | --- |
| 元 | 係1つに3ファイル | Sonnet 5.6 | なし | 6 / 8 / 8 |
| A | workflow | Sonnet 5.6 | Sonnet 5.6 | 5 / 9 / 8 |
| H | workflow | Haiku 5.5 | Sonnet 5.6 | 3 / 11 / 8 |
| B | A をもう一度 | Sonnet 5.6 | Sonnet 5.6 | 4 / 10 / 8 |
| C | H の組み合わせで止めて再開 | Haiku 5.5 | Sonnet 5.6 | 6 / 8 / 8 |

effort はすべて medium。Claude Code 2.1.358、対象は `origin/master` の a38259b。

## 4つの問いへの答え

### 1. 係1つにまとめて頼むより、見落としや間違いが減るか

**この実験だけでは言えない。** 正しさを採点していないため。分かったのは次の数字。

- 元と A の判定は 21 / 22 が同じ（違いは `1-1` だけ。元は「あり」、A は「一部」）。
- A と B では、疑う係が判定を変えた件数は 0 / 22。
- 安い調べる係を使った H では 3 / 22、C では 2 / 22 を変えた。
- 根拠に挙げたテストの数は、元 23、A 23。足りない Then の数は、元 30、A 32。
- 22件がそろっているかは、A・H・B・C ではスクリプトが確かめて全部「一致」。元も22件を返した。

### 2. もう一度流しても、同じ判定になるか

**22件中21件が同じ**（A と B）。違いは `3-7`（A は「あり」、B は「一部」）。
調べる係の段階（疑う前）でも、A と B は 21 / 22 が同じだった。

参考: H と C は同じ組み合わせだが 19 / 22。C は動かした環境が違う（後述）ので、再現性の比較には使えない。

### 3. 途中で止めても、終わった係の結果を残して再開できるか

**できた。** 係が1つ終わった時点で `TaskStop` で止め、`resumeFromRunId` で再開した（1回の試行）。

| 再開後の扱い | 係の数 | 内訳 |
| --- | ---: | --- |
| 保存した結果が返った | 1 | `find:refresh-token` |
| 止めたとき動いていて、最初からやり直した | 3 | `find:create-message`、`find:form-permission-control`、`challenge:refresh-token` |
| 再開後に初めて動いた | 2 | `challenge:create-message`、`challenge:form-permission-control` |

再開した実行は `completed` で、件数も一致した。動いている途中の係の作業は残らない。

### 4. 料金はいくらか。調べる係を安くすると、いくら下がり、判定はどれだけ変わるか

A は 1.156 ドル分、H は 0.549 ドル分。**0.607 ドル分（約53%）下がった。**

| A と H の比較 | 同じ判定 |
| --- | ---: |
| 調べる係の段階（疑う前） | 17 / 22 |
| 疑う係を通した後 | 20 / 22（違いは `2-7`、`3-7`） |

## 料金

`claude -p --output-format json` の `total_cost_usd` と `modelUsage` の値。**API の定価に直した見積もりで、請求額ではない。**

| 回 | 合計 | うち Sonnet 5.6 | うち Haiku 5.5 | 1 Scenario あたり | 時間（起動から終了） | 上限 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 元 | $0.628 | $0.628 | — | $0.029 | 95秒 | $2 |
| A | $1.156 | $1.156 | — | $0.053 | 94秒 | $3 |
| H | $0.549 | $0.513 | $0.036 | $0.025 | 111秒 | $2 |
| B | $1.145 | $1.145 | — | $0.052 | 109秒 | $3 |
| C | 測っていない | | | | 再開後の workflow は112秒 | — |

- workflow の回の Sonnet には、workflow を呼ぶ側のセッションの分も含まれる。
- このほかに、始める前の動作確認（Haiku の係1つ）に $0.078 かかった。測った分の合計は $3.56 で、8ドル分の上限内。
- 上限で止まった回、利用上限に当たった回は無い。
- `modelUsage` とエージェントの記録で、指定したモデルだけが使われたことを確かめた。
- Haiku 5.5 の係の1回の入力は、最大で H が 59,955、C が 95,111 トークン。単価が5倍になる10万トークンは超えていない。

## 22件の判定

番号は「ファイル-上からの順番」。1 = `auth/refresh-token`、2 = `messages/create-message`、3 = `permission-ui/form-permission-control`。
A・H・B は疑う係を通した後の判定。**太字**は4つの回がそろわなかった行。

| 番号 | Scenario | 元 | A | H | B |
| --- | --- | --- | --- | --- | --- |
| **1-1** | 有効なリフレッシュトークンで新しいアクセストークンを取得する | あり | 一部 | 一部 | 一部 |
| 1-2 | 新しいアクセストークンで保護されたリソースにアクセスできる | なし | なし | なし | なし |
| 1-3 | 無効なリフレッシュトークンでトークンリフレッシュを試みる | 一部 | 一部 | 一部 | 一部 |
| 1-4 | 期限切れのリフレッシュトークンでトークンリフレッシュを試みる | なし | なし | なし | なし |
| 1-5 | 無効化されたリフレッシュトークンで トークンリフレッシュを試みる | 一部 | 一部 | 一部 | 一部 |
| 1-6 | リフレッシュトークンなしでリクエストする | なし | なし | なし | なし |
| 2-1 | 有効なデータでメッセージを作成する | 一部 | 一部 | 一部 | 一部 |
| 2-2 | 長いコンテンツでメッセージを作成する | なし | なし | なし | なし |
| 2-3 | 特殊文字を含むメッセージを作成する | なし | なし | なし | なし |
| 2-4 | codeが空の場合バリデーションエラー | 一部 | 一部 | 一部 | 一部 |
| 2-5 | contentが空の場合バリデーションエラー | なし | なし | なし | なし |
| 2-6 | バリデーションエラー - 複数パターン | 一部 | 一部 | 一部 | 一部 |
| **2-7** | 重複するcodeでメッセージを作成しようとするとエラー | あり | あり | 一部 | あり |
| 2-8 | 認証なしでメッセージを作成しようとするとエラー | あり | あり | あり | あり |
| 3-1 | 管理者ロールでメッセージ一覧を表示 | あり | あり | あり | あり |
| 3-2 | 閲覧者ロールでメッセージ一覧を表示 | 一部 | 一部 | 一部 | 一部 |
| 3-3 | 管理者ロールでメッセージ作成フォームを表示 | あり | あり | あり | あり |
| 3-4 | 閲覧者ロールで作成ボタンを直接操作しようとする | なし | なし | なし | なし |
| 3-5 | 管理者ロールでメッセージ編集フォームを表示 | 一部 | 一部 | 一部 | 一部 |
| 3-6 | 閲覧者ロールでメッセージ詳細を表示（読み取り専用） | 一部 | 一部 | 一部 | 一部 |
| **3-7** | 閲覧者ロールで権限不足メッセージを表示 | あり | あり | 一部 | 一部 |
| 3-8 | ロール変更後にUIが更新される | なし | なし | なし | なし |

根拠のテストと足りない Then は、各 JSON にある。

## 疑う係が変えた判定

A と B は無し。理由は疑う係の説明を短くしたもの（全文は各 JSON の `changes`）。

| 回 | 番号 | 変化 | 理由 |
| --- | --- | --- | --- |
| H | 2-5 | 一部 → なし | 根拠のテストは `code` も不正な値なので、`content` の検証が無くても 400 になる。`content` が空という条件を確かめていない |
| H | 3-1 | 一部 → あり | E2E のヘルパー（`openCreateModal`）が作成ボタンの表示を確かめているのを、調べる係が見落としていた |
| H | 3-4 | 一部 → なし | 根拠の `MessageModal` のテストは、一覧画面の作成ボタンの非表示もクリックできないことも確かめていない |
| C | 2-4 | あり → 一部 | `code` が空で POST するテストは 400 しか見ていない。形式と文言を見るテストは、モックのエラーを渡す単体テストで、この条件を通らない |
| C | 2-5 | 一部 → なし | H の 2-5 と同じ理由 |

## つまずいた所

- **対話の中で流した C は、係が道具を絞られなかった。** `claude -p` の回は `--tools` で Read・Grep・Glob に限ったが、C の係はセッションの道具を全部持ち、主に Bash（108回）で調べた。読むだけは依頼文でしか守れていない。実行記録を見て、書き込みが無いこと、他の回の結果を開いていないことは確かめた。
- そのため C は H と条件が違う。1回の入力も大きい（Haiku の調べる係で最大 約9.5万、H は約6万）。
- `claude -p` の JSON の `duration_ms` は、最後の応答の分しか入らない（workflow の待ち時間が入らない）。時間は外側で測った。
- テスト名の書き方が係ごとに違い（括弧の注釈、`describe` の階層を付ける、など）、根拠を機械で照合できなかった。次は「テスト名の文字列そのもの」と schema に書くとよい。根拠のファイルが実在することは確かめた。
- `EnterWorktree` / `ExitWorktree` で作業フォルダを移ると、セッションの実行記録の置き場所も移る。

## 動かし方

結果を混ぜないように、`origin/master` だけを取り出した別の worktree で流した。

```bash
git worktree add --detach <実行用フォルダ> origin/master
mkdir -p <実行用フォルダ>/experiments/spec-test-coverage
cp experiments/spec-test-coverage/spec-test-coverage.js <実行用フォルダ>/experiments/spec-test-coverage/
cd <実行用フォルダ>

CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=1800000 \
claude -p --model claude-sonnet-5-6 --effort medium --output-format json \
  --max-budget-usd 3 --strict-mcp-config --setting-sources project \
  --settings '{"enableWorkflows": true}' \
  --tools "Read,Grep,Glob,Workflow" --allowedTools "Read,Grep,Glob,Workflow" \
  < prompt.txt > out.json
```

- Claude Code の中から起動する場合は、`CLAUDE` で始まる環境変数を外してから呼ぶ。
- `prompt.txt`（A の場合）:

  ```text
  Workflow ツールを scriptPath "experiments/spec-test-coverage/spec-test-coverage.js"、
  args {
    "files": [
      {"path": "specs/acceptance/auth/refresh-token.feature", "scenarios": 6},
      {"path": "specs/acceptance/messages/create-message.feature", "scenarios": 8},
      {"path": "specs/acceptance/permission-ui/form-permission-control.feature", "scenarios": 8}
    ],
    "finderModel": "claude-sonnet-5-6",
    "skepticModel": "claude-sonnet-5-6",
    "effort": "medium"
  }
  で1回だけ呼んでください。args は JSON の値として渡してください。
  自分では調べず、結果が返ったら「完了」とだけ答えて終わってください。
  ```

- H は `finderModel` を `claude-haiku-5-5` にし、上限を 2 にする。
- 元は `baseline.json` の `prompt` を渡し、`--tools "Read,Grep,Glob"`、`--json-schema`（判定の形）、上限 2 で流す。
- workflow の戻り値は、モデルに書き写させず、セッションの記録の `workflows/wf_*.json` の `result` から取り出した。
- C は対話のセッションで同じ args を渡して起動し、`journal.jsonl` に最初の `result` が出たら止め、同じ `scriptPath` と `resumeFromRunId` で再開した。

参考: [公式の説明](https://code.claude.com/docs/en/workflows)、[料金表](https://platform.claude.com/docs/en/about-claude/pricing)
