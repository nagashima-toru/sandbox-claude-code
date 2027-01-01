// Compares the design tokens of a Penpot file with the CSS variables in the code, without a browser.
// Usage: node check-tokens.mjs tokens.css           exit 0: same / 1: differences / 2: could not read
//        node check-tokens.mjs --write tokens.css   writes the CSS file from the current tokens
// Needs the environment variables PENPOT_ACCESS_TOKEN and PENPOT_FILE_ID. Neither is ever printed.
// Only tokens are read (get-file-tokens): a colour painted directly on a shape is not seen.
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const API = 'https://design.penpot.app/api/main/methods/get-file-tokens';
const LENGTHS = new Set(['borderRadius', 'borderWidth', 'dimension', 'fontSizes', 'sizing', 'spacing', 'letterSpacing']);

// DTCG document -> {'--a-b': value}. Only active sets are read, in set order, so a later set wins.
export function toVariables(doc) {
  if (!doc) return {};
  const {activeSets = [], tokenSetOrder = []} = doc.$metadata ?? {};
  const tokens = new Map();
  const walk = (node, path) => {
    if (node.$value !== undefined) tokens.set(path.join('.'), node);
    else for (const [key, child] of Object.entries(node)) if (!key.startsWith('$')) walk(child, [...path, key]);
  };
  for (const set of tokenSetOrder) if (activeSets.includes(set) && doc[set]) walk(doc[set], []);

  const resolve = (value, seen = new Set()) => {
    const ref = typeof value === 'string' && /^\{(.+)\}$/.exec(value)?.[1];
    if (!ref || seen.has(ref) || !tokens.has(ref)) return value;
    return resolve(tokens.get(ref).$value, seen.add(ref));
  };
  const vars = {};
  for (const name of [...tokens.keys()].sort()) {
    const {$value, $type} = tokens.get(name);
    let value = resolve($value);
    if (typeof value !== 'string') value = JSON.stringify(value);
    if (LENGTHS.has($type) && /^-?[\d.]+$/.test(value)) value += 'px';
    vars[`--${name.replace(/[.\s]+/g, '-')}`] = value;
  }
  return vars;
}

export function toCss(vars) {
  return `:root {\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};\n`).join('')}}\n`;
}

export function parseCss(css) {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return Object.fromEntries([...body.matchAll(/(--[^\s:;{}]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

export function diffTokens(code, design) {
  const names = [...new Set([...Object.keys(code), ...Object.keys(design)])].sort();
  return names.flatMap((name) => {
    if (!(name in code)) return [{name, code: null, design: design[name], reason: 'not-in-code'}];
    if (!(name in design)) return [{name, code: code[name], design: null, reason: 'not-in-design'}];
    return code[name].toLowerCase() === design[name].toLowerCase() ? [] : [{name, code: code[name], design: design[name], reason: 'value'}];
  });
}

async function readTokens() {
  const {PENPOT_ACCESS_TOKEN: token, PENPOT_FILE_ID: fileId} = process.env;
  if (!token || !fileId) throw new Error('set PENPOT_ACCESS_TOKEN and PENPOT_FILE_ID');
  const res = await fetch(API, {
    method: 'POST',
    headers: {Authorization: `Token ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'token-check'},
    body: JSON.stringify({fileId}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${text.replaceAll(token, '<token>').replaceAll(fileId, '<file-id>').slice(0, 500)}`);
  return JSON.parse(text);
}

async function main(args) {
  const write = args[0] === '--write';
  const file = args[write ? 1 : 0];
  if (!file) throw new Error('usage: node check-tokens.mjs [--write] tokens.css');
  const design = toVariables(await readTokens());
  if (write) {
    writeFileSync(file, toCss(design));
    console.log(`wrote ${Object.keys(design).length} variables`);
    return 0;
  }
  const diffs = diffTokens(parseCss(readFileSync(file, 'utf8')), design);
  for (const d of diffs) console.log(`${d.reason} ${d.name}: code=${d.code ?? '(none)'} design=${d.design ?? '(none)'}`);
  console.log(diffs.length === 0 ? `OK: ${Object.keys(design).length} tokens match` : `NG: ${diffs.length} differences`);
  return diffs.length === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv.slice(2)).catch((e) => {
    console.error(`could not check: ${e.message}`);
    return 2;
  });
}
