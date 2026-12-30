// Confirms that the field helpers in helpers.mjs can type into, choose from, and read back
// a text field, a select and a date field on a small screen. Run it on the Astryx and the kumiko probe screens.
// Each field must have the label 件名, 状態 and 公開日 (see the probe notes in README.md).
// Usage: node probe-fill.mjs <url>   (run from a folder that has `playwright` installed, with helpers.mjs copied next to it)
import {chromium} from 'playwright';
import {sameDate, setDate, setSelect, setText, valueOf} from './helpers.mjs';

const [url] = process.argv.slice(2);
if (!url) {
  console.error('usage: node probe-fill.mjs <url>');
  process.exit(2);
}

const browser = await chromium.launch();
const page = await (await browser.newContext({viewport: {width: 1280, height: 800}})).newPage();
page.setDefaultTimeout(4000);
await page.goto(url, {waitUntil: 'load'});

const results = [];
async function run(name, fn) {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (e) {
    results.push(`FAIL ${name} — ${e.message.split('\n')[0]}`);
  }
}

await run('件名（文字）に値を入れて、読み戻せる', async () => {
  await setText(page, '件名', 'テスト件名');
  const v = await valueOf(page.getByLabel('件名').first());
  if (v !== 'テスト件名') throw new Error(`読み戻した値は「${v}」`);
});

await run('状態（選択）を選んで、読み戻せる', async () => {
  await setSelect(page, page, '状態', '下書き');
  const v = await valueOf(page.getByLabel('状態').first());
  if (!v.includes('下書き')) throw new Error(`読み戻した値は「${v}」`);
});

await run('公開日（日付）を打って、離れてから読み戻せる', async () => {
  await setDate(page, '公開日', '2026-08-01');
  const v = await valueOf(page.getByLabel('公開日').first());
  if (!sameDate(v, '2026-08-01')) throw new Error(`読み戻した値は「${v}」`);
});

await browser.close();
for (const line of results) console.log(line);
process.exitCode = results.every((l) => l.startsWith('PASS')) ? 0 : 1;
