// Runs inside Penpot (MCP execute_code): returns the layer tree of one page as plain data for extract.mjs.
// read-penpot.mjs replaces __PAGE__ with the page name.
const page = penpotUtils.getPageByName('__PAGE__');
const dump = (s) => ({
  id: s.id,
  name: s.name,
  type: s.type,
  x: s.x,
  y: s.y,
  width: s.width,
  height: s.height,
  radius: s.borderRadius,
  corners: [s.borderRadiusTopLeft, s.borderRadiusTopRight, s.borderRadiusBottomRight, s.borderRadiusBottomLeft].map((v) => v ?? 0),
  hidden: s.hidden === true || s.visible === false,
  opacity: s.opacity ?? 1,
  fills: Array.isArray(s.fills) ? s.fills.map((f) => ({fillColor: f.fillColor, fillOpacity: f.fillOpacity})) : s.fills,
  strokes: (s.strokes ?? [])
    .filter((k) => k.strokeStyle !== 'none')
    .map((k) => ({
      strokeColor: k.strokeColor,
      strokeOpacity: k.strokeOpacity,
      strokeWidth: k.strokeWidth,
      sides: k.strokeWidthType === 'multiple' ? [k.strokeWidthTop, k.strokeWidthRight, k.strokeWidthBottom, k.strokeWidthLeft] : undefined,
    })),
  shadows: (s.shadows ?? []).map((h) => ({hidden: h.hidden, blur: h.blur, offsetX: h.offsetX, offsetY: h.offsetY})),
  ...(s.type === 'text'
    ? {characters: s.characters, fontId: s.fontId, fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight}
    : {}),
  tokens: s.tokens,
  instance: s.isComponentInstance?.() === true,
  layout: s.flex ? 'flex' : s.grid ? 'grid' : undefined,
  children: s.children?.map(dump),
});
return page ? {page: page.name, roots: page.root.children.map(dump)} : {page: null, roots: []};
