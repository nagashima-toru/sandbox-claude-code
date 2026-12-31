// Reads the look of the list screen at 1280px wide: the 新規作成 button, a row's 削除 button, body text, table width and row height.
// Usage: node visual.mjs <url> <out.json>   (run from a folder that has `playwright` installed)
// A value that is not on the screen is null. Values are read as the browser computes them, so they include any CSS the screen has.
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

const [url, outFile] = process.argv.slice(2);
if (!url || !outFile) {
  console.error('usage: node visual.mjs <url> <out.json>');
  process.exit(2);
}
mkdirSync(dirname(outFile), {recursive: true});
const browser = await chromium.launch();
const page = await (await browser.newContext({viewport: {width: 1280, height: 800}})).newPage();
await page.goto(url, {waitUntil: 'load'});
await page.getByText(/^\s*23件\s*$/).first().waitFor({timeout: 8000});
// Waits for animations on the page to finish, so colors are read at rest.
await page.waitForTimeout(500);
const value = await page.evaluate(() => {
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim();
  const button = (pred) => [...document.querySelectorAll('button,[role=button]')].find(pred);
  const create = button((el) => label(el) === '新規作成');
  const del = button((el) => label(el) === '削除' || label(el).endsWith('を削除'));
  const style = (el) => (el ? getComputedStyle(el) : null);
  const cs = style(create);
  const ds = style(del);
  const row = [...document.querySelectorAll('tbody tr, [role=row]')].find((r) => r.querySelector('td,[role=cell],[role=gridcell]'));
  const table = document.querySelector('table');
  const body = getComputedStyle(document.body);
  const r = (n) => Math.round(n);
  return {
    create_button_background: cs ? cs.backgroundColor : null,
    create_button_radius: cs ? cs.borderRadius : null,
    delete_button_background: ds ? ds.backgroundColor : null,
    delete_button_text_color: ds ? ds.color : null,
    body_font_family: body.fontFamily,
    body_font_size: body.fontSize,
    table_width_px: table ? r(table.getBoundingClientRect().width) : null,
    row_height_px: row ? r(row.getBoundingClientRect().height) : null,
  };
});
await browser.close();
writeFileSync(outFile, JSON.stringify(value, null, 1));
console.log(JSON.stringify(value));
