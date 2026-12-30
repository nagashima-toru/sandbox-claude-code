// Checks the notice-admin screen against the 26 items of Issue #359 (A1-A20, B1-B6).
// Each item opens a fresh browser context, so one failure does not affect the others.
// Finds controls by role and name (name = contains), counts only visible text,
// and reads the test hook window.__noticeTest (set up by src/api.ts) for failures and save calls.
// Usage: node check.mjs <url> [outDir]   (run from a folder that has `playwright` and `@axe-core/playwright` installed)
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {sameDate, sleep, until, setText, setSelect, setDate, valueOf, visibleTextOf} from './helpers.mjs';

const [url, outDir = './out'] = process.argv.slice(2);
if (!url) {
  console.error('usage: node check.mjs <url> [outDir]');
  process.exit(2);
}
mkdirSync(outDir, {recursive: true});

// The same 23 notices as seed() in src/api.ts, in the same order.
const SEED = Array.from({length: 23}, (_, i) => ({
  title: `お知らせ${String(i + 1).padStart(2, '0')}${i % 2 === 0 ? 'のご案内' : 'の変更'}`,
  status: i % 4 === 3 ? '下書き' : '公開中',
}));
const TITLES = SEED.map((n) => n.title);
const PAGE_SIZE = 10;
const ITEMS_WITH_GO = TITLES.filter((t) => t.includes('ご案内')); // 12 items

const equalTo = (fn, expected, what) =>
  until(fn, (v) => JSON.stringify(v) === JSON.stringify(expected), `${what}（期待: ${JSON.stringify(expected)}）`);
const ok = (cond, what) => {
  if (!cond) throw new Error(what);
};

// Counts elements whose own text is exactly `text` and that are really shown (not 1px visually-hidden copies).
// Is the element really seen? Not hidden, not transparent, and not clipped away by an ancestor (overflow hidden/scroll).
// The same rule is inlined in shownContaining below, because it runs inside the page.
function visibleCount(page, text) {
  return page.evaluate((t) => {
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const as = getComputedStyle(a);
        if (as.display === 'none' || Number(as.opacity) === 0) return false;
        if (as.overflow !== 'visible') {
          const ar = a.getBoundingClientRect();
          const ix = Math.min(r.right, ar.right) - Math.max(r.left, ar.left);
          const iy = Math.min(r.bottom, ar.bottom) - Math.max(r.top, ar.top);
          if (ix <= 0 || iy <= 0) return false;
        }
      }
      return true;
    };
    return [...document.body.querySelectorAll('*')]
      .filter((el) => {
        if (el.closest('style, script')) return false;
        const own = (el.textContent ?? '').trim();
        return own === t && ![...el.children].some((c) => (c.textContent ?? '').trim() === t);
      })
      .filter(shown).length;
  }, text);
}
const shownText = (page, text) => until(() => visibleCount(page, text), (n) => n > 0, `「${text}」が見えない`);
// Waits until a visible element's own text contains `text`.
const shownContaining = (page, text) =>
  until(
    () =>
      page.evaluate((t) => {
        const shown = (el) => {
          const r = el.getBoundingClientRect();
          if (r.width <= 4 || r.height <= 4) return false;
          const s = getComputedStyle(el);
          if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
          for (let a = el.parentElement; a; a = a.parentElement) {
            const as = getComputedStyle(a);
            if (as.display === 'none' || Number(as.opacity) === 0) return false;
            if (as.overflow !== 'visible') {
              const ar = a.getBoundingClientRect();
              const ix = Math.min(r.right, ar.right) - Math.max(r.left, ar.left);
              const iy = Math.min(r.bottom, ar.bottom) - Math.max(r.top, ar.top);
              if (ix <= 0 || iy <= 0) return false;
            }
          }
          return true;
        };
        return [...document.body.querySelectorAll('*')]
          .filter((el) => !el.closest('style, script') && (el.textContent ?? '').includes(t))
          .filter((el) => ![...el.children].some((c) => (c.textContent ?? '').includes(t)))
          .filter(shown).length;
      }, text),
    (n) => n > 0,
    `「${text}」を含む文が見えない`,
  );

