// Compares a drawn screen with spec.json and lists every difference.
// Parts are matched by their layer name (the name in Penpot, in Japanese), not by id.
// Drawn parts are flat objects with the same keys as the spec (see flatten below), plus shadow:
// {name, x, y, width, height, right, radius, fill, stroke, stroke_width, shadow, content, size, weight, lineHeight, color, fontId}.
// A drawn border width, corner radius of 0, or empty/'none' shadow means "none".
// Tolerances (from spec.tolerance): positions and sizes within the px value, colours within the value per RGB channel.
// Border widths, corner radii, and widths/heights of 2px or less must match exactly.
// Borders, corner radii and shadows the spec does not give are extra. Missing and extra parts are differences too.

export function flatten(part) {
  const f = {name: part.name};
  for (const k of ['x', 'y', 'width', 'height', 'right', 'radius', 'fill']) if (part[k] !== undefined) f[k] = part[k];
  if (part.stroke) {
    f.stroke_width = part.stroke.width;
    f.stroke = part.stroke.color;
  }
  if (part.kind === 'text') {
    for (const k of ['content', 'size', 'weight', 'lineHeight', 'fontId']) if (part[k] !== undefined) f[k] = part[k];
    if (part.color !== undefined) f.color = part.color;
  }
  if (part.text) {
    f.content = part.text.content;
    f.size = part.text.size;
    f.weight = part.text.weight;
    if (part.text.color !== undefined) f.color = part.text.color;
    if (part.text.fontId !== undefined) f.fontId = part.text.fontId;
  }
  return f;
}

const POSITION = new Set(['x', 'y', 'right']);
const SIZE = new Set(['width', 'height', 'radius', 'stroke_width']);
const EXACT = new Set(['radius', 'stroke_width']); // always exact; width/height are exact when the spec gives 2px or less
const COLOR = new Set(['fill', 'stroke', 'color']);

function hasShadow(s) {
  return Array.isArray(s) ? s.length > 0 : Boolean(s) && s !== 'none';
}

function rgb(hex) {
  const m = /^#([0-9A-Fa-f]{6})$/.exec(hex ?? '');
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}

// Returns [{id, field, expected, actual, reason}] for every difference.
export function compare(spec, drawnParts) {
  const tol = spec.tolerance;
  const diffs = [];
  const drawn = new Map();
  for (const d of drawnParts) {
    if (drawn.has(d.name)) diffs.push({id: d.name, field: '(部品)', expected: '1つ', actual: '同じ名前の部品が複数', reason: 'extra'});
    drawn.set(d.name, d);
  }
  const specIds = new Set();
  for (const part of spec.parts) {
    specIds.add(part.name);
    const want = flatten(part);
    const got = drawn.get(part.name);
    if (!got) {
      diffs.push({id: part.name, field: '(部品)', expected: part.name, actual: 'なし', reason: 'missing'});
      continue;
    }
    for (const [field, expected] of Object.entries(want)) {
      const actual = got[field];
      if (actual === undefined) {
        diffs.push({id: part.name, field, expected, actual: 'なし', reason: 'missing-value'});
      } else if (POSITION.has(field)) {
        if (Math.abs(actual - expected) > tol.positionPx) diffs.push({id: part.name, field, expected, actual, reason: 'position'});
      } else if (SIZE.has(field)) {
        const exact = EXACT.has(field) || expected <= 2;
        // Mixed corners or sides arrive as a string such as '4/4/0/0', which never matches.
        if (typeof actual !== 'number' || Math.abs(actual - expected) > (exact ? 0 : tol.sizePx)) diffs.push({id: part.name, field, expected, actual, reason: 'size'});
      } else if (COLOR.has(field)) {
        const a = rgb(actual);
        const e = rgb(expected);
        if (!a || !e) {
          if (actual !== expected) diffs.push({id: part.name, field, expected, actual, reason: 'color'});
        } else if (a.some((v, i) => Math.abs(v - e[i]) > tol.colorEachChannel)) {
          diffs.push({id: part.name, field, expected, actual, reason: 'color'});
        }
      } else if (actual !== expected) {
        diffs.push({id: part.name, field, expected, actual, reason: 'value'});
      }
    }
    if (part.stroke === undefined && (got.stroke_width ?? 0) !== 0) {
      diffs.push({id: part.name, field: 'stroke_width', expected: 'なし', actual: got.stroke_width, reason: 'extra'});
    }
    if (part.radius === undefined && (got.radius ?? 0) !== 0) {
      diffs.push({id: part.name, field: 'radius', expected: 'なし', actual: got.radius, reason: 'extra'});
    }
    if (part.shadow === undefined && hasShadow(got.shadow)) {
      diffs.push({id: part.name, field: 'shadow', expected: 'なし', actual: got.shadow, reason: 'extra'});
    }
  }
  for (const id of drawn.keys()) {
    // Layout boxes (flex containers) are named 配置…, and do not count as extra parts.
    if (id.startsWith('配置')) continue;
    if (!specIds.has(id)) diffs.push({id, field: '(部品)', expected: 'なし', actual: id, reason: 'extra'});
  }
  return diffs;
}

// The spec as if it had been drawn exactly: used to test the comparison.
export function specAsDrawn(spec) {
  return spec.parts.map(flatten);
}
