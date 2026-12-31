// Puts pictures side by side in one picture, each with its label.
// Usage: node contact-sheet.mjs <out.png> <columns> <label=file.png> ...   (run from a folder that has `playwright` installed)
import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';

const [out, colsArg, ...items] = process.argv.slice(2);
const cols = Number(colsArg);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cells = items.map((it) => {
  const i = it.indexOf('=');
  const label = it.slice(0, i);
  const file = resolve(it.slice(i + 1));
  return `<figure><figcaption>${esc(label)}</figcaption><img src="file://${file}"></figure>`;
});
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:16px;background:#fff;font-family:sans-serif}
.grid{display:grid;grid-template-columns:repeat(${cols},640px);gap:16px}
figure{margin:0}figcaption{font-size:18px;font-weight:bold;margin-bottom:4px}
img{width:640px;border:1px solid #bbb;display:block}
</style><div class="grid">${cells.join('')}</div>`;
const htmlPath = resolve(out).replace(/\.png$/, '.html');
writeFileSync(htmlPath, html);
const browser = await chromium.launch();
const page = await (await browser.newContext({viewport: {width: 1, height: 1}, deviceScaleFactor: 1})).newPage();
await page.goto('file://' + htmlPath, {waitUntil: 'load'});
await page.screenshot({path: resolve(out), fullPage: true});
await browser.close();
console.log('saved', resolve(out));