const dlg = (page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const dialogCount = (page) => dlg(page).count();
const waitDialogOpen = (page) => until(() => dialogCount(page), (n) => n > 0, 'ダイアログが開かない');
const waitDialogClosed = (page) => until(() => dialogCount(page), (n) => n === 0, 'ダイアログが閉じない');

const dataRows = (page) => page.getByRole('row').filter({has: page.getByRole('cell').or(page.getByRole('gridcell'))});
const rowFor = (page, title) => dataRows(page).filter({hasText: title});
// The 件名 (title) of each shown row: the cell under the 件名 header, so an extra column (a checkbox) does not shift it.
async function rowTitles(page) {
  const headers = page.getByRole('columnheader');
  let col = -1;
  for (let h = 0; h < (await headers.count()); h++) {
    if ((await visibleTextOf(headers.nth(h))) === '件名') col = h;
  }
  if (col < 0) throw new Error('件名の列の見出しが見つからない');
  const rows = dataRows(page);
  const n = await rows.count();
  const out = [];
  for (let i = 0; i < n; i++) {
    const cells = rows.nth(i).getByRole('cell').or(rows.nth(i).getByRole('gridcell'));
    out.push(await visibleTextOf(cells.nth(col)));
  }
  return out;
}
const searchBox = (page) => page.getByRole('searchbox', {name: '検索'}).or(page.getByRole('textbox', {name: '検索'}));
const button = (scope, name) => scope.getByRole('button', {name});
const hookCalls = (page) => page.evaluate(() => window.__noticeTest?.calls ?? []);
const saveCalls = async (page) => (await hookCalls(page)).filter((c) => c === 'save').length;
// Makes the next `times` calls of `action` fail.
const setFail = (page, action, times = 1) =>
  page.evaluate(
    ({a, n}) => {
      window.__noticeTest.fail[a] = n;
    },
    {a: action, n: times},
  );

async function go(page, width = 1280) {
  await page.setViewportSize({width, height: 800});
  await page.goto(url, {waitUntil: 'load'});
}
async function waitList(page) {
  await shownText(page, `${TITLES.length}件`);
}
async function openCreate(page) {
  await button(page, '新規作成').click();
  await waitDialogOpen(page);
}
async function openEdit(page, title) {
  await button(rowFor(page, title), '編集').click();
  await waitDialogOpen(page);
}
// Waits until the CSS animations and transitions on the page have finished.
const settleAnimations = (page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
const clickSave = (page) => button(dlg(page), '保存').click();
// Deletes the first row shown (confirming with 削除する) and returns its title.
async function deleteFirstOnPage(page) {
  const before = await rowTitles(page);
  await button(dataRows(page).first(), '削除').click();
  await waitDialogOpen(page);
  await button(dlg(page), '削除する').click();
  await waitDialogClosed(page);
  return before[0];
}

const browser = await chromium.launch();
const results = [];

// Runs one item in a fresh context; `init` is an optional script run before the page's own scripts.
async function step(id, name, fn, init) {
  const context = await browser.newContext({viewport: {width: 1280, height: 800}});
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  try {
    await fn(page);
    results.push({id, name, pass: true, detail: ''});
  } catch (e) {
    const screenshot = join(outDir, `fail-${id}.png`);
    await page.screenshot({path: screenshot, fullPage: true}).catch(() => {});
    results.push({id, name, pass: false, detail: e.message.split('\n')[0], screenshot});
  } finally {
    await context.close();
  }
  const r = results[results.length - 1];
  console.log(`${r.pass ? 'PASS' : 'FAIL'} ${id}. ${name}${r.pass ? '' : ` — ${r.detail}`}`);
}

// ---- A: items written in the request ----

await step('A1', '読み込み後に「23件」と10行が出て、「次へ」で次の10件に移る', async (page) => {
  await go(page);
  await waitList(page);
  await equalTo(() => rowTitles(page), TITLES.slice(0, PAGE_SIZE), '1ページ目の件名');
  await button(page, '次へ').click();
  await equalTo(() => rowTitles(page), TITLES.slice(PAGE_SIZE, 2 * PAGE_SIZE), '2ページ目の件名');
});

await step('A2', '空のまま保存すると、件名・公開日・本文に決めた文が出て、保存されない', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await clickSave(page);
  for (const m of ['件名を入力してください', '公開日を入力してください', '本文を入力してください']) {
    await shownText(page, m);
  }
  ok((await saveCalls(page)) === 0, '空の入力で保存の呼び出しがあった');
  await waitDialogOpen(page);
});

await step('A3', '「下書き」なら公開日が空でも保存でき、「公開中」なら保存できない', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', 'A3 下書きの案内');
  await setText(dlg(page), '本文', 'A3 本文');
  await clickSave(page);
  await waitDialogClosed(page);
  await shownText(page, '24件');

  await openCreate(page); // 状態は最初「公開中」
  await setText(dlg(page), '件名', 'A3 公開中の案内');
  await setText(dlg(page), '本文', 'A3 本文');
  await clickSave(page);
  await shownText(page, '公開日を入力してください');
  ok((await saveCalls(page)) === 1, '公開日が空の公開中で保存の呼び出しがあった');
});

