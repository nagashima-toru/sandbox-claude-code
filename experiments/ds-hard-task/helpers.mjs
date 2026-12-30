// Shared helpers: wait-and-retry, and filling fields the same way for native and custom controls.
// Used by check.mjs and by probe-fill.mjs.

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Poll fn() until ok(value) is true, or fail with the last value.
export async function until(fn, ok, what, ms = 4000) {
  const start = Date.now();
  let last;
  do {
    try {
      last = await fn();
      if (ok(last)) return last;
    } catch (e) {
      last = `error: ${e.message.split('\n')[0]}`;
    }
    await sleep(100);
  } while (Date.now() - start < ms);
  throw new Error(`${what}（実際: ${JSON.stringify(last)}）`);
}

// Type into a text box or textarea found by its label inside `scope`.
export async function setText(scope, label, value) {
  await scope.getByLabel(label).first().fill(value);
}

// Choose an option: a native select is set directly; a custom listbox is opened and the option is clicked.
export async function setSelect(page, scope, label, value) {
  const control = scope.getByLabel(label).first();
  const tag = await control.evaluate((el) => el.tagName);
  if (tag === 'SELECT') {
    await control.selectOption({label: value});
  } else {
    await control.click();
    await page.getByRole('option', {name: value, exact: true}).click();
  }
}

// The numbers in a date text, e.g. "2026-08-01", "2026/8/1" and "2026年8月1日" all give [2026, 8, 1].
export const dateNumbers = (text) => (text.match(/\d+/g) ?? []).map(Number);

// True when a date text shows the same year, month and day as an ISO date (yyyy-mm-dd).
export const sameDate = (text, iso) => JSON.stringify(dateNumbers(text)) === JSON.stringify(dateNumbers(iso));

// Type a date (yyyy-mm-dd), leave the field, and wait until the field shows that date.
export async function setDate(scope, label, value) {
  const control = scope.getByLabel(label).first();
  await control.fill(value);
  await control.press('Tab');
  await until(
    () => control.inputValue(),
    (v) => sameDate(v, value),
    `公開日「${value}」が入らない`,
  );
}

// The value of a field: the value of an input, textarea or select; the text of anything else (a custom select button).
export const valueOf = (loc) =>
  loc.evaluate((el) =>
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? el.value : (el.textContent ?? '').trim(),
  );

// The text a person sees in an element. Text inside visually hidden parts (screen-reader-only labels) is left out.
export const visibleTextOf = (loc) =>
  loc.evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('style, script')) continue;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none') parts.push(n.textContent);
    }
    return parts.join('').trim();
  });
