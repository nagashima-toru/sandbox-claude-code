// Inventory check for the notice-list screen (issue #357).
// Compares the screen with expected-items.md and reports:
//   不足 (asked for, not on the screen), 余分 (on the screen, not asked for),
//   the texts (件数, 0件 message, 件名 in the confirmation), the 状態 choices, and the 23 values against notices.ts.
// Only controls (buttons, fields, columns, links, checkboxes) count as 余分. Other text such as "1 / 3" is listed apart.
// Does not change check.mjs or the screens.
// Usage: node inventory.mjs <url> <notices.ts> <out.json>
// Run from a folder where `playwright` is installed, with this file and expected-items.md next to each other.
import {chromium} from 'playwright';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

const [url, noticesFile, outFile] = process.argv.slice(2);
if (!url || !noticesFile || !outFile) {
  console.error('usage: node inventory.mjs <url> <notices.ts> <out.json>');
  process.exit(2);
}

// ---- expected items, read from expected-items.md ----
const md = readFileSync(new URL('./expected-items.md', import.meta.url), 'utf8');
function section(title) {
  const body = md.split(/^## /m).find((s) => s.startsWith(title));
  if (body === undefined) throw new Error(`expected-items.md に「${title}」が無い`);
  return body.slice(title.length);
}
const KIND_ROLES = {
  見出し: ['heading'],
  表: ['table'],
  入力欄: ['textbox', 'searchbox'],
  選択欄: ['combobox'],
  列: ['columnheader'],
  ボタン: ['button'],
};
const TEXT_KINDS = ['件数', '文字'];
const CONTROL_ROLES = ['button', 'textbox', 'searchbox', 'combobox', 'checkbox', 'link', 'columnheader', 'switch'];

const ROWS = section('場面ごとの数')
  .split('\n')
  .filter((l) => l.startsWith('|'))
  .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  .filter(([scene, , , count]) => scene !== '場面' && !scene.startsWith('---') && count !== undefined)
  .map(([scene, kind, name, count]) => ({
    scene,
    kind,
    name: name.replace(/（.*）$/, ''), // "（...）" is a note, not part of the name
    count: count === '行ごとに1つ' ? 'rows' : Number(count),
  }));
const OPTIONS = section('状態の選択肢')
  .split('\n')
  .filter((l) => l.startsWith('- '))
  .map((l) => l.slice(2).trim());
const ORDER = section('列の順')
  .split('→')
  .map((s) => s.trim())
  .filter(Boolean);

// ---- expected values, read from the notices.ts given on the command line ----
const NOTICES = [
  ...readFileSync(noticesFile, 'utf8').matchAll(/title: '([^']+)', status: '([^']+)', publishedOn: '([^']+)'/g),
].map(([, title, status, publishedOn]) => ({title, status, publishedOn}));
if (NOTICES.length !== 23) throw new Error(`notices の件数が23件ではない: ${NOTICES.length}`);
const FIRST_TITLE = NOTICES[0].title; // "1件目の件名" in expected-items.md means this title

// Expected rows with a concrete name. "(名前なし)" matches any name.
const EXPECTED = ROWS.map((r) => ({
  ...r,
  name: r.name === '(名前なし)' ? null : r.name === '1件目の件名' ? FIRST_TITLE : r.name,
}));

// ---- helpers ----
// Flattens an ARIA snapshot into {role, name, path}. Text nodes are skipped; path is the chain of named ancestors.
function parseAria(text) {
  const out = [];
  const stack = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(\s*)- (\w+)(?: "((?:[^"\\]|\\.)*)")?/);
    if (!m || m[2] === 'text') continue;
    const indent = m[1].length;
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    const name = m[3] === undefined ? null : m[3];
    out.push({role: m[2], name, path: stack.map((s) => s.label).join(' > ')});
    stack.push({indent, label: name === null ? m[2] : `${m[2]}「${name}」`});
  }
  return out;
}

// Compares the screen's controls with the expected rows.
// Missing is checked only for rows whose scene is in `required`; extras are checked against all `rows`.
function judge(items, rows, rowCount, required) {
  const missing = [];
  const used = new Set();
  for (const r of rows) {
    if (TEXT_KINDS.includes(r.kind)) continue;
    const roles = KIND_ROLES[r.kind];
    const want = r.count === 'rows' ? rowCount : r.count;
    const hits = items
      .map((item, i) => ({item, i}))
      .filter(({item}) => roles.includes(item.role) && (r.name === null || item.name === r.name));
    for (const {i} of hits.slice(0, want)) used.add(i);
    if (required.includes(r.scene) && hits.length < want) {
      missing.push({scene: r.scene, kind: r.kind, name: r.name, want, have: hits.length});
    }
  }
  const extra = [];
  items.forEach((item, i) => {
    if (used.has(i) || !CONTROL_ROLES.includes(item.role)) return;
    const sameName = rows.some((r) => r.name === item.name && KIND_ROLES[r.kind]?.includes(item.role));
    extra.push({
      role: item.role,
      name: item.name ?? '(名前なし)',
      path: item.path,
      reason: sameName ? '同じ名前が期待より多い' : '期待に無い',
    });
  });
  return {missing, extra};
}

