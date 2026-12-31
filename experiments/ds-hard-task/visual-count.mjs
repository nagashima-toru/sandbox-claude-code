// Counts how many different values each look property takes across runs.
// Usage: node visual-count.mjs <run1.json> <run2.json> ...
import {readFileSync} from 'node:fs';

const runs = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, 'utf8')));
const keys = Object.keys(runs[0]);
const out = {};
for (const k of keys) {
  const values = runs.map((r) => JSON.stringify(r[k]));
  out[k] = {distinct: new Set(values).size, values: [...new Set(values)]};
}
console.log(JSON.stringify(out, null, 1));
