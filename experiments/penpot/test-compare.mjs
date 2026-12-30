// Tests compare.mjs: an exact copy of the spec has no differences; changing one value gives exactly that one difference.
// Run: node test-compare.mjs   (exit 1 if any check fails)
import {readFileSync} from 'node:fs';
import {compare, specAsDrawn} from './compare.mjs';

const spec = JSON.parse(readFileSync(new URL('./spec.json', import.meta.url), 'utf8'));
let failed = 0;

function check(label, diffs, expectedReasons) {
  const got = diffs.map((d) => `${d.id}/${d.field}/${d.reason}`);
  const ok = got.length === expectedReasons.length && expectedReasons.every((e, i) => got[i] === e);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${ok ? '' : `expected ${JSON.stringify(expectedReasons)} got ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
}

// Deep copy of the drawn parts so each case can change them.
const base = () => specAsDrawn(spec).map((p) => structuredClone(p));
const find = (parts, name) => parts.find((p) => p.name === name);

check('identical copy', compare(spec, base()), []);

{
  const d = base();
  find(d, '新規作成ボタン').fill = '#0B5FA6'; // 1 unit away: within the colour tolerance of 2
  check('colour off by 1 (allowed)', compare(spec, d), []);
}
{
  const d = base();
  find(d, '新規作成ボタン').fill = '#0B5FB5'; // 16 away in green: must fail
  check('colour off by 16 (one difference)', compare(spec, d), ['新規作成ボタン/fill/color']);
}
{
  const d = base();
  find(d, '検索欄').width = 321; // 1px: allowed
  check('size off by 1px (allowed)', compare(spec, d), []);
}
{
  const d = base();
  find(d, '検索欄').width = 330; // 10px: must fail
  check('size off by 10px (one difference)', compare(spec, d), ['検索欄/width/size']);
}
{
  const d = base();
  find(d, '1行目の件名').x = 100; // 4px: must fail
  check('position off by 4px (one difference)', compare(spec, d), ['1行目の件名/x/position']);
}
{
  const d = base();
  find(d, '見出し').size = 20;
  check('font size changed (one difference)', compare(spec, d), ['見出し/size/value']);
}
{
  const d = base();
  find(d, '見出し').fontId = 'gfont-noto-sans';
  check('font id changed (one difference)', compare(spec, d), ['見出し/fontId/value']);
}
{
  const d = base().filter((p) => p.name !== '件数');
  check('part missing (one difference)', compare(spec, d), ['件数/(部品)/missing']);
}
{
  const d = base();
  d.push({name: '余分な注意書き', x: 0, y: 0, width: 10, height: 10, fill: '#000000'});
  check('part extra (one difference)', compare(spec, d), ['余分な注意書き/(部品)/extra']);
}
{
  const d = base();
  find(d, '件数').content = '11件';
  check('text content changed (one difference)', compare(spec, d), ['件数/content/value']);
}

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
