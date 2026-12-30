// Checks the notice-list screen built from the spec in prompt.md (issue #357).
// Finds controls by role and accessible name where it can; the count and the empty message are found by text.
// Usage: node check.mjs <url> [outDir]   (run from a folder that has `playwright` installed)
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [url, outDir = './out'] = process.argv.slice(2);
if (!url) {
  console.error('usage: node check.mjs <url> [outDir]');
  process.exit(2);
}
mkdirSync(outDir, {recursive: true});

// Same 23 fictitious notices as src/notices.ts, in the same order: [件名, 状態].
const NOTICES = [
  ['夏季休業のお知らせ', '公開中'], ['システムメンテナンスのご案内（7月）', '公開中'], ['新機能「お気に入り」を追加しました', '公開中'],
  ['利用規約改定について', '公開中'], ['夏のキャンペーン開始', '下書き'], ['営業時間変更のお知らせ', '公開中'],
  ['メンテナンス作業に伴う一時停止', '公開中'], ['採用情報の更新', '下書き'], ['年末年始の休業日について', '下書き'],
  ['決済方法の追加', '公開中'], ['パスワード強化のお願い', '公開中'], ['新店舗オープンのご案内', '公開中'],
  ['プライバシーポリシー更新', '公開中'], ['春のメンテナンス結果報告', '公開中'], ['配送遅延に関するお詫び', '公開中'],
  ['会員特典の見直し', '下書き'], ['アプリ版の提供開始', '公開中'], ['問い合わせ窓口の移転', '公開中'],
  ['冬季キャンペーン終了', '公開中'], ['新しい支払いプランのご案内', '下書き'], ['災害時の対応について', '公開中'],
  ['ポイント還元率の変更', '下書き'], ['創立記念日のごあいさつ', '下書き'],
];
const PAGE_SIZE = 10;
const TITLES = NOTICES.map(([t]) => t);
const PUBLISHED = NOTICES.filter(([, s]) => s === '公開中').map(([t]) => t);
const hasNo = (titles) => titles.filter((t) => t.includes('の'));
const SEARCH_HIT = hasNo(TITLES); // search "の" over all notices
const SEARCH_HIT_PUBLISHED = hasNo(PUBLISHED); // "の" + 状態 公開中
const NO_HIT = 'ZZZ';
const NO_HIT_MESSAGE = '該当するお知らせはありません';
const DELETE_TARGET = TITLES[0];

const browser = await chromium.launch();
const context = await browser.newContext({viewport: {width: 1280, height: 800}});
const page = await context.newPage();
page.setDefaultTimeout(4000);

const results = [];

const eq = (actual, expected, what) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
};
const ok = (cond, what) => {
  if (!cond) throw new Error(what);
};

// Poll until fn() returns the expected value (UI updates are asynchronous).
async function settle(fn, expected, what, ms = 4000) {
  const start = Date.now();
  let last;
  do {
    last = await fn().catch((e) => `error: ${e.message.split('\n')[0]}`);
    if (JSON.stringify(last) === JSON.stringify(expected)) return last;
    await page.waitForTimeout(100);
  } while (Date.now() - start < ms);
  eq(last, expected, what);
}

const countText = async () =>
  (await page.getByText(/^\s*\d+\s*件\s*$/).first().textContent()).trim();

const dataRows = () =>
  page.getByRole('row').filter({hasNot: page.getByRole('columnheader')});

async function rows() {
  const all = dataRows();
  const n = await all.count();
  const out = [];
  for (let i = 0; i < n; i++) {
    const cells = all.nth(i).getByRole('cell').or(all.nth(i).getByRole('gridcell'));
    out.push({title: (await cells.nth(0).textContent()).trim(), status: (await cells.nth(1).textContent()).trim()});
  }
  return out;
}
const rowTitles = async () => (await rows()).map((r) => r.title);

const search = () =>
  page.getByRole('searchbox', {name: '検索', exact: true}).or(page.getByRole('textbox', {name: '検索', exact: true}));

async function selectStatus(label) {
  const control = page.getByRole('combobox', {name: '状態', exact: true}).or(page.getByLabel('状態', {exact: true}));
  const tag = await control.first().evaluate((el) => el.tagName);
  if (tag === 'SELECT') {
    await control.first().selectOption({label});
  } else {
    await control.first().click();
    await page.getByRole('option', {name: label, exact: true}).click();
  }
}

const rowFor = (title) => dataRows().filter({hasText: title});
const dialog = () => page.getByRole('dialog').or(page.getByRole('alertdialog'));

async function fresh() {
  await page.goto(url, {waitUntil: 'load'});
  await page.getByRole('table').first().waitFor();
}