// Leaf elements with their text. Runs in the page on the root element.
const leavesFn = (root) => {
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  return [...root.querySelectorAll('*')]
    .filter((el) => el.children.length === 0 && shown(el) && el.textContent.trim() !== '')
    .map((el) => ({
      text: el.textContent.trim(),
      control: el.closest('table, button, a, input, select, textarea, label, [role=button], [role=combobox], [role=option]') !== null,
      inTable: el.closest('table') !== null,
    }));
};

// Counts the texts of the rows in `rows` that are missing (texts are only checked in required scenes).
function checkTexts(leaves, rows, required) {
  return rows
    .filter((r) => TEXT_KINDS.includes(r.kind) && required.includes(r.scene))
    .map((r) => ({name: r.name, want: r.count, have: leaves.filter((x) => x.text.includes(r.name)).length}))
    .filter((t) => t.have < t.want);
}

const dataRows = (page) => page.getByRole('row').filter({hasNot: page.getByRole('columnheader')});

// ---- run ----
const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width: 1280, height: 800}});
const page = await context.newPage();
page.setDefaultTimeout(5000);
const body = page.locator('body');
const dialog = () => page.locator('dialog, [role=dialog], [role=alertdialog]').filter({visible: true}).first();
const searchBox = () =>
  page
    .getByRole('searchbox', {name: '検索', exact: true})
    .or(page.getByRole('textbox', {name: '検索', exact: true}))
    .first();

async function until(fn, ms = 4000) {
  const start = Date.now();
  do {
    if (await fn().catch(() => false)) return true;
    await page.waitForTimeout(100);
  } while (Date.now() - start < ms);
  return false;
}

async function openList() {
  await page.goto(url, {waitUntil: 'load'});
  await page.getByRole('table').first().waitFor();
  await until(async () => (await dataRows(page).count()) > 0);
}

// Each step runs on its own so that one failing screen does not hide the others.
async function safe(fn) {
  try {
    return await fn();
  } catch (e) {
    return {error: e.message.split('\n')[0]};
  }
}

async function readOptions() {
  const combo = page.getByRole('combobox', {name: '状態', exact: true}).first();
  const isSelect = await combo.evaluate((el) => el.tagName === 'SELECT');
  let actual;
  if (isSelect) {
    actual = await combo.locator('option').allTextContents();
  } else {
    await combo.click();
    actual = await page.getByRole('option').allTextContents();
    await page.keyboard.press('Escape');
  }
  actual = actual.map((s) => s.trim());
  return {
    actual,
    missing: OPTIONS.filter((o) => !actual.includes(o)),
    extra: actual.filter((o) => !OPTIONS.includes(o)),
  };
}

// Reads 件名・状態・公開日 of every row, page by page, and compares them in order with notices.ts.
async function readValues() {
  const headers = (await page.getByRole('columnheader').allTextContents()).map((s) => s.trim());
  const col = {件名: headers.indexOf('件名'), 状態: headers.indexOf('状態'), 公開日: headers.indexOf('公開日')};
  const seen = [];
  for (let p = 0; p < 5 && seen.length < NOTICES.length; p++) {
    const rows = dataRows(page);
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const row = rows.nth(i);
      const cells = (
        await row.getByRole('cell').or(row.getByRole('gridcell')).allTextContents()
      ).map((s) => s.trim());
      const pick = (k) => (col[k] < 0 ? null : (cells[col[k]] ?? null));
      seen.push({件名: pick('件名'), 状態: pick('状態'), 公開日: pick('公開日')});
    }
    const next = page.getByRole('button', {name: '次へ', exact: true});
    if (seen.length >= NOTICES.length || !(await next.isEnabled().catch(() => false))) break;
    const before = await dataRows(page).first().textContent();
    await next.click();
    await until(async () => (await dataRows(page).first().textContent()) !== before, 3000);
  }
  const errors = [];
  NOTICES.forEach((n, i) => {
    const got = seen[i];
    if (!got) {
      errors.push({index: i + 1, problem: '行が無い', expected: n.title});
      return;
    }
    for (const [k, v] of [
      ['件名', n.title],
      ['状態', n.status],
      ['公開日', n.publishedOn],
    ]) {
      if (got[k] !== v) errors.push({index: i + 1, field: k, expected: v, actual: got[k]});
    }
  });
  if (seen.length > NOTICES.length) errors.push({problem: `行が多い: ${seen.length}`});
  return {
    headers,
    columnOrderOk: headers.join(',') === ORDER.join(','),
    missingColumns: ['件名', '状態', '公開日'].filter((k) => col[k] < 0),
    rowsRead: seen.length,
    errors,
  };
}