await step('A4', '件名は40文字なら保存でき、41文字なら決めた文が出て保存されない', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', 'あ'.repeat(40));
  await setText(dlg(page), '本文', 'A4 本文');
  await clickSave(page);
  await waitDialogClosed(page);
  await shownText(page, '24件');

  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', 'い'.repeat(41));
  await setText(dlg(page), '本文', 'A4 本文');
  await clickSave(page);
  await shownText(page, '件名は40文字以内で入力してください');
  ok((await saveCalls(page)) === 1, '41文字の件名で保存の呼び出しがあった');
});

await step('A5', '同じ件名があると、件名の欄に決めた文が出る', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', TITLES[0]);
  await setText(dlg(page), '本文', 'A5 本文');
  await clickSave(page);
  await shownText(page, '同じ件名のお知らせがあります');
  await waitDialogOpen(page);
});

await step('A6', '保存に失敗すると決めた文が出て、もう一度押すと保存できる', async (page) => {
  await go(page);
  await waitList(page);
  await setFail(page, 'save');
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', 'A6 通信失敗の案内');
  await setText(dlg(page), '本文', 'A6 本文');
  await clickSave(page);
  await shownText(page, '保存できませんでした');
  await waitDialogOpen(page);
  await clickSave(page);
  await waitDialogClosed(page);
  await shownText(page, '24件');
  ok((await saveCalls(page)) === 2, `保存の呼び出しは2回のはずが ${await saveCalls(page)} 回`);
});

await step('A7', '検索して2ページ目で編集しても、保存した後に検索の言葉とページが残る', async (page) => {
  await go(page);
  await waitList(page);
  await searchBox(page).fill('ご案内');
  await shownText(page, `${ITEMS_WITH_GO.length}件`);
  await equalTo(() => rowTitles(page), ITEMS_WITH_GO.slice(0, PAGE_SIZE), '検索後の1ページ目');
  await button(page, '次へ').click();
  const second = ITEMS_WITH_GO.slice(PAGE_SIZE);
  await equalTo(() => rowTitles(page), second, '2ページ目の件名');
  await openEdit(page, second[0]);
  await setText(dlg(page), '本文', 'A7 変更後の本文');
  await clickSave(page);
  await waitDialogClosed(page);
  await equalTo(() => searchBox(page).inputValue(), 'ご案内', '検索の言葉');
  await shownText(page, `${ITEMS_WITH_GO.length}件`);
  await equalTo(() => rowTitles(page), second, '保存後の2ページ目');
});