async function step(id, name, fn) {
  try {
    const detail = (await fn()) ?? '';
    results.push({id, name, pass: true, detail});
  } catch (e) {
    const screenshot = join(outDir, `fail-${id}.png`);
    await page.screenshot({path: screenshot, fullPage: true}).catch(() => {});
    results.push({id, name, pass: false, detail: e.message.split('\n')[0], screenshot});
  }
  const r = results[results.length - 1];
  console.log(`${r.pass ? 'PASS' : 'FAIL'} ${id}. ${name}${r.pass ? '' : ` — ${r.detail}`}`);
}

await step(1, '最初に「23件」と10行が出る', async () => {
  await fresh();
  await settle(countText, '23件', '件数');
  eq((await rows()).length, PAGE_SIZE, '行数');
  await page.screenshot({path: join(outDir, 'overview-desktop.png')});
});

await step(2, '「次へ」で次の10件に移る', async () => {
  await fresh();
  await page.getByRole('button', {name: '次へ', exact: true}).click();
  await settle(rowTitles, TITLES.slice(10, 20), '2ページ目の件名');
});

await step(3, '「検索」で絞り込める', async () => {
  await fresh();
  await search().fill('の');
  await settle(countText, `${SEARCH_HIT.length}件`, '件数');
  await settle(rowTitles, SEARCH_HIT.slice(0, PAGE_SIZE), '絞り込み後の件名');
});

await step(4, '「状態」と「検索」が同時に効き、1ページ目に戻る', async () => {
  await fresh();
  await page.getByRole('button', {name: '次へ', exact: true}).click();
  await selectStatus('公開中');
  await settle(countText, `${PUBLISHED.length}件`, '状態だけの件数');
  await settle(rowTitles, PUBLISHED.slice(0, PAGE_SIZE), '状態の絞り込み後（1ページ目）');
  await page.getByRole('button', {name: '次へ', exact: true}).click(); // 16件なので2ページ目がある
  await search().fill('の');
  await settle(countText, `${SEARCH_HIT_PUBLISHED.length}件`, '両方の件数');
  await settle(rowTitles, SEARCH_HIT_PUBLISHED.slice(0, PAGE_SIZE), '検索後の件名（1ページ目）');
  await settle(async () => (await rows()).every((r) => r.status === '公開中'), true, '状態の列');
});

await step(5, '合うものが無いとき「該当するお知らせはありません」と出る', async () => {
  await fresh();
  await search().fill(NO_HIT);
  // Some apps also put the text in a 1px visually hidden live region, so count only boxes that are really shown.
  await settle(
    () =>
      page.getByText(NO_HIT_MESSAGE, {exact: true}).evaluateAll((els) =>
        els.filter((e) => {
          const r = e.getBoundingClientRect();
          const s = getComputedStyle(e);
          return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none';
        }).length > 0,
      ),
    true,
    '該当メッセージが見えている',
  );
});

await step(6, '「削除」の確認に件名が出て、「キャンセル」と Esc では消えない', async () => {
  await fresh();
  await rowFor(DELETE_TARGET).getByRole('button', {name: '削除', exact: true}).click();
  await dialog().first().waitFor();
  ok((await dialog().first().textContent()).includes(DELETE_TARGET), '確認画面に件名が出ていない');
  await dialog().getByRole('button', {name: 'キャンセル', exact: true}).click();
  await dialog().first().waitFor({state: 'hidden'});
  await settle(countText, '23件', 'キャンセル後の件数');
  ok((await rowTitles()).includes(DELETE_TARGET), 'キャンセル後に件名が消えた');

  await rowFor(DELETE_TARGET).getByRole('button', {name: '削除', exact: true}).click();
  await dialog().first().waitFor();
  await page.keyboard.press('Escape');
  await dialog().first().waitFor({state: 'hidden'});
  await settle(countText, '23件', 'Esc後の件数');
  ok((await rowTitles()).includes(DELETE_TARGET), 'Esc後に件名が消えた');
});

await step(7, '「削除する」でその1件だけ消え、「22件」になる', async () => {
  await fresh();
  await rowFor(DELETE_TARGET).getByRole('button', {name: '削除', exact: true}).click();
  await dialog().first().waitFor();
  await dialog().getByRole('button', {name: '削除する', exact: true}).click();
  await settle(countText, '22件', '削除後の件数');
  await settle(rowTitles, TITLES.filter((t) => t !== DELETE_TARGET).slice(0, PAGE_SIZE), '削除後の件名');
});

await step(8, '幅390pxで、ページ全体が横にはみ出さない', async () => {
  await fresh();
  await page.setViewportSize({width: 390, height: 844});
  const widths = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
  }));
  ok(widths.scrollWidth <= widths.innerWidth, `横幅 ${widths.innerWidth}px に対して ${widths.scrollWidth}px はみ出し`);
  return `${widths.innerWidth}px / ${widths.scrollWidth}px`;
});

await browser.close();

const passed = results.filter((r) => r.pass).length;
writeFileSync(join(outDir, 'results.json'), JSON.stringify({url, passed, total: results.length, results}, null, 2));
console.log(`passed ${passed}/${results.length}`);
process.exitCode = passed === results.length ? 0 : 1;
