// Tests check-tokens.mjs on hand-made DTCG documents shaped like get-file-tokens returns them.
// Run: node test-check-tokens.mjs   (exit 1 if any check fails)
import assert from 'node:assert/strict';
import {diffTokens, parseCss, toCss, toVariables} from './check-tokens.mjs';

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

const color = (v) => ({$value: v, $type: 'color', $description: ''});
const doc = (sets, active = Object.keys(sets)) => ({...sets, $themes: [], $metadata: {tokenSetOrder: Object.keys(sets), activeThemes: [], activeSets: active}});
const base = () => doc({画面: {color: {primary: color('#0B5FA5'), link: color('{color.primary}')}, radius: {m: {$value: '4', $type: 'borderRadius'}}}});
const css = () => toCss(toVariables(base()));
const diff = (d) => diffTokens(parseCss(css()), toVariables(d));

test('token paths become CSS variables, references are resolved, lengths get px', () => {
  assert.deepEqual(toVariables(base()), {'--color-link': '#0B5FA5', '--color-primary': '#0B5FA5', '--radius-m': '4px'});
});
test('unchanged tokens have no differences', () => assert.deepEqual(diff(base()), []));
test('colour case does not matter', () => {
  const d = base();
  d.画面.color.primary.$value = '#0b5fa5';
  assert.deepEqual(diff(d), []);
});
test('one changed colour is one difference (a reference to it follows)', () => {
  const d = base();
  d.画面.color.link.$value = '#000000';
  assert.deepEqual(diff(d), [{name: '--color-link', code: '#0B5FA5', design: '#000000', reason: 'value'}]);
});
test('an added token is a difference', () => {
  const d = base();
  d.画面.color.extra = color('#111111');
  assert.deepEqual(diff(d), [{name: '--color-extra', code: null, design: '#111111', reason: 'not-in-code'}]);
});
test('a removed token is a difference', () => {
  const d = base();
  delete d.画面.radius;
  assert.deepEqual(diff(d), [{name: '--radius-m', code: '4px', design: null, reason: 'not-in-design'}]);
});
test('inactive sets are not read, and a later set wins', () => {
  const d = doc({a: {c: color('#000001')}, b: {c: color('#000002')}, off: {c: color('#000003')}}, ['a', 'b']);
  assert.deepEqual(toVariables(d), {'--c': '#000002'});
});
test('a file without tokens has no variables', () => assert.deepEqual(toVariables(null), {}));

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