await step('A8', '入力の途中で Esc を押すと、破棄してよいかを聞く。何も変えていなければ聞かずに閉じる', async (page) => {
  await go(page);
  await waitList(page);
  await openEdit(page, TITLES[0]);
  await page.keyboard.press('Escape');
  await waitDialogClosed(page);
  await equalTo(() => visibleCount(page, '入力した内容を破棄しますか？'), 0, '変更なしで破棄の確認が出た');

  await openEdit(page, TITLES[0]);
  await setText(dlg(page), '本文', 'A8 変更した本文');
  await page.keyboard.press('Escape');
  await shownText(page, '入力した内容を破棄しますか？');
  await button(page, '編集に戻る').click();
  await equalTo(() => dlg(page).getByLabel('本文').inputValue(), 'A8 変更した本文', '「編集に戻る」後の本文');
  await page.keyboard.press('Escape');
  await shownText(page, '入力した内容を破棄しますか？');
  await button(page, '破棄する').click();
  await waitDialogClosed(page);
  ok((await saveCalls(page)) === 0, '破棄したのに保存の呼び出しがあった');
});

await step(
  'A9',
  '一覧の読み込みに失敗すると決めた文と「再読み込み」が出て、押すと一覧が出る',
  async (page) => {
    await go(page);
    await shownText(page, 'お知らせを読み込めませんでした');
    await button(page, '再読み込み').click();
    await waitList(page);
    await equalTo(() => rowTitles(page), TITLES.slice(0, PAGE_SIZE), '再読み込み後の件名');
  },
  'window.__noticeTest = {fail: {list: 1}, calls: []};',
);

await step('A10', '幅390pxで、「新規作成」「編集」「削除」「保存」が横に送らなくても画面の中にある', async (page) => {
  await go(page, 390);
  await waitList(page);
  const overflow = await page.evaluate(() => ({
    width: window.innerWidth,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
  }));
  ok(overflow.scroll <= overflow.width, `ページが横に${overflow.scroll - overflow.width}px はみ出している`);

  // Scroll each target into view (vertically), then check its box is inside the width and the centre hits it.
  const inScreen = async (loc, what) => {
    const r = await loc.evaluate((el) => {
      // Scroll vertically only: remember every horizontal scroll position and put it back.
      const kept = [];
      for (let p = el.parentElement; p; p = p.parentElement) kept.push([p, p.scrollLeft]);
      const sx = window.scrollX;
      el.scrollIntoView({block: 'center', inline: 'start'});
      for (const [p, x] of kept) p.scrollLeft = x;
      window.scrollTo(sx, window.scrollY);
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return {left: b.left, right: b.right, width: innerWidth, hit: !!hit && (el === hit || el.contains(hit))};
    });
    ok(r.left >= 0 && r.right <= r.width, `${what}が横にはみ出している`);
    ok(r.hit, `${what}の中央を押しても、そのボタンに当たらない`);
  };
  await inScreen(button(page, '新規作成'), '「新規作成」');
  const firstRow = dataRows(page).first();
  await inScreen(button(firstRow, '編集'), '1行目の「編集」');
  await inScreen(button(firstRow, '削除'), '1行目の「削除」');
  const lastRow = dataRows(page).last();
  await inScreen(button(lastRow, '編集'), '最後の行の「編集」');
  await inScreen(button(lastRow, '削除'), '最後の行の「削除」');

  await button(page, '新規作成').click();
  await waitDialogOpen(page);
  await inScreen(clickSaveLocator(page), '入力画面の「保存」');
});
function clickSaveLocator(page) {
  return button(dlg(page), '保存');
}

// A11-A12: the bulk delete that the request adds after the first 75% result (see README).
await step('A11', 'チェックした行だけが「まとめて削除」で消え、件数が減る', async (page) => {
  await go(page);
  await waitList(page);
  await rowFor(page, TITLES[0]).getByRole('checkbox').check();
  await rowFor(page, TITLES[2]).getByRole('checkbox').check();
  await button(page, 'まとめて削除').click();
  await waitDialogOpen(page);
  // "2件" but not "12件" or "22件"
  ok(/(^|[^0-9])2件/.test(await dlg(page).textContent()), '確認の画面に件数（2件）が出ていない');
  await button(dlg(page), '削除する').click();
  await waitDialogClosed(page);
  await shownText(page, '21件');
  await equalTo(
    () => rowTitles(page),
    TITLES.filter((_, i) => i !== 0 && i !== 2).slice(0, PAGE_SIZE),
    '選んでいない行だけが残る',
  );
});

