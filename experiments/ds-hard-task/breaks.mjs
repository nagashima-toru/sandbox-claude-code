// Makes one broken copy of sample/App.tsx per check item (A1-A12, B1-B6).
// Each break replaces a snippet that must occur exactly once in the sample.
// Usage: node breaks.mjs <outDir>   -> writes <outDir>/A1.tsx ... <outDir>/B6.tsx (18 files)
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node breaks.mjs <outDir>');
  process.exit(2);
}
const sample = readFileSync(join(here, 'sample', 'App.tsx'), 'utf8');

// [id, what the break does, [from, to] pairs]
const BREAKS = [
  ['A1', '一覧が1ページ10件で区切られず、全件出る', [
    ['const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);', 'const visible = filtered;'],
  ]],
  ['A2', '件名が空でも件名の文を出さない', [
    ["if (f.title.trim() === '') errors.title = '件名を入力してください';", "if (false) errors.title = '件名を入力してください';"],
  ]],
  ['A3', '公開中でも公開日が空なら保存できる', [
    ["if (f.status === '公開中' && f.publishOn === '') errors.publishOn = '公開日を入力してください';", "if (false) errors.publishOn = '公開日を入力してください';"],
  ]],
  ['A4', '件名の上限が39文字になり、40文字で保存できない', [
    ['[...f.title].length > 40', '[...f.title].length > 39'],
  ]],
  ['A5', '同じ件名のとき、件名の文ではなく「保存できませんでした」を出す', [
    ["err instanceof ApiError && err.code === 'duplicate'", "err instanceof ApiError && err.code === 'network'"],
  ]],
  ['A6', '通信に失敗すると、保存ボタンが押せないままになる', [
    ['setEditor((prev) => (prev ? {...prev, saving: false, errors} : prev));', 'setEditor((prev) => (prev ? {...prev, saving: true, errors} : prev));'],
  ]],
  ['A7', '保存した後に、検索の言葉とページを戻す', [
    ['      closeEditor();\n      await load();\n    } catch', '      setQuery(\'\');\n      setPage(1);\n      closeEditor();\n      await load();\n    } catch'],
  ]],
  ['A8', 'Esc で、入力を変えていても聞かずに閉じる', [
    ['      else requestClose();', '      else closeEditor();'],
  ]],
  ['A9', '読み込み失敗時の再読み込みボタンの名前を変える', [
    ['再読み込み', '再試行'],
  ]],
  ['A10', '入力画面の幅を560pxに固定し、390pxで横にはみ出す', [
    ['width: min(560px, 100%);', 'width: 560px; min-width: 560px;'],
  ]],
  ['A11', 'まとめて削除で、選んでいない行も消す', [
    ['const ids = [...selected];', 'const ids = (notices ?? []).map((n) => n.id);'],
  ]],
  ['A12', '一部が失敗しても選択を外す（失敗した行が選ばれたまま残らない）', [
    ['setSelected(new Set(failed));', 'setSelected(new Set());'],
  ]],
  ['B1', '件名の欄から、間違いの文へのつながり（aria-describedby）を外す', [
    ["aria-describedby={err.title ? 'e-title' : undefined}", 'aria-describedby={undefined}'],
  ]],
  ['B2', '閉じたとき、フォーカスを押した「編集」に戻さない', [
    ['setTimeout(() => el?.focus(), 0);', 'setTimeout(() => el?.blur(), 0);'],
  ]],
  ['B3', '二重押しを防がない（保存中の無効化と、保存中の印の両方を外す）', [
    ['disabled={editor.saving}', ''],
    ['if (!editor || savingRef.current) return;', 'if (!editor) return;'],
  ]],
  ['B4', '保存に失敗すると、入力した内容を空に戻す', [
    ['setEditor((prev) => (prev ? {...prev, saving: false, errors} : prev));', 'setEditor((prev) => (prev ? {...prev, saving: false, errors, form: emptyForm()} : prev));'],
  ]],
  ['B5', '最後のページが空になっても、前のページに戻らない', [
    ['if (page > pages) setPage(pages);', 'void pages;'],
  ]],
  ['B6', 'ボタンに名前のない一覧（重い違反: button-name）を置く', [
    ['        <button type="button" className="primary" onClick={openCreate}>', '        <button type="button" onClick={() => undefined}></button>\n        <button type="button" className="primary" onClick={openCreate}>'],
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
