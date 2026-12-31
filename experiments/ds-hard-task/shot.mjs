import {chromium} from 'playwright';
const [url, out] = process.argv.slice(2);
const b = await chromium.launch();
const p = await (await b.newContext({viewport: {width: 1280, height: 800}})).newPage();
await p.goto(url, {waitUntil: 'load'});
await p.getByText(/^\s*23件\s*$/).first().waitFor({timeout: 5000});
await p.screenshot({path: out});
await b.close();
console.log('saved', out);
