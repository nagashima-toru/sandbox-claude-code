// Counts the lines of code the AI wrote under src/: .ts, .tsx and .css files, except api.ts and main.tsx (given by the request or the base).
// A line is counted unless it is blank or only a comment (starts with //, /*, * or */). This is an approximation: a comment after code is counted.
// Usage: node code-lines.mjs <runDir>
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

const [runDir] = process.argv.slice(2);
const EXCLUDE = new Set(['api.ts', 'main.tsx']);
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|css)$/.test(name) && !EXCLUDE.has(name)) files.push(p);
  }
}
walk(join(runDir, 'src'));
const perFile = {};
let total = 0;
for (const f of files) {
  const n = readFileSync(f, 'utf8')
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return t !== '' && !/^(\/\/|\/\*|\*|\*\/)/.test(t);
    }).length;
  perFile[relative(runDir, f)] = n;
  total += n;
}
console.log(JSON.stringify({total, perFile}, null, 1));
