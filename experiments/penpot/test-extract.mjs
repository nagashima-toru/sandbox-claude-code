// Tests extract.mjs with a hand-made layer tree that mirrors what Penpot 2.x returned in step 0:
// a button is a board with fills and a radius, and its label is a separate text child.
// Run: node test-extract.mjs   (exit 1 if any check fails)
import assert from 'node:assert/strict';
import {extract} from './extract.mjs';

let failed = 0;
function test(label, fn) {
  try {
    fn();
    console.log(`PASS ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${label}: ${e.message}`);
  }
}

const fill = (c, o = 1) => [{fillColor: c, fillOpacity: o}];
const shape = (name, type, x, y, width, height, more = {}) => ({name, type, x, y, width, height, radius: 0, fills: [], strokes: [], shadows: [], ...more});
const text = (name, x, y, w, h, chars, more = {}) =>
  shape(name, 'text', x, y, w, h, {radius: null, fills: fill('#ffffff'), characters: chars, fontId: 'gfont-noto-sans-jp', fontSize: '14', fontWeight: '600', lineHeight: '1.2', ...more});
const button = (label = text('ボタンの文字', 1117, 39.5, 67, 17, '新規作成'), extra = []) =>
  shape('新規作成ボタン', 'board', 1101, 32, 99, 36, {radius: 4, fills: fill('#0b5fa5'), children: [label, ...extra]});
const page = (children) => [shape('お知らせ', 'board', 100, 50, 1280, 800, {fills: fill('#ffffff'), children})];
const names = (r) => r.parts.map((p) => p.name);
// Shapes below are written in artboard coordinates, then moved with the artboard to page coordinates.
const move = (s) => ({...s, x: s.x + 100, y: s.y + 50, children: s.children?.map(move)});
const run = (children) => extract(page(children.map(move)), {artboard: 'お知らせ', textParts: ['新規作成ボタン']});

test('a button label is read as the button text, not as an extra part', () => {
  const r = run([button()]);
  assert.deepEqual(names(r), ['新規作成ボタン']);
  const b = r.parts[0];
  assert.equal(b.content, '新規作成');
  assert.equal(b.size, 14);
  assert.equal(b.weight, 600);
  assert.equal(b.color, '#FFFFFF');
  assert.equal(b.fill, '#0B5FA5');
  assert.equal(b.fontId, 'gfont-noto-sans-jp');
});
test('coordinates are relative to the artboard, and right is x + width', () => {
  const b = run([button()]).parts[0];
  assert.deepEqual([b.x, b.y, b.right], [1101, 32, 1200]);
});
test('a label inside a layout box is still the button text', () => {
  const r = run([shape('新規作成ボタン', 'board', 1101, 32, 99, 36, {children: [shape('配置・中', 'board', 1101, 32, 99, 36, {children: [text('t', 0, 0, 1, 1, '新規作成')]})]})]);
  assert.deepEqual(names(r), ['新規作成ボタン']);
  assert.equal(r.parts[0].content, '新規作成');
});
test('a second text inside a button is an extra part', () => {
  const r = run([button(undefined, [text('二つ目', 0, 0, 1, 1, '!')])]);
  assert.deepEqual(names(r), ['新規作成ボタン', '二つ目']);
});
test('a text inside a part that has no text in the spec is its own part', () => {
  const r = run([shape('検索欄', 'board', 80, 116, 320, 36, {children: [text('案内', 90, 124, 40, 18, '検索')]})]);
  assert.deepEqual(names(r), ['検索欄', '案内']);
});
test('line height is converted from a multiplier to px, snapping within 0.1px', () => {
  const r = run([text('a', 0, 0, 1, 1, 'a', {fontSize: '13', lineHeight: '1.38'}), text('b', 0, 0, 1, 1, 'b', {fontSize: '13', lineHeight: '1.2'})]);
  assert.deepEqual(r.parts.map((p) => p.lineHeight), [18, 15.6]);
});
test('opacity below 1 stays visible in the colour', () => {
  const r = run([shape('背景', 'rectangle', 0, 0, 1280, 800, {fills: fill('#f7f8fa', 0.5)})]);
  assert.equal(r.parts[0].fill, '#F7F8FA@0.5');
});
test('the opacity of the layer is part of the colour', () => {
  const r = run([shape('背景', 'rectangle', 0, 0, 1280, 800, {fills: fill('#f7f8fa'), opacity: 0.5})]);
  assert.equal(r.parts[0].fill, '#F7F8FA@0.5');
});
test('borders, mixed radii and shadows are read', () => {
  const stroke = {strokeColor: '#cbd2d9', strokeWidth: 1, strokeWidthType: 'simple', strokeOpacity: 1};
  const r = run([shape('検索欄', 'rectangle', 80, 116, 320, 36, {radius: null, corners: [4, 4, 0, 0], strokes: [stroke], shadows: [{blur: 4, hidden: false}]})]);
  const p = r.parts[0];
  assert.deepEqual([p.stroke_width, p.stroke, p.radius, p.shadow.length], [1, '#CBD2D9', '4/4/0/0', 1]);
});
test('a board without a fill has no fill value', () => {
  assert.equal(run([shape('表', 'board', 80, 194, 1120, 480)]).parts[0].fill, undefined);
});
test('hidden shapes and shapes outside the artboard are listed apart', () => {
  const roots = [...page([move(shape('隠し', 'rectangle', 0, 0, 1, 1, {hidden: true}))]), shape('外の部品', 'board', 2000, 0, 10, 10)];
  const r = extract(roots, {artboard: 'お知らせ', textParts: []});
  assert.deepEqual([names(r), r.hidden, r.outside], [[], ['隠し'], ['外の部品']]);
});
test('no artboard with the name means no parts', () => {
  const r = extract([shape('別の名前', 'board', 0, 0, 10, 10)], {artboard: 'お知らせ', textParts: []});
  assert.equal(r.artboard, null);
  assert.deepEqual(r.parts, []);
});

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
