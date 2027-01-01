// Writes spec.json: the values the drawn screen must have, part by part (1280px artboard).
// Text widths depend on the words, so no text width is in the spec; buttons are pinned by their right edge.
// Usage: node make-spec.mjs > spec.json
const NOTICES = [
  {title: '夏季休業のお知らせ', status: '公開中', date: '2026-07-01'},
  {title: 'システムメンテナンスの予定について（7月の作業内容と影響範囲）', status: '公開中', date: '2026-07-02'},
  {title: '新しい申請画面の利用開始', status: '公開中', date: '2026-07-03'},
  {title: '年末年始の窓口対応', status: '下書き', date: '未定'},
  {title: '利用規約の改定', status: '公開中', date: '2026-07-05'},
  {title: 'ログインできないときの確認手順', status: '公開中', date: '2026-07-06'},
  {title: '研修の案内', status: '公開中', date: '2026-07-07'},
  {title: '新機能のテスト公開', status: '下書き', date: '未定'},
  {title: '製品ロードマップの更新', status: '公開中', date: '2026-07-09'},
  {title: 'よくある質問を整理しました', status: '公開中', date: '2026-07-10'},
];

const FONT = {family: 'Noto Sans JP', fontId: 'gfont-noto-sans-jp'};
const text = (o) => ({kind: 'text', ...FONT, ...o});
const box = (o) => ({kind: 'box', ...o});

const parts = [];
parts.push(box({id: 'background', name: '背景', x: 0, y: 0, width: 1280, fill: '#F7F8FA'}));

// Heading row: heading on the left, 新規作成 button pinned to the right edge (1200).
parts.push(text({id: 'heading', name: '見出し', x: 80, y: 34, content: 'お知らせ', size: 24, weight: 700, lineHeight: 32, color: '#1F2933'}));
parts.push(box({id: 'create-button', name: '新規作成ボタン', right: 1200, y: 32, height: 36, radius: 4, fill: '#0B5FA5', text: {fontId: FONT.fontId, content: '新規作成', size: 14, weight: 600, color: '#FFFFFF'}}));

// Search: label, then input 320 wide.
parts.push(text({id: 'search-label', name: '検索欄のラベル', x: 80, y: 92, content: '検索', size: 13, weight: 600, lineHeight: 18, color: '#3E4C59'}));
parts.push(box({id: 'search-input', name: '検索欄', x: 80, y: 116, width: 320, height: 36, fill: '#FFFFFF', stroke: {width: 1, color: '#CBD2D9'}, radius: 4}));

// Count line.
parts.push(text({id: 'count', name: '件数', x: 80, y: 168, content: `${NOTICES.length}件`, size: 13, weight: 400, lineHeight: 18, color: '#52606D'}));

// Table: 1120 wide, header 40, ten rows of 44.
const TABLE = {x: 80, y: 194, width: 1120, height: 40 + 44 * 10};
parts.push(box({id: 'table', name: '表', ...TABLE, fill: '#FFFFFF', stroke: {width: 1, color: '#D9E2EC'}}));
parts.push(box({id: 'table-header', name: '表の見出し行', x: 80, y: 194, width: 1120, height: 40, fill: '#EEF2F6'}));

const COLUMNS = [
  {key: 'title', label: '件名', x: 80, width: 480},
  {key: 'status', label: '状態', x: 560, width: 160},
  {key: 'date', label: '公開日', x: 720, width: 200},
  {key: 'ops', label: '操作', x: 920, width: 280},
];
for (const c of COLUMNS) {
  parts.push(text({id: `header-${c.key}`, name: `見出し（${c.label}）`, x: c.x + 16, y: 205, content: c.label, size: 13, weight: 600, lineHeight: 18, color: '#3E4C59'}));
}

NOTICES.forEach((n, i) => {
  const top = 234 + 44 * i;
  const row = i + 1;
  parts.push(box({id: `row-${row}-line`, name: `${row}行目の下の線`, x: 80, y: top + 43, width: 1120, height: 1, fill: '#E4E7EB'}));
  parts.push(text({id: `row-${row}-title`, name: `${row}行目の件名`, x: 96, y: top + 12, content: n.title, size: 14, weight: 400, lineHeight: 20, color: '#1F2933'}));
  const badge = n.status === '公開中' ? {fill: '#E3F4E8', color: '#1B6E3A'} : {fill: '#EEF2F6', color: '#52606D'};
  parts.push(box({id: `row-${row}-status`, name: `${row}行目の状態の札`, x: 576, y: top + 11, height: 22, radius: 11, fill: badge.fill, text: {fontId: FONT.fontId, content: n.status, size: 12, weight: 600, color: badge.color}}));
  parts.push(text({id: `row-${row}-date`, name: `${row}行目の公開日`, x: 736, y: top + 12, content: n.date, size: 14, weight: 400, lineHeight: 20, color: '#1F2933'}));
  parts.push(box({id: `row-${row}-edit`, name: `${row}行目の編集ボタン`, y: top + 8, height: 28, radius: 4, fill: '#FFFFFF', stroke: {width: 1, color: '#CBD2D9'}, text: {fontId: FONT.fontId, content: '編集', size: 13, weight: 600, color: '#1F2933'}}));
  parts.push(box({id: `row-${row}-delete`, name: `${row}行目の削除ボタン`, right: 1184, y: top + 8, height: 28, radius: 4, fill: '#FFFFFF', stroke: {width: 1, color: '#C81E1E'}, text: {fontId: FONT.fontId, content: '削除', size: 13, weight: 600, color: '#C81E1E'}}));
});

// Pager under the table, right-aligned to 1200. First page: 前へ is grey.
const PAGER_Y = TABLE.y + TABLE.height + 16;
parts.push(box({id: 'pager-next', name: '次へボタン', right: 1200, y: PAGER_Y, height: 32, radius: 4, fill: '#FFFFFF', stroke: {width: 1, color: '#CBD2D9'}, text: {fontId: FONT.fontId, content: '次へ', size: 13, weight: 600, color: '#1F2933'}}));
parts.push(text({id: 'pager-info', name: 'ページ表示', y: PAGER_Y + 7, content: '1 / 3', size: 13, weight: 400, lineHeight: 18, color: '#52606D'}));
parts.push(box({id: 'pager-prev', name: '前へボタン', y: PAGER_Y, height: 32, radius: 4, fill: '#FFFFFF', stroke: {width: 1, color: '#CBD2D9'}, text: {fontId: FONT.fontId, content: '前へ', size: 13, weight: 600, color: '#9AA5B1'}}));

const spec = {
  artboard: {name: 'お知らせ', width: 1280, contentLeft: 80, contentWidth: 1120, contentTop: 32},
  tolerance: {positionPx: 1, sizePx: 1, colorEachChannel: 2},
  parts,
};
process.stdout.write(JSON.stringify(spec, null, 2) + '\n');
