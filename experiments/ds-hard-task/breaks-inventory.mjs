// Makes broken copies of sample/App.tsx for inventory.mjs: missing items, extra items, column order, values in the wrong column.
// Each break replaces a snippet that must occur exactly once in the sample.
// Usage: node breaks-inventory.mjs <outDir>   -> writes <outDir>/I1.tsx ... <outDir>/I9.tsx
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node breaks-inventory.mjs <outDir>');
  process.exit(2);
}
const sample = readFileSync(join(here, 'sample', 'App.tsx'), 'utf8');

// [id, what the break does, [from, to] pairs]
const BREAKS = [
  ['I1', '不足: 列「状態」の見出しを無くす', [['<th scope="col">状態</th>', '']]],
  ['I2', '不足: 編集の「キャンセル」を見えなくする', [['<button type="button" onClick={requestClose}>', '<button type="button" hidden onClick={requestClose}>']]],
  ['I3', '余分: 一覧に「印刷」ボタンを足す', [
    ['        <button type="button" className="primary" onClick={openCreate}>', '        <button type="button" onClick={() => undefined}>印刷</button>\n        <button type="button" className="primary" onClick={openCreate}>'],
  ]],
  ['I4', '余分: 列「作成日」を足す（見出しだけ）', [['<th scope="col">操作</th>', '<th scope="col">操作</th>\n                <th scope="col">作成日</th>']]],
  ['I5', '列の順: 「状態」と「公開日」の見出しを入れ替える（中身は変えない）', [
    ['<th scope="col">状態</th>', '<th scope="col">__TMP__</th>'],
    ['<th scope="col">公開日</th>', '<th scope="col">状態</th>'],
    ['<th scope="col">__TMP__</th>', '<th scope="col">公開日</th>'],
  ]],
  ['I6', '値: 「状態」の欄に公開日を出す', [['<td data-label="状態">{n.status}</td>', "<td data-label=\"状態\">{n.publishOn ?? '未定'}</td>"]]],
  ['I7', '余分: 入力画面に「タグ」の欄を足す', [
    ['{err.form && (', '<div><label htmlFor="f-tag">タグ</label><input id="f-tag" type="text" /></div>\n              {err.form && ('],
  ]],
  ['I9', '不足: 本文の欄の名前（ラベル）を「内容」に変える（「本文」の欄が無くなる）', [['<label htmlFor="f-body">本文</label>', '<label htmlFor="f-body">内容</label>']]],
  ['I10', '余分（同じ名前）: 「新規作成」ボタンをもう1つ足す', [
    ['        <button type="button" className="primary" onClick={openCreate}>', '        <button type="button" onClick={() => undefined}>新規作成</button>\n        <button type="button" className="primary" onClick={openCreate}>'],
  ]],
  ['I11', '余分（同じ名前）: 入力画面の「保存」ボタンをもう1つ足す', [
    ['<button type="submit" className="primary" disabled={editor.saving}>', '<button type="button" onClick={() => undefined}>保存</button>\n                <button type="submit" className="primary" disabled={editor.saving}>'],
  ]],
  ['I12', '余分（同じ名前）: 列「状態」を2つにする（見出しと、各行のセル）', [
    ['<th scope="col">状態</th>', '<th scope="col">状態</th>\n                <th scope="col">状態</th>'],
    ['<td data-label="状態">{n.status}</td>', '<td data-label="状態">{n.status}</td>\n                  <td data-label="状態">{n.status}</td>'],
  ]],
  ['I8', '余分: 削除の確認に「ヘルプ」ボタンを足す', [
    ['<button type="button" autoFocus onClick={closeDelete}>', '<button type="button" onClick={() => undefined}>ヘルプ</button>\n              <button type="button" autoFocus onClick={closeDelete}>'],
  ]],
];

mkdirSync(outDir, {recursive: true});
for (const [id, what, pairs] of BREAKS) {
  let text = sample;
  for (const [from, to] of pairs) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${id}: 置き換え元が${count}か所（1か所のはず）: ${from.slice(0, 60)}`);
    text = text.replace(from, () => to);
  }
  writeFileSync(join(outDir, `${id}.tsx`), text);
  console.log(`${id}\t${what}`);
}
