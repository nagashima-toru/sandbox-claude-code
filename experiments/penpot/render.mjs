// Shows Penpot's generated HTML and CSS in headless Chromium and compares what the browser draws
// with the values read from Penpot (results/*-dump.json).
// Usage: node render.mjs <dump.json> <markup.html> <markup.css> <out-dir>
// It measures four times, each step adding one change to Penpot's output:
//   as-is        nothing changed
//   escaped      class selectors that start with a digit are escaped, so that the browser accepts them
//   escaped-font also loads Noto Sans JP from Google Fonts
//   tree-only    also drops the copies of the layers that follow the artboard's own element
// Positions alone do not show what can be seen, so it also lists the parts whose centre is covered.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {compare} from './compare.mjs';
import {extract} from './extract.mjs';

const {chromium} = createRequire(new URL('../../frontend/package.json', import.meta.url))('playwright');
const [dumpFile, htmlFile, cssFile, outDir] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(new URL('./spec.json', import.meta.url), 'utf8'));
const textParts = spec.parts.filter((p) => p.text).map((p) => p.name);
const dump = JSON.parse(readFileSync(dumpFile, 'utf8'));
const expected = extract(dump.roots, {artboard: spec.artboard.name, textParts});
const board = dump.roots.find((s) => s.name === spec.artboard.name);

// Same walk as extract(): which layer is each part, and which layer holds its text.
// The class ends with the end of the layer id ("2f9a..." or, inside a component copy, "c-1-2f9a...").
const key = (s) => s.id.split('-').pop();
const ids = [];
const all = new Set([key(board)]);
const walk = (s, owner) => {
  all.add(key(s));
  if (s.type === 'text' && owner && !owner.textKey) {
    owner.textKey = key(s);
    return;
  }
  let next = owner;
  if (!s.name.startsWith('配置')) {
    const entry = {name: s.name, key: key(s), textKey: s.type === 'text' ? key(s) : null, isText: s.type === 'text'};
    ids.push(entry);
    next = textParts.includes(s.name) && !entry.isText ? entry : null;
  }
  for (const c of s.children ?? []) walk(c, next);
};
for (const c of board.children) walk(c, null);

// The Penpot values in the shape compare() takes as the expected side.
const asSpec = {
  tolerance: spec.tolerance,
  parts: expected.parts.map((p) => {
    const {stroke, stroke_width: width, shadow, content, size, weight, color, fontId, lineHeight, ...box} = p;
    const e = ids.find((i) => i.name === p.name);
    const text = content === undefined ? {} : {content, size, weight, color, fontId};
    return {
      ...box,
      ...(width ? {stroke: {width, color: stroke}} : {}),
      ...(e.isText ? {kind: 'text', ...text, lineHeight} : content === undefined ? {} : {text}),
    };
  }),
};

