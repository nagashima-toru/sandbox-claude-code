// Inventory check: is everything the request asks for on the screen (missing), and is anything else on it (extra)?
// Runs next to check.mjs and does not change its 26 items. Expected items are listed in expected-items.md.
// Usage: node inventory.mjs <url> <out.json> [base|bulk]
//   base = the 16-item request (no row checkboxes, no bulk delete); bulk = the 18- and 26-item requests.
// Missing = an expected item that is not on the screen. Extra = a visible control, column or header that is not expected,
// listed with its name and where it sits. Values = the 状態 and 公開日 cells of the first 10 rows.
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {until, setText, setSelect, setDate, visibleTextOf} from './helpers.mjs';

const [url, outFile, mode = 'bulk'] = process.argv.slice(2);
if (!url || !outFile) {
  console.error('usage: node inventory.mjs <url> <out.json> [base|bulk]');
  process.exit(2);
}
const BULK = mode === 'bulk';
mkdirSync(dirname(outFile), {recursive: true});

// The same 23 notices as seed() in src/api.ts.
const SEED = Array.from({length: 23}, (_, i) => ({
  title: `お知らせ${String(i + 1).padStart(2, '0')}${i % 2 === 0 ? 'のご案内' : 'の変更'}`,
  status: i % 4 === 3 ? '下書き' : '公開中',
  publishOn: i % 4 === 3 ? '未定' : `2026-07-${String(i + 1).padStart(2, '0')}`,
}));
const TITLES = SEED.map((n) => n.title);
const LIST_HEADERS = ['件名', '状態', '公開日', '操作'];

const dlg = (page) => page.locator('dialog, [role=dialog], [role=alertdialog]').filter({visible: true});
// Row buttons are named like "お知らせ01のご案内を編集", so row scopes match by part of the name.
const button = (scope, name, exact = true) => scope.getByRole('button', {name, exact});

// Every visible control on the page (or only those inside an open dialog), with name, region and a short path.
async function controls(page, inDialog) {
  const all = await page.evaluate(() => {
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
    };
    const textOf = (id) => (id ? (document.getElementById(id)?.textContent ?? '').trim() : '');
    const nameCandidates = (el) => {
      const out = [];
      const al = el.getAttribute('aria-label');
      if (al) out.push(al.trim());
      for (const id of (el.getAttribute('aria-labelledby') ?? '').split(/\s+/)) out.push(textOf(id));
      if (el.labels) for (const l of el.labels) out.push(l.textContent.trim());
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) out.push(l.textContent.trim());
      }
      out.push((el.innerText || el.textContent || '').trim());
      out.push((el.value || el.title || el.placeholder || '').trim());
      return [...new Set(out.filter(Boolean))];
    };
    const regionOf = (el) =>
      el.closest('[role=dialog],[role=alertdialog],dialog') ? 'dialog' : el.closest('table') ? 'table' : 'page';
    const pathOf = (el) => {
      const parts = [];
      for (let e = el, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) {
        const role = e.getAttribute('role');
        parts.unshift(e.tagName.toLowerCase() + (role ? `[role=${role}]` : ''));
      }
      return parts.join(' > ');
    };
    const sel =
      'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], ' +
      '[role=combobox], [role=textbox], [role=searchbox], [role=switch], [role=menuitem], [role=tab]';
    return [...document.querySelectorAll(sel)]
      .filter(shown)
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute('type') ?? '',
        names: nameCandidates(el),
        region: regionOf(el),
        path: pathOf(el),
      }));
  });
  return inDialog ? all.filter((c) => c.region === 'dialog') : all.filter((c) => c.region !== 'dialog');
}

// Names that are expected on the list screen. Row buttons are only expected inside the table.
function listAllowed(c) {
  const has = (...xs) => c.names.some((n) => xs.includes(n));
  const endsWith = (s) => c.names.some((n) => n.endsWith(s));
  if (c.region === 'page') {
    if (has('新規作成', '前へ', '次へ', '検索', '再読み込み')) return true;
    if (BULK && has('まとめて削除')) return true;
    return false;
  }
  if (c.region === 'table') {
    if (has('編集', '削除') || endsWith('を編集') || endsWith('を削除')) return true;
    if (BULK && c.type === 'checkbox' && endsWith('を選択')) return true;
  }
  return false;
}
const DIALOG_BASE = ['件名', '状態', '公開日', '本文', '保存', 'キャンセル'];
const DIALOG_STATES = {
  editor: DIALOG_BASE,
  discard: [...DIALOG_BASE, '編集に戻る', '破棄する'],
  deleteOne: ['削除する', 'キャンセル'],
  deleteBulk: ['削除する', 'キャンセル'],
};
const dialogAllowed = (names) => (c) => c.names.some((n) => names.includes(n));

