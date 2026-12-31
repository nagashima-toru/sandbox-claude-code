// Makes five broken copies of sample/index.html, to check that inventory.mjs finds each change (issue #357).
// Each copy changes one thing: a column removed, a button added, two columns swapped, one date changed,
// and a second field with the same name as the first.
// Usage: node mutants.mjs <outDir>
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [outDir] = process.argv.slice(2);
if (!outDir) {
  console.error('usage: node mutants.mjs <outDir>');
  process.exit(2);
}
const base = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

// Replaces `from` with `to`. Fails unless `from` occurs exactly once, so each copy changes exactly one place.
function once(text, from, to) {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`「${from}」が ${n} 回ある（1回のはず）`);
  return text.replace(from, to);
}

const MUTANTS = {
  'm1-drop-column': (t) => once(once(t, '<th>公開日</th>', ''), '<td>${esc(n.publishedOn)}</td>', ''),
  'm2-extra-button': (t) => once(t, '<div class="toolbar">', '<div class="toolbar"><button>再読み込み</button>'),
  'm3-swap-columns': (t) =>
    once(
      once(t, '<th>状態</th><th>公開日</th>', '<th>公開日</th><th>状態</th>'),
      '<td>${esc(n.status)}</td><td>${esc(n.publishedOn)}</td>',
      '<td>${esc(n.publishedOn)}</td><td>${esc(n.status)}</td>',
    ),
  'm4-change-date': (t) => once(t, '"publishedOn":"2026-07-01"', '"publishedOn":"2026-07-02"'),
  'm5-duplicate-search': (t) =>
    once(t, '<input type="search" id="q">', '<input type="search" id="q"><input type="search" aria-label="検索">'),
};

mkdirSync(outDir, {recursive: true});
for (const [name, make] of Object.entries(MUTANTS)) {
  writeFileSync(join(outDir, `${name}.html`), make(base));
}
console.log(Object.keys(MUTANTS).join(' '));
