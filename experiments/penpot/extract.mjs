// Turns the layer tree read from Penpot (dump.js) into the flat parts that compare.mjs takes.
// Rules:
// - Only shapes inside the named artboard are parts; x and y are relative to it.
// - Layout boxes (names starting with 配置) are not parts, but their children are.
// - In a part that has a text in the spec (buttons, badges), the first text layer is that part's text,
//   whatever it is called. It is not an extra part. A second text layer is.
// - Hidden shapes and top-level shapes outside the artboard are listed apart, not compared.
const LAYOUT = '配置';

const round = (v) => Math.round(v * 100) / 100;
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? v : Number(v));

function colour(hex, opacity) {
  if (!hex) return undefined;
  const c = hex.toUpperCase();
  return opacity === undefined || opacity === null || opacity >= 1 ? c : `${c}@${round(opacity)}`;
}

const firstFill = (s) =>
  Array.isArray(s.fills) && s.fills.length ? colour(s.fills[0].fillColor, (s.fills[0].fillOpacity ?? 1) * (s.opacity ?? 1)) : undefined;

// Penpot gives line height as a multiplier. Px values within 0.1px of a whole number snap to it (1.38 x 13 = 17.94).
function lineHeightPx(multiplier, size) {
  const px = Number(multiplier) * Number(size);
  if (Number.isNaN(px)) return multiplier;
  return Math.abs(px - Math.round(px)) <= 0.1 ? Math.round(px) : round(px);
}

function radiusOf(s) {
  if (s.corners && new Set(s.corners).size > 1) return s.corners.join('/');
  return s.radius ?? s.corners?.[0] ?? 0;
}

function textValues(t) {
  return {
    content: t.characters,
    size: num(t.fontSize),
    weight: num(t.fontWeight),
    color: firstFill(t),
    fontId: t.fontId,
  };
}

function part(s, origin) {
  const p = {name: s.name, x: round(s.x - origin.x), y: round(s.y - origin.y), width: round(s.width), height: round(s.height)};
  p.right = round(s.x - origin.x + s.width);
  p.radius = radiusOf(s);
  if (s.type === 'text') {
    Object.assign(p, textValues(s), {lineHeight: lineHeightPx(s.lineHeight, s.fontSize)});
  } else if (firstFill(s) !== undefined) {
    p.fill = firstFill(s);
  }
  const stroke = s.strokes?.[0];
  if (stroke) {
    const sides = stroke.sides;
    p.stroke_width = sides && new Set(sides).size > 1 ? sides.join('/') : stroke.strokeWidth;
    p.stroke = colour(stroke.strokeColor, stroke.strokeOpacity);
  }
  const shadows = (s.shadows ?? []).filter((sh) => !sh.hidden);
  if (shadows.length) p.shadow = shadows;
  return p;
}

// roots: the top-level shapes of one page. textParts: names of the parts that have a text in the spec.
export function extract(roots, {artboard, textParts}) {
  const withText = new Set(textParts);
  const result = {artboard: null, parts: [], hidden: [], outside: []};
  const board = roots.find((s) => s.name === artboard && s.type === 'board');
  result.outside = roots.filter((s) => s !== board).map((s) => s.name);
  if (!board) return result;
  result.artboard = {width: round(board.width), height: round(board.height), fill: firstFill(board)};

  // owner: the part with a spec text that is still waiting for its text layer.
  const walk = (shape, owner) => {
    if (shape.hidden) {
      result.hidden.push(shape.name);
      return;
    }
    let next = owner;
    if (shape.type === 'text' && owner && !owner.done) {
      owner.done = true;
      Object.assign(owner.part, textValues(shape));
      return;
    }
    if (!shape.name.startsWith(LAYOUT)) {
      const p = part(shape, board);
      result.parts.push(p);
      next = withText.has(shape.name) && shape.type !== 'text' ? {part: p, done: false} : null;
    }
    for (const child of shape.children ?? []) walk(child, next);
  };
  for (const child of board.children ?? []) walk(child, null);
  return result;
}