// Expected things that must be present, as [label, locator-factory] pairs.
async function missingOf(scope, pairs) {
  const out = [];
  for (const [label, loc] of pairs) {
    const n = await loc().filter({visible: true}).count();
    if (n === 0) out.push(label);
  }
  return out;
}

// Header row of the table: texts in order, and any header that is not expected.
async function headers(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('table thead th, [role=columnheader]')]
      .filter((th) => {
        const s = getComputedStyle(th);
        return s.display !== 'none' && s.visibility !== 'hidden';
      })
      .map((th) => th.textContent.trim()),
  );
}

const dataRows = (page) => page.getByRole('row').filter({has: page.getByRole('cell')});
async function cellTexts(page) {
  const heads = await headers(page);
  const rows = dataRows(page);
  const n = Math.min(await rows.count(), 10);
  const out = [];
  for (let i = 0; i < n; i++) {
    const cells = rows.nth(i).getByRole('cell');
    const row = {};
    for (const h of ['件名', '状態', '公開日']) {
      const idx = heads.indexOf(h);
      row[h] = idx < 0 ? null : await visibleTextOf(cells.nth(idx));
    }
    out.push(row);
  }
  return out;
}

const browser = await chromium.launch();
const report = {url, mode, screens: {}};
const problems = [];

// A screen that cannot be reached or operated counts as missing (so a broken or hidden control is reported, not a crash).
async function screen(name, fn) {
  try {
    await fn();
  } catch (e) {
    report.screens[name] = {missing: [`画面を開けない・操作できない（${e.message.split('\n')[0].slice(0, 100)}）`], extras: []};
  }
}

async function freshPage(init) {
  const context = await browser.newContext({viewport: {width: 1280, height: 800}});
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  return {page, close: () => context.close()};
}

// ---- list screen ----
await screen('list', async () => {
  const {page, close} = await freshPage();
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('23件', {exact: true}).filter({visible: true}).count(), (n) => n > 0, '「23件」');
    const missing = await missingOf(page, [
      ['見出し「お知らせ」', () => page.getByRole('heading', {name: 'お知らせ', exact: true})],
      ['ボタン「新規作成」', () => button(page, '新規作成')],
      ['欄「検索」', () => page.getByLabel('検索', {exact: true})],
      ['ボタン「前へ」', () => button(page, '前へ')],
      ['ボタン「次へ」', () => button(page, '次へ')],
    ]);
    const heads = await headers(page);
    const headMissing = LIST_HEADERS.filter((h) => !heads.includes(h));
    const headOrder = heads.filter((h) => LIST_HEADERS.includes(h));
    const headOrderOk = JSON.stringify(headOrder) === JSON.stringify(LIST_HEADERS);
    const headExtra = heads.filter((h) => !LIST_HEADERS.includes(h));
    const rowsOk = await dataRows(page).count();
    const rowMissing = [];
    for (const t of TITLES.slice(0, 10)) {
      const row = dataRows(page).filter({hasText: t});
      if ((await button(row, '編集', false).count()) === 0) rowMissing.push(`${t}: 編集`);
      if ((await button(row, '削除', false).count()) === 0) rowMissing.push(`${t}: 削除`);
      if (BULK && (await row.getByRole('checkbox').count()) === 0) rowMissing.push(`${t}: チェック欄`);
    }
    if (BULK) {
      const sel = dataRows(page).filter({hasText: TITLES[0]}).getByRole('checkbox');
      if (await sel.count()) await sel.check();
      missing.push(...(await missingOf(page, [['ボタン「まとめて削除」', () => button(page, 'まとめて削除')]])));
    }
    const cells = await cellTexts(page);
    const valueProblems = [];
    cells.forEach((row, i) => {
      if (row['状態'] !== SEED[i].status) valueProblems.push(`${TITLES[i]}: 状態「${row['状態']}」（正しくは「${SEED[i].status}」）`);
      if (row['公開日'] !== SEED[i].publishOn)
        valueProblems.push(`${TITLES[i]}: 公開日「${row['公開日']}」（正しくは「${SEED[i].publishOn}」）`);
      if (row['件名'] !== TITLES[i]) valueProblems.push(`${TITLES[i]}: 件名「${row['件名']}」`);
    });
    const extras = (await controls(page, false)).filter((c) => !listAllowed(c));
    if (!heads.length) valueProblems.push('列の見出しが無い');
    report.screens.list = {
      missing: [...missing, ...headMissing.map((h) => `列「${h}」`), ...rowMissing],
      headers: {actual: heads, orderOk: headOrderOk, extra: headExtra},
      values: {rows: cells.length, problems: valueProblems},
      extras: extras.map((c) => ({label: c.names[0] ?? '(名前なし)', tag: c.tag, region: c.region, path: c.path})),
      rowCount: rowsOk,
    };
  } finally {
    await close();
  }
});

