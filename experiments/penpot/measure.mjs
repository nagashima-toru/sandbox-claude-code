// Compares a saved layer tree (dump.js) with spec.json. Usage: node measure.mjs dump.json result.json
import {readFileSync, writeFileSync} from 'node:fs';
import {compare} from './compare.mjs';
import {extract} from './extract.mjs';

const [dumpFile, out] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(new URL('./spec.json', import.meta.url), 'utf8'));
const textParts = spec.parts.filter((p) => p.text).map((p) => p.name);
const drawn = extract(JSON.parse(readFileSync(dumpFile, 'utf8')).roots, {artboard: spec.artboard.name, textParts});
const diffs = compare(spec, drawn.parts);
const count = (reason) => diffs.filter((d) => d.reason === reason).length;
const summary = {
  parts: spec.parts.length,
  drawnParts: drawn.parts.length,
  missingParts: count('missing'),
  extraParts: diffs.filter((d) => d.reason === 'extra' && d.field === '(部品)').length,
  valueDifferences: diffs.filter((d) => d.field !== '(部品)').length,
};
writeFileSync(out, JSON.stringify({summary, artboard: drawn.artboard, hidden: drawn.hidden, outside: drawn.outside, diffs}, null, 1) + '\n');
console.log(JSON.stringify(summary), 'artboard', JSON.stringify(drawn.artboard), 'outside', drawn.outside.length, 'hidden', drawn.hidden.length);