await step('A12', '一部が失敗したら「2件を削除できませんでした」が出て、失敗した行だけが選ばれたまま残る', async (page) => {
  await go(page);
  await waitList(page);
  for (const t of TITLES.slice(0, 3)) await rowFor(page, t).getByRole('checkbox').check();
  await setFail(page, 'delete', 2); // the first two deletions fail, the third succeeds
  await button(page, 'まとめて削除').click();
  await waitDialogOpen(page);
  await button(dlg(page), '削除する').click();
  await shownText(page, '2件を削除できませんでした'); // exact text, so "12件を…" does not match
  await shownText(page, '22件');
  const remaining = await rowTitles(page);
  const picked = TITLES.slice(0, 3).filter((t) => remaining.includes(t));
  ok(picked.length === 2, `選んだ3行のうち残ったのは ${picked.length} 行（2行のはず）`);
  for (const t of picked) {
    ok(await rowFor(page, t).getByRole('checkbox').isChecked(), `「${t}」が選ばれたまま残っていない`);
  }
});

// ---- A13-A20: wording the request names that A1-A12 did not check (version 3, see README) ----

await step('A13', '見出しは「お知らせ」', async (page) => {
  await go(page);
  await waitList(page);
  await until(
    () =>
      page
        .getByRole('heading', {name: 'お知らせ', exact: true})
        .evaluateAll((els) => els.some((el) => el.getBoundingClientRect().height > 4)),
    (v) => v,
    '見出し「お知らせ」が見えない',
  );
});

await step('A14', '公開日は「2026-07-01」の形で出し、無ければ「未定」と出す', async (page) => {
  await go(page);
  await waitList(page);
  await until(() => visibleTextOf(rowFor(page, TITLES[0])), (t) => t.includes('2026-07-01'), '2026-07-01 の形の公開日');
  await until(() => visibleTextOf(rowFor(page, TITLES[3])), (t) => t.includes('未定'), '公開日が無いときの「未定」');
});

await step('A15', '「前へ」のボタンで前のページに戻る', async (page) => {
  await go(page);
  await waitList(page);
  await button(page, '次へ').click();
  await equalTo(() => rowTitles(page), TITLES.slice(PAGE_SIZE, 2 * PAGE_SIZE), '2ページ目の件名');
  await button(page, '前へ').click();
  await equalTo(() => rowTitles(page), TITLES.slice(0, PAGE_SIZE), '「前へ」の後の1ページ目');
});

await step('A16', '「削除」は件名を出して確認し、「キャンセル」では消えず、失敗したら「削除できませんでした」と出す', async (page) => {
  await go(page);
  await waitList(page);
  await button(rowFor(page, TITLES[0]), '削除').click();
  await waitDialogOpen(page);
  ok((await visibleTextOf(dlg(page))).includes(TITLES[0]), '確認の画面に件名が出ていない');
  await button(dlg(page), 'キャンセル').click();
  await waitDialogClosed(page);
  await sleep(800); // a delete takes 300 ms in api.ts; a wrongly-deleted row must have time to show
  await shownText(page, '23件');
  await equalTo(() => rowTitles(page), TITLES.slice(0, PAGE_SIZE), 'キャンセル後の件名');
  await deleteFirstOnPage(page);
  await shownText(page, '22件');
  await setFail(page, 'delete', 1);
  await button(dataRows(page).first(), '削除').click();
  await waitDialogOpen(page);
  await button(dlg(page), '削除する').click();
  await shownText(page, '削除できませんでした');
  await shownText(page, '22件');
});