const measure = ([boardKey, entries, known]) => {
  const find = (k) => document.querySelector(`[class$="${k}"]`);
  const hex = (css) => {
    const m = css.match(/[\d.]+/g);
    if (!m) return undefined;
    const [r, g, b, a = 1] = m.map(Number);
    if (a === 0) return undefined;
    const h = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    return a < 1 ? `${h}@${a}` : h;
  };
  const origin = find(boardKey).getBoundingClientRect();
  const round = (v) => Math.round(v * 100) / 100;
  const parts = entries.flatMap((e) => {
    const el = find(e.key);
    if (!el) return [];
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const p = {name: e.name, x: round(r.x - origin.x), y: round(r.y - origin.y), width: round(r.width), height: round(r.height)};
    p.right = round(r.right - origin.x);
    p.radius = parseFloat(s.borderTopLeftRadius) || 0;
    if (hex(s.backgroundColor)) p.fill = hex(s.backgroundColor);
    if (parseFloat(s.borderTopWidth) > 0) {
      p.stroke_width = parseFloat(s.borderTopWidth);
      p.stroke = hex(s.borderTopColor);
    }
    if (s.boxShadow !== 'none') p.shadow = s.boxShadow;
    const span = e.textKey && find(e.textKey)?.querySelector('.text-node');
    if (span) {
      const t = getComputedStyle(span);
      p.content = span.textContent;
      p.size = parseFloat(t.fontSize);
      p.weight = Number(t.fontWeight);
      p.color = hex(t.color);
      p.fontId = t.fontFamily.includes('Noto Sans JP') ? 'gfont-noto-sans-jp' : t.fontFamily;
      // The paragraph has font-size 0, so the line height in px is read from the span that inherits the factor.
      const lh = parseFloat(t.lineHeight);
      p.lineHeight = Number.isNaN(lh) ? t.lineHeight : Math.abs(lh - Math.round(lh)) <= 0.1 ? Math.round(lh) : round(lh);
    }
    return [p];
  });
  // Extra elements: a layer that Penpot does not have, or a second element for the same layer.
  const elements = [...document.querySelectorAll('.shape, .frame')];
  const extra = elements.length - known.filter((k) => find(k)).length;
  // Covered parts: at the centre of the part, something above it has a background of its own, so the part
  // cannot be seen there (transparent boxes above it do not count; 背景 is meant to be covered).
  const covered = entries.filter((e) => {
    const el = find(e.textKey ?? e.key);
    if (!el || e.name === '背景') return false;
    const r = el.getBoundingClientRect();
    const part = find(e.key);
    const stack = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const own = stack.findIndex((x) => part.contains(x));
    return own < 0 || stack.slice(0, own).some((x) => hex(getComputedStyle(x).backgroundColor));
  }).map((e) => e.name);
  const b = find(boardKey).getBoundingClientRect();
  return {parts, extra, covered, board: {width: round(b.width), height: round(b.height)}};
};

mkdirSync(outDir, {recursive: true});
const css = readFileSync(cssFile, 'utf8');
const body = readFileSync(htmlFile, 'utf8');
const escaped = css.replace(/^\.(\d)/gm, '.\\3$1 ');
const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;600;700&display=block">';
// The artboard's element closes with the first "</div>" at the start of a line.
const tree = body.slice(0, body.indexOf('\n</div>') + '\n</div>'.length);
const variants = {'as-is': [css, '', body], escaped: [escaped, '', body], 'escaped-font': [escaped, FONT, body], 'tree-only': [escaped, FONT, tree]};
const browser = await chromium.launch();
const report = {chromium: browser.version(), penpotArtboard: expected.artboard};
for (const [name, [style, head, html]] of Object.entries(variants)) {
  const page = await browser.newPage({viewport: {width: 1280, height: 800}});
  await page.setContent(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">${head}<style>${style}</style></head><body>${html}</body></html>`);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  const drawn = await page.evaluate(measure, [key(board), ids, [...all]]);
  // Which font really drew one Japanese text (computed style only says what was asked for).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const {root} = await cdp.send('DOM.getDocument', {depth: -1});
  const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector: '.text-node'});
  const {fonts} = await cdp.send('CSS.getPlatformFontsForNode', {nodeId});
  const diffs = compare(asSpec, drawn.parts);
  const byField = {};
  for (const d of diffs) byField[d.field] = (byField[d.field] ?? 0) + 1;
  report[name] = {
    parts: asSpec.parts.length,
    missingParts: diffs.filter((d) => d.reason === 'missing').length,
    extraElements: drawn.extra,
    coveredParts: drawn.covered.length,
    covered: drawn.covered,
    differences: diffs.filter((d) => d.field !== '(部品)').length,
    byField,
    artboard: drawn.board,
    fonts: fonts.map((f) => ({family: f.familyName, webFont: f.isCustomFont})),
    diffs,
  };
  await page.screenshot({path: `${outDir}/browser-${name}.png`});
  await page.close();
}
await browser.close();
writeFileSync(`${outDir}/browser.json`, JSON.stringify(report, null, 1) + '\n');
for (const name of Object.keys(variants)) {
  const {diffs, covered, ...summary} = report[name];
  console.log(name, JSON.stringify(summary));
}
