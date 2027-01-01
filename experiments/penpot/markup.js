// Runs inside Penpot: the HTML and CSS that Penpot generates for the artboard of one page.
const page = penpotUtils.getPageByName('__PAGE__');
await penpot.openPage(page);
const board = page.root.children.find((s) => s.name === 'お知らせ');
return {
  html: penpot.generateMarkup([board], {type: 'html'}),
  css: penpot.generateStyle([board], {type: 'css', withPrelude: true, includeChildren: true}),
};