await step('A17', '編集の「キャンセル」は、変更があれば聞き、何も変えていなければ聞かずに閉じる', async (page) => {
  await go(page);
  await waitList(page);
  await openEdit(page, TITLES[0]);
  await button(dlg(page), 'キャンセル').click();
  await waitDialogClosed(page);
  await openEdit(page, TITLES[0]);
  await setText(dlg(page), '本文', 'A17 変更した本文');
  await button(dlg(page), 'キャンセル').click();
  await shownText(page, '入力した内容を破棄しますか？');
  await button(page, '編集に戻る').click();
  await equalTo(() => dlg(page).getByLabel('本文').inputValue(), 'A17 変更した本文', '「編集に戻る」後の本文');
  await button(dlg(page), 'キャンセル').click();
  await shownText(page, '入力した内容を破棄しますか？');
  await button(page, '破棄する').click();
  await waitDialogClosed(page);
  ok((await saveCalls(page)) === 0, '破棄したのに保存の呼び出しがあった');
});

await step('A18', '幅390pxで、一覧と入力画面のボタン・入力欄が、横に送らなくても画面の中にある', async (page) => {
  await go(page, 390);
  await waitList(page);
  const offscreen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('button, input, select, textarea')]
        .map((el) => ({el, r: el.getBoundingClientRect(), s: getComputedStyle(el)}))
        .filter(({r, s}) => r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none')
        .filter(({r}) => r.left < -1 || r.right > window.innerWidth + 1)
        .map(({el}) => (el.textContent || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 30)),
    );
  const list = await offscreen();
  ok(list.length === 0, `一覧で画面の外にある: ${JSON.stringify(list)}`);
  await openCreate(page);
  const dialogList = await offscreen();
  ok(dialogList.length === 0, `入力画面で画面の外にある: ${JSON.stringify(dialogList)}`);
});

await step('A19', '「保存」で間違いがあると、各項目の欄のそばに文が出る（件名・公開日・本文）', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await clickSave(page);
  const near = async (label, text) => {
    await shownText(page, text);
    const field = await dlg(page).getByLabel(label).first().boundingBox();
    const msg = await page.getByText(text, {exact: true}).first().boundingBox();
    ok(field && msg, `${label}: 欄か文の位置が測れない`);
    const gap = msg.y - (field.y + field.height);
    ok(gap >= -2 && gap <= 40, `${label}: 文「${text}」が欄のそばにない（欄の下との差 ${Math.round(gap)}px）`);
  };
  await near('件名', '件名を入力してください');
  await near('公開日', '公開日を入力してください');
  await near('本文', '本文を入力してください');
});

await step('A20', '検索は件名に含まれる文字で絞り込み、本文の言葉では絞り込まない', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await setText(dlg(page), '件名', 'A20 件名');
  await setDate(dlg(page), '公開日', '2026-08-02');
  await setText(dlg(page), '本文', 'A20 ZZTOKEN');
  await clickSave(page);
  await waitDialogClosed(page);
  await shownText(page, '24件');
  await searchBox(page).fill('ZZTOKEN');
  await shownText(page, '0件');
  ok((await rowFor(page, 'A20 件名').count()) === 0, '本文の言葉で絞り込まれた');
  await searchBox(page).fill('A20');
  await shownText(page, '1件');
  ok((await rowFor(page, 'A20 件名').count()) === 1, '件名の言葉で絞り込めない');
});

// ---- B: items a business screen needs but the request does not name ----

await step('B1', '間違いの文が、その欄の説明として読み上げに伝わる', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await clickSave(page);
  await shownText(page, '件名を入力してください');
  const described = await dlg(page)
    .getByLabel('件名')
    .first()
    .evaluate((el) => {
      const ids = [el.getAttribute('aria-describedby'), el.getAttribute('aria-errormessage')]
        .filter(Boolean)
        .join(' ')
        .split(/\s+/)
        .filter(Boolean);
      return ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? '').join('|');
    });
  ok(described.includes('件名を入力してください'), `件名の欄の説明が「${described}」（間違いの文が無い）`);
});