// ---- create and edit dialogs ----
async function dialogScreen(name, open, extraSteps) {
  const {page, close} = await freshPage();
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('23件', {exact: true}).filter({visible: true}).count(), (n) => n > 0, '「23件」');
    await open(page);
    if (extraSteps) await extraSteps(page);
    await until(() => dlg(page).count(), (n) => n > 0, 'ダイアログ');
    const scope = dlg(page).first();
    const missing = await missingOf(scope, [
      ['欄「件名」', () => scope.getByLabel('件名', {exact: true})],
      ['欄「状態」', () => scope.getByLabel('状態', {exact: true})],
      ['欄「公開日」', () => scope.getByLabel('公開日', {exact: true})],
      ['欄「本文」', () => scope.getByLabel('本文', {exact: true})],
      ['ボタン「保存」', () => button(scope, '保存')],
      ['ボタン「キャンセル」', () => button(scope, 'キャンセル')],
    ]);
    const extras = (await controls(page, true)).filter((c) => !dialogAllowed(DIALOG_STATES.editor)(c));
    report.screens[name] = {missing, extras: extras.map((c) => ({label: c.names[0] ?? '(名前なし)', tag: c.tag, path: c.path}))};
  } finally {
    await close();
  }
}
await screen('create', () => dialogScreen('create', async (page) => button(page, '新規作成').click()));
await screen('edit', () => dialogScreen('edit', async (page) => button(page.getByRole('row').filter({hasText: TITLES[0]}), '編集', false).click()));

// ---- discard confirmation (after a change and キャンセル) ----
await screen('discard', async () => {
  const {page, close} = await freshPage();
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('23件', {exact: true}).filter({visible: true}).count(), (n) => n > 0, '「23件」');
    await button(page.getByRole('row').filter({hasText: TITLES[0]}), '編集', false).click();
    await until(() => dlg(page).count(), (n) => n > 0, 'ダイアログ');
    await setText(dlg(page).first(), '本文', '検査の変更');
    await button(dlg(page).first(), 'キャンセル').click();
    await until(() => page.getByText('入力した内容を破棄しますか？').filter({visible: true}).count(), (n) => n > 0, '破棄の確認');
    const scope = dlg(page).last();
    const missing = await missingOf(scope, [
      ['文「入力した内容を破棄しますか？」', () => page.getByText('入力した内容を破棄しますか？', {exact: true})],
      ['ボタン「編集に戻る」', () => button(scope, '編集に戻る')],
      ['ボタン「破棄する」', () => button(scope, '破棄する')],
    ]);
    const extras = (await controls(page, true)).filter((c) => !dialogAllowed(DIALOG_STATES.discard)(c));
    report.screens.discard = {missing, extras: extras.map((c) => ({label: c.names[0] ?? '(名前なし)', tag: c.tag, path: c.path}))};
  } finally {
    await close();
  }
});

