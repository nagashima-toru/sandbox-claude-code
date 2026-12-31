// Turns the PASS/FAIL lines printed by check.mjs (saved as check.log) into JSON: one entry per item.
// A = the 20 items from the request, B = the 6 items the request does not mention.
// Usage: node check-json.mjs <check.log> > check.json
import {readFileSync} from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('usage: node check-json.mjs <check.log>');
  process.exit(2);
}
const items = [];
let summary = null;
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const m = line.match(/^(PASS|FAIL) ([AB]\d+)\. (.*)$/);
  if (m) {
    items.push({
      id: m[2],
      group: m[2][0] === 'A' ? 'request' : 'not-in-request',
      result: m[1] === 'PASS' ? 'pass' : 'fail',
      text: m[3],
    });
  }
  const s = line.match(/^passed (\d+)\/(\d+)/);
  if (s) summary = {passed: Number(s[1]), total: Number(s[2])};
}
const passed = items.filter((i) => i.result === 'pass').length;
console.log(JSON.stringify({passed, total: items.length, summary, items}, null, 1));