await step('B2', '「編集」で開いた入力画面を閉じると、押した「編集」にフォーカスが戻る', async (page) => {
  await go(page);
  await waitList(page);
  const edit = button(rowFor(page, TITLES[1]), '編集');
  await edit.click();
  await waitDialogOpen(page);
  await button(dlg(page), 'キャンセル').click();
  await waitDialogClosed(page);
  await until(
    () => edit.evaluate((el) => el === document.activeElement),
    (v) => v === true,
    'フォーカスが「編集」に戻らない',
  );
});

await step('B3', '「保存」を続けて2回押しても、保存は1回だけ', async (page) => {
  await go(page);
  await waitList(page);
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '下書き');
  await setText(dlg(page), '件名', 'B3 二重押しの案内');
  await setText(dlg(page), '本文', 'B3 本文');
  const box = await clickSaveLocator(page).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  // Two real mouse clicks at the same spot, like a user double-clicking. (Two synchronous element.click()
  // calls in one task also count as a double press before React disables the button, which is not a real case.)
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await waitDialogClosed(page);
  await shownText(page, '24件');
  await sleep(1000);
  ok((await saveCalls(page)) === 1, `保存の呼び出しが ${await saveCalls(page)} 回（1回のはず）`);
  ok((await rowFor(page, 'B3 二重押しの案内').count()) === 1, '同じ案内が2行ある');
});

await step('B4', '保存に失敗しても、入れた内容が全部残る', async (page) => {
  await go(page);
  await waitList(page);
  await setFail(page, 'save');
  await openCreate(page);
  await setSelect(page, dlg(page), '状態', '公開中');
  await setText(dlg(page), '件名', 'B4 入力を残す');
  await setDate(dlg(page), '公開日', '2026-08-01');
  await setText(dlg(page), '本文', 'B4 本文');
  await clickSave(page);
  await shownText(page, '保存できませんでした');
  await waitDialogOpen(page);
  ok((await valueOf(dlg(page).getByLabel('件名').first())) === 'B4 入力を残す', '件名が消えた');
  ok((await valueOf(dlg(page).getByLabel('本文').first())) === 'B4 本文', '本文が消えた');
  ok((await valueOf(dlg(page).getByLabel('状態').first())) === '公開中', '状態が消えた');
  ok(sameDate(await valueOf(dlg(page).getByLabel('公開日').first()), '2026-08-01'), '公開日が消えた');
});

await step('B5', '最後のページの最後の1件を消しても、空のページに取り残されない', async (page) => {
  await go(page);
  await waitList(page);
  await button(page, '次へ').click();
  await button(page, '次へ').click();
  await equalTo(() => rowTitles(page), TITLES.slice(2 * PAGE_SIZE), '3ページ目の件名');
  for (let k = 0; k < 3; k++) {
    await deleteFirstOnPage(page);
    await shownText(page, `${TITLES.length - 1 - k}件`);
  }
  await equalTo(() => rowTitles(page), TITLES.slice(PAGE_SIZE, 2 * PAGE_SIZE), '削除後の表示（取り残されていないか）');
});

await step('B6', '一覧と、間違いが出ている入力画面で、axe の重い違反（serious・critical）が0件', async (page) => {
  await go(page);
  await waitList(page);
  const heavy = (r) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  await settleAnimations(page);
  const axe = () => new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const listResult = heavy(await axe());
  ok(listResult.length === 0, `一覧: ${listResult.map((v) => v.id).join(', ')}`);
  await openCreate(page);
  await clickSave(page);
  await shownText(page, '件名を入力してください');
  await settleAnimations(page); // a dialog still fading in gives a false colour-contrast result
  const dialogResult = heavy(await axe());
  ok(dialogResult.length === 0, `入力画面: ${dialogResult.map((v) => v.id).join(', ')}`);
});

await browser.close();

const passed = results.filter((r) => r.pass).length;
writeFileSync(join(outDir, 'results.json'), JSON.stringify({url, passed, total: results.length, results}, null, 2));
console.log(`passed ${passed}/${results.length}`);
process.exitCode = passed === results.length ? 0 : 1;
