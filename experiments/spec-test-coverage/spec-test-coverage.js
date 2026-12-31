export const meta = {
  name: 'spec-test-coverage',
  description: 'Check whether each acceptance scenario has a matching test (read-only)',
  phases: [
    { title: 'Find', detail: 'one finder per feature file' },
    { title: 'Challenge', detail: 'one skeptic per feature file' },
  ],
}

// args: { files: [{ path, scenarios }], finderModel, skepticModel, effort }
const input = typeof args === 'string' ? JSON.parse(args) : args
const { files, finderModel, skepticModel, effort = 'medium' } = input

// Decision rules (kept identical to the single-agent baseline prompt)
const RULES = [
  '判定の決まり:',
  '- Scenario Outline は Examples が何行あっても1つと数える。Background は Scenario に数えないが、各 Scenario の条件に含まれる。',
  '- backend と frontend の全部の種類のテスト（単体、統合、コンポーネント、Storybook の play 関数、E2E、VRT など）を見て、Scenario ごとに次の1つに決める。',
  '  - あり: その Scenario の条件で、Then と、それに続く And を全部確かめている。複数のテストを合わせてもよい。',
  '  - 一部: その Scenario の条件で、Then と And の一部だけを確かめている。',
  '  - なし: その Scenario の条件で確かめているテストが無い。',
  '- どの判定にも、根拠のテスト（リポジトリのルートからの相対パスのファイルと、テスト名）と、どのテストも確かめていない Then / And（足りない Then）を付ける。あり なら足りない Then は空。なし なら根拠は空で、足りない Then は全部。',
  '- 名前が似ているだけのテストは根拠にしない。テストの名前で決めず、テストの中の確認（assertion）を読む。',
  '- 読むだけにする。ファイルは作らない、直さない。',
].join('\n')

const ITEM = {
  no: { type: 'integer', description: 'ファイル内で上から数えた Scenario の番号（1始まり）' },
  name: { type: 'string', description: 'Scenario の名前（feature ファイルの表記のまま）' },
  verdict: { type: 'string', enum: ['あり', '一部', 'なし'] },
  evidence: {
    type: 'array',
    items: {
      type: 'object',
      properties: { file: { type: 'string' }, test: { type: 'string' } },
      required: ['file', 'test'],
    },
  },
  missing: { type: 'array', items: { type: 'string' }, description: '足りない Then / And' },
}

const listSchema = (extra) => ({
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: { ...ITEM, ...extra },
        required: [...Object.keys(ITEM), ...Object.keys(extra)],
      },
    },
  },
  required: ['results'],
})

const FINDER_SCHEMA = listSchema({})
const SKEPTIC_SCHEMA = listSchema({
  reason: { type: 'string', description: '判定を変えたときは理由。変えていなければ空文字' },
})

// The script, not an agent, checks that every scenario was judged exactly once
const countCheck = (results, expected) => {
  const numbers = (results || []).map((r) => r.no).sort((a, b) => a - b)
  const ok = numbers.length === expected && numbers.every((n, i) => n === i + 1)
  return { expected, actual: numbers.length, status: ok ? '一致' : '数が合わない' }
}

const short = (path) => path.split('/').pop().replace('.feature', '')

const perFile = await pipeline(
  files,
  (file) =>
    agent(
      [
        '受け入れ条件の各 Scenario に、対応するテストがあるかを調べてください。',
        `対象の feature ファイル: ${file.path}`,
        'このファイルの全部の Scenario を、上から順に1件ずつ判定してください。',
        RULES,
      ].join('\n\n'),
      { label: `find:${short(file.path)}`, phase: 'Find', model: finderModel, effort, schema: FINDER_SCHEMA },
    ),
  (found, file) =>
    found &&
    agent(
      [
        'あなたは疑う係です。別の係が出した下の判定の間違いを探してください。',
        `対象の feature ファイル: ${file.path}`,
        '根拠に挙がったテストは自分で開いて、中の確認を読んでください。根拠にならないテストが混ざっていないか、足りない Then が本当に足りないか、見落としたテストが無いかを確かめてください。',
        '全部の Scenario を、直した後の判定・根拠・足りない Then で返してください。判定（あり/一部/なし）を変えたものには reason に理由を書き、変えていないものは reason を空文字にしてください。',
        RULES,
        `別の係の判定:\n${JSON.stringify(found.results, null, 2)}`,
      ].join('\n\n'),
      { label: `challenge:${short(file.path)}`, phase: 'Challenge', model: skepticModel, effort, schema: SKEPTIC_SCHEMA },
    ).then((checked) => ({ found, checked })),
)

const report = files.map((file, i) => {
  const found = perFile[i]?.found?.results ?? null
  const checked = perFile[i]?.checked?.results ?? null
  const changes = (checked || [])
    .map((after) => ({ after, before: (found || []).find((b) => b.no === after.no) }))
    .filter(({ after, before }) => before && before.verdict !== after.verdict)
    .map(({ after, before }) => ({
      no: after.no,
      name: after.name,
      from: before.verdict,
      to: after.verdict,
      reason: after.reason,
    }))
  return {
    file: file.path,
    finderCount: countCheck(found, file.scenarios),
    skepticCount: countCheck(checked, file.scenarios),
    finder: found,
    skeptic: checked,
    changes,
  }
})

const all = report.flatMap((r) => [r.finderCount.status, r.skepticCount.status])
log(all.every((s) => s === '一致') ? '数は一致' : '数が合わない')

return {
  models: { finder: finderModel, skeptic: skepticModel, effort },
  countStatus: all.every((s) => s === '一致') ? '一致' : '数が合わない',
  files: report,
}