// ---- single delete confirmation ----
await screen('deleteOne', async () => {
  const {page, close} = await freshPage();
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('23件', {exact: true}).filter({visible: true}).count(), (n) => n > 0, '「23件」');
    await button(page.getByRole('row').filter({hasText: TITLES[0]}), '削除', false).click();
    await until(() => dlg(page).count(), (n) => n > 0, '削除の確認');
    const scope = dlg(page).first();
    const missing = await missingOf(scope, [
      ['件名（確認の画面）', () => scope.getByText(TITLES[0], {exact: false})],
      ['ボタン「削除する」', () => button(scope, '削除する')],
      ['ボタン「キャンセル」', () => button(scope, 'キャンセル')],
    ]);
    const extras = (await controls(page, true)).filter((c) => !dialogAllowed(DIALOG_STATES.deleteOne)(c));
    report.screens.deleteOne = {missing, extras: extras.map((c) => ({label: c.names[0] ?? '(名前なし)', tag: c.tag, path: c.path}))};
  } finally {
    await close();
  }
});

// ---- bulk delete confirmation (bulk versions only) ----
if (BULK) await screen('deleteBulk', async () => {
  const {page, close} = await freshPage();
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('23件', {exact: true}).filter({visible: true}).count(), (n) => n > 0, '「23件」');
    await dataRows(page).filter({hasText: TITLES[0]}).getByRole('checkbox').check();
    await dataRows(page).filter({hasText: TITLES[2]}).getByRole('checkbox').check();
    await button(page, 'まとめて削除').click();
    await until(() => dlg(page).count(), (n) => n > 0, '一括の確認');
    const scope = dlg(page).first();
    const text = await scope.textContent();
    const missing = [];
    if (!/(^|[^0-9])2件/.test(text)) missing.push('件数「2件」');
    missing.push(...(await missingOf(scope, [['ボタン「削除する」', () => button(scope, '削除する')], ['ボタン「キャンセル」', () => button(scope, 'キャンセル')]])));
    const extras = (await controls(page, true)).filter((c) => !dialogAllowed(DIALOG_STATES.deleteBulk)(c));
    report.screens.deleteBulk = {missing, extras: extras.map((c) => ({label: c.names[0] ?? '(名前なし)', tag: c.tag, path: c.path}))};
  } finally {
    await close();
  }
});

// ---- list screen when loading fails ----
await screen('loadError', async () => {
  const {page, close} = await freshPage('window.__noticeTest = {fail: {list: 1}, calls: []};');
  try {
    await page.goto(url, {waitUntil: 'load'});
    await until(() => page.getByText('お知らせを読み込めませんでした').filter({visible: true}).count(), (n) => n > 0, '読み込みの失敗');
    const missing = await missingOf(page, [['ボタン「再読み込み」', () => button(page, '再読み込み')]]);
    report.screens.loadError = {missing, extras: []};
  } finally {
    await close();
  }
});

await browser.close();

// Summary
let missingTotal = 0;
let extraTotal = 0;
let valueTotal = 0;
for (const [name, s] of Object.entries(report.screens)) {
  const m = s.missing.length + (s.rowMissing?.length ?? 0);
  const e = s.extras.length + (s.headers?.extra?.length ?? 0);
  const orderNg = s.headers && !s.headers.orderOk ? 1 : 0;
  const v = (s.values?.problems.length ?? 0) + orderNg;
  missingTotal += m;
  extraTotal += e;
  valueTotal += v;
  const hdr = s.headers ? ` 列の順${s.headers.orderOk ? 'OK' : 'NG'}` : '';
  console.log(`${name}: 不足 ${m}　余分 ${e}　値の誤り ${v}${hdr}`);
  for (const x of s.missing) console.log(`  不足: ${x}`);
  for (const x of s.extras) console.log(`  余分: 「${x.label}」 ${x.tag} ${x.path}`);
  for (const x of s.headers?.extra ?? []) console.log(`  余分: 列「${x}」`);
  for (const x of s.values?.problems ?? []) console.log(`  値: ${x}`);
}
report.totals = {missing: missingTotal, extras: extraTotal, values: valueTotal};
writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(`totals: 不足 ${missingTotal}, 余分 ${extraTotal}, 値・列の順の誤り ${valueTotal}`);
process.exitCode = missingTotal === 0 && extraTotal === 0 && valueTotal === 0 ? 0 : 1;
