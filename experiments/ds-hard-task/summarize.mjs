// Puts the measured numbers of the runs in one table, from the files that measure.sh writes under results/<run>/.
// Usage: node summarize.mjs <resultsDir>
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const dir = process.argv[2];
const GROUPS = {
  'Astryx あり': ['astryx-r4', 'astryx-r5', 'astryx-r6', 'v3-r1', 'v3-r2', 'v3-r3'],
  'Astryx なし': ['noastryx-r1', 'noastryx-r2', 'noastryx-r3', 'noastryx-r4', 'noastryx-r5', 'noastryx-r6'],
};
const read = (n, f) => readFileSync(join(dir, n, f), 'utf8');
const json = (n, f) => JSON.parse(read(n, f));
for (const [group, runs] of Object.entries(GROUPS)) {
  console.log(`\n## ${group}`);
  console.log('| 回 | 合格（26中） | A（依頼文の20） | B（6） | 不足 | 余分 | コード（行） | 時間（秒） | 出力トークン | 費用（USD） | 途中の型検査・ビルドの失敗 | Astryx の部品（hooks を含む） |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const n of runs) {
    const check = json(n, 'check.json');
    const passed = check.summary;
    const a = check.items.filter((i) => i.group === 'request' && i.result === 'pass').length;
    const b = check.items.filter((i) => i.group === 'not-in-request' && i.result === 'pass').length;
    const inv = json(n, 'inventory.json').totals;
    const code = json(n, 'code-lines.json').total;
    const run = json(n, 'run.json');
    console.log(`| ${n} | ${passed.passed}/${passed.total} | ${a}/20 | ${b}/6 | ${inv.missing} | ${inv.extras} | ${code} | ${run.duration_s} | ${run.output_tokens} | ${run.cost_usd.toFixed(3)} | ${run.mid_run_failures.length} | ${run.astryx_parts_imported} |`);
  }
}
// The look: how many different values each property takes within each group.
const LOOK_KEYS = ['create_button_background', 'create_button_radius', 'delete_button_background', 'delete_button_text_color', 'body_font_family', 'body_font_size', 'table_width_px', 'row_height_px'];
console.log('\n## 見た目（幅1280px・一覧。6回で何種類の値が出たか）');
console.log('| 性質 | Astryx あり | Astryx なし |');
console.log('| --- | --- | --- |');
for (const k of LOOK_KEYS) {
  const count = (runs) => new Set(runs.map((n) => JSON.stringify(json(n, 'look.json')[k]))).size;
  console.log(`| ${k} | ${count(GROUPS['Astryx あり'])} | ${count(GROUPS['Astryx なし'])} |`);
}