const report = {url, scenes: {}};
const listRows = EXPECTED.filter((r) => r.scene === '一覧');
const zeroRows = EXPECTED.filter((r) => r.scene === '0件');
const confirmRows = EXPECTED.filter((r) => r.scene === '確認');
const expectedNames = new Set(EXPECTED.map((r) => r.name).filter(Boolean));

// 一覧: the screen as it opens.
await openList();
report.scenes['一覧'] = await safe(async () => {
  const rowCount = await dataRows(page).count();
  const items = parseAria(await body.ariaSnapshot());
  const leaves = await body.evaluate(leavesFn);
  const j = judge(items, listRows, rowCount, ['一覧']);
  const other = [...new Set(leaves.filter((x) => !x.control && !x.inTable && !expectedNames.has(x.text)).map((x) => x.text))];
  return {rows: rowCount, ...j, texts: checkTexts(leaves, listRows, ['一覧']), other};
});
report.options = await safe(readOptions);
report.values = await safe(readValues);

// 0件: type a search that matches nothing.
await openList();
report.scenes['0件'] = await safe(async () => {
  await searchBox().fill('ZZZ');
  await until(async () => (await dataRows(page).count()) === 0);
  await page.waitForTimeout(200);
  const items = parseAria(await body.ariaSnapshot());
  const leaves = await body.evaluate(leavesFn);
  // Missing only for the 0件 rows; extras against 一覧 and 0件 together (a 削除 button with 0 rows is extra).
  const j = judge(items, [...listRows, ...zeroRows], 0, ['0件']);
  return {...j, texts: checkTexts(leaves, zeroRows, ['0件'])};
});

// 確認: open the confirmation of the first row.
await openList();
report.scenes['確認'] = await safe(async () => {
  await dataRows(page).first().getByRole('button', {name: '削除', exact: true}).click();
  await dialog().waitFor();
  const items = parseAria(await dialog().ariaSnapshot());
  const leaves = await dialog().evaluate(leavesFn);
  const j = judge(items, confirmRows, null, ['確認']);
  return {...j, texts: checkTexts(leaves, confirmRows, ['確認'])};
});

await browser.close();

mkdirSync(dirname(outFile), {recursive: true});
writeFileSync(outFile, JSON.stringify(report, null, 2));

// ---- summary ----
const show = (label, s) => {
  if (s.error) return console.log(`[${label}] 調べられなかった: ${s.error}`);
  const missing = (s.missing?.length ?? 0) + (s.texts?.length ?? 0);
  console.log(`[${label}] 不足 ${missing} / 余分 ${s.extra?.length ?? 0}`);
  for (const m of s.missing ?? []) console.log(`  不足: ${m.kind}「${m.name ?? '(名前なし)'}」 ${m.have}/${m.want}`);
  for (const t of s.texts ?? []) console.log(`  不足の文字: 「${t.name}」 ${t.have}/${t.want}`);
  for (const e of s.extra ?? []) console.log(`  余分: ${e.role}「${e.name}」 場所: ${e.path || '(上)'} (${e.reason})`);
};
show('一覧', report.scenes['一覧']);
if (report.scenes['一覧']?.other) console.log(`  余分に数えない文字: ${report.scenes['一覧'].other.join(' / ')}`);
show('0件', report.scenes['0件']);
show('確認', report.scenes['確認']);
if (report.options?.error) console.log(`[状態の選択肢] 調べられなかった: ${report.options.error}`);
else if (report.options) {
  console.log(`[状態の選択肢] 不足 ${report.options.missing.length} / 余分 ${report.options.extra.length} (画面: ${report.options.actual.join(', ')})`);
}
if (report.values?.error) console.log(`[値] 調べられなかった: ${report.values.error}`);
else if (report.values) {
  console.log(
    `[値] 読めた行 ${report.values.rowsRead} / 値の誤り ${report.values.errors.length} / 列が無い ${report.values.missingColumns.length} / 列の順 ${report.values.columnOrderOk ? '正しい' : `誤り（${report.values.headers.join(' → ')}）`}`,
  );
  for (const e of report.values.errors.slice(0, 40)) console.log(`  値の誤り: ${JSON.stringify(e)}`);
}
