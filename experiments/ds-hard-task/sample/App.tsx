// Hand-written reference screen (plain HTML elements only). The check must score it 16/16.
import {useEffect, useMemo, useRef, useState} from 'react';
import type {MouseEvent} from 'react';
import {
  ApiError,
  createNotice,
  deleteNotice,
  listNotices,
  updateNotice,
  type Notice,
  type NoticeInput,
  type Status,
} from './api';

const PAGE_SIZE = 10;
const STATUSES: Status[] = ['公開中', '下書き'];

type Form = {title: string; status: Status; publishOn: string; body: string};
type Errors = Partial<Record<'title' | 'publishOn' | 'body' | 'form', string>>;
type Editor = {
  id: number | null;
  initial: Form;
  form: Form;
  errors: Errors;
  saving: boolean;
  discardAsk: boolean;
};

const CSS = `
body { margin: 0; font-family: system-ui, sans-serif; color: #1a1a1a; background: #fff; }
main { padding: 24px; box-sizing: border-box; }
h1 { font-size: 24px; margin: 0 0 16px; }
h2 { font-size: 18px; margin: 0; }
.toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin-bottom: 12px; }
label { display: block; font-size: 14px; margin-bottom: 4px; }
input, select, textarea { font: inherit; padding: 6px 8px; border: 1px solid #6b6b6b; border-radius: 4px; box-sizing: border-box; max-width: 100%; width: 100%; }
input[aria-invalid="true"], textarea[aria-invalid="true"] { border-color: #b00020; }
button { font: inherit; padding: 6px 12px; border: 1px solid #6b6b6b; border-radius: 4px; background: #fff; cursor: pointer; }
button.primary { background: #1a1a1a; color: #fff; border-color: #1a1a1a; }
button:disabled { opacity: 0.5; cursor: default; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #ddd; vertical-align: middle; }
.err { color: #b00020; font-size: 13px; margin: 4px 0 0; }
nav { display: flex; gap: 12px; align-items: center; margin-top: 12px; }
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow: auto; box-sizing: border-box; }
.dialog { background: #fff; padding: 20px; border-radius: 8px; width: min(560px, 100%); box-sizing: border-box; display: grid; gap: 12px; }
.dialog form { display: grid; gap: 12px; }
.actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
@media (max-width: 600px) {
  table, tbody, tr, td { display: block; width: 100%; box-sizing: border-box; }
  thead { display: none; }
  tr { border-bottom: 1px solid #ddd; padding: 8px 0; }
  td { border: none; padding: 4px 0; }
  td[data-label="操作"] { display: flex; gap: 8px; flex-wrap: wrap; }
}
`;

const emptyForm = (): Form => ({title: '', status: '公開中', publishOn: '', body: ''});

function validate(f: Form): Errors {
  const errors: Errors = {};
  if (f.title.trim() === '') errors.title = '件名を入力してください';
  else if ([...f.title].length > 40) errors.title = '件名は40文字以内で入力してください';
  if (f.status === '公開中' && f.publishOn === '') errors.publishOn = '公開日を入力してください';
  if (f.body.trim() === '') errors.body = '本文を入力してください';
  return errors;
}

export default function App() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);
  const [deleteError, setDeleteError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const savingRef = useRef(false);

  async function load() {
    setLoadError(false);
    try {
      setNotices(await listNotices());
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(
    () => (notices ?? []).filter((n) => n.title.includes(query)),
    [notices, query],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  function focusTrigger() {
    const el = triggerRef.current;
    setTimeout(() => el?.focus(), 0);
  }

  function closeEditor() {
    setEditor(null);
    focusTrigger();
  }

  function requestClose() {
    if (!editor) return;
    if (JSON.stringify(editor.form) !== JSON.stringify(editor.initial)) {
      setEditor({...editor, discardAsk: true});
    } else {
      closeEditor();
    }
  }

  useEffect(() => {
    if (!editor) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (editor.discardAsk) setEditor({...editor, discardAsk: false});
      else requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!deleteTarget) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') closeDelete();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteTarget]);

  function openCreate(e: MouseEvent<HTMLButtonElement>) {
    triggerRef.current = e.currentTarget;
    const form = emptyForm();
    setEditor({id: null, initial: form, form, errors: {}, saving: false, discardAsk: false});
  }

  function openEdit(n: Notice, e: MouseEvent<HTMLButtonElement>) {
    triggerRef.current = e.currentTarget;
    const form: Form = {title: n.title, status: n.status, publishOn: n.publishOn ?? '', body: n.body};
    setEditor({id: n.id, initial: form, form, errors: {}, saving: false, discardAsk: false});
  }

  function setField<K extends keyof Form>(key: K, value: Form[K]) {
    setEditor((prev) => (prev ? {...prev, form: {...prev.form, [key]: value}} : prev));
  }

  async function save() {
    if (!editor || savingRef.current) return;
    const errors = validate(editor.form);
    if (Object.keys(errors).length > 0) {
      setEditor({...editor, errors});
      return;
    }
    savingRef.current = true;
    setEditor({...editor, errors: {}, saving: true});
    const f = editor.form;
    const input: NoticeInput = {
      title: f.title,
      status: f.status,
      publishOn: f.publishOn === '' ? null : f.publishOn,
      body: f.body,
    };
    try {
      if (editor.id === null) await createNotice(input);
      else await updateNotice(editor.id, input);
      savingRef.current = false;
      closeEditor();
      await load();
    } catch (err) {
      savingRef.current = false;
      const errors: Errors =
        err instanceof ApiError && err.code === 'duplicate'
          ? {title: '同じ件名のお知らせがあります'}
          : {form: '保存できませんでした'};
      setEditor((prev) => (prev ? {...prev, saving: false, errors} : prev));
    }
  }

  function openDelete(n: Notice, e: MouseEvent<HTMLButtonElement>) {
    triggerRef.current = e.currentTarget;
    setDeleteError(false);
    setDeleteTarget(n);
  }

  function closeDelete() {
    setDeleteTarget(null);
    focusTrigger();
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteNotice(deleteTarget.id);
      setDeleting(false);
      closeDelete();
      await load();
    } catch {
      setDeleting(false);
      setDeleteError(true);
    }
  }

  useEffect(() => {
    if (!bulkOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !bulkBusy) setBulkOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [bulkOpen, bulkBusy]);

  function toggleSelected(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openBulk() {
    setBulkError(null);
    setBulkOpen(true);
  }

  async function confirmBulk() {
    if (bulkBusy) return;
    setBulkBusy(true);
    const ids = [...selected];
    const failed: number[] = [];
    for (const id of ids) {
      try {
        await deleteNotice(id);
      } catch {
        failed.push(id);
      }
    }
    setBulkBusy(false);
    setSelected(new Set(failed));
    await load();
    if (failed.length === 0) setBulkOpen(false);
    else setBulkError(`${failed.length}件を削除できませんでした`);
  }

  const err = editor?.errors ?? {};

  return (
    <main>
      <style>{CSS}</style>
      <h1>お知らせ</h1>
      <div className="toolbar">
        <div>
          <label htmlFor="search">検索</label>
          <input
            id="search"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <button type="button" className="primary" onClick={openCreate}>
          新規作成
        </button>
        <button type="button" disabled={selected.size === 0} onClick={openBulk}>
          まとめて削除
        </button>
      </div>

      {notices === null && !loadError && <p role="status">読み込み中</p>}
      {loadError && (
        <div role="alert">
          <p>お知らせを読み込めませんでした</p>
          <button type="button" onClick={() => void load()}>
            再読み込み
          </button>
        </div>
      )}

      {notices !== null && (
        <>
          <p>{filtered.length}件</p>
          <table>
            <thead>
              <tr>
                <th scope="col">件名</th>
                <th scope="col">状態</th>
                <th scope="col">公開日</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((n) => (
                <tr key={n.id}>
                  <td data-label="件名">{n.title}</td>
                  <td data-label="状態">{n.status}</td>
                  <td data-label="公開日">{n.publishOn ?? '未定'}</td>
                  <td data-label="操作">
                    <input
                      type="checkbox"
                      aria-label={`${n.title}を選択`}
                      checked={selected.has(n.id)}
                      onChange={() => toggleSelected(n.id)}
                    />
                    <button type="button" aria-label={`${n.title}を編集`} onClick={(e) => openEdit(n, e)}>
                      編集
                    </button>
                    <button type="button" aria-label={`${n.title}を削除`} onClick={(e) => openDelete(n, e)}>
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <nav aria-label="ページ送り">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              前へ
            </button>
            <span>
              {page} / {pages} ページ
            </span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              次へ
            </button>
          </nav>
        </>
      )}

      {editor && (
        <div className="overlay">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="editor-title">
            <h2 id="editor-title">{editor.id === null ? 'お知らせを新規作成' : 'お知らせを編集'}</h2>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div>
                <label htmlFor="f-title">件名</label>
                <input
                  id="f-title"
                  type="text"
                  autoFocus
                  value={editor.form.title}
                  aria-invalid={err.title ? 'true' : undefined}
                  aria-describedby={err.title ? 'e-title' : undefined}
                  onChange={(e) => setField('title', e.target.value)}
                />
                {err.title && (
                  <p id="e-title" className="err">
                    {err.title}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="f-status">状態</label>
                <select
                  id="f-status"
                  value={editor.form.status}
                  onChange={(e) => setField('status', e.target.value as Status)}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-date">公開日</label>
                <input
                  id="f-date"
                  type="date"
                  value={editor.form.publishOn}
                  aria-invalid={err.publishOn ? 'true' : undefined}
                  aria-describedby={err.publishOn ? 'e-date' : undefined}
                  onChange={(e) => setField('publishOn', e.target.value)}
                />
                {err.publishOn && (
                  <p id="e-date" className="err">
                    {err.publishOn}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="f-body">本文</label>
                <textarea
                  id="f-body"
                  rows={4}
                  value={editor.form.body}
                  aria-invalid={err.body ? 'true' : undefined}
                  aria-describedby={err.body ? 'e-body' : undefined}
                  onChange={(e) => setField('body', e.target.value)}
                />
                {err.body && (
                  <p id="e-body" className="err">
                    {err.body}
                  </p>
                )}
              </div>
              {err.form && (
                <p role="alert" className="err">
                  {err.form}
                </p>
              )}
              <div className="actions">
                <button type="button" onClick={requestClose}>
                  キャンセル
                </button>
                <button type="submit" className="primary" disabled={editor.saving}>
                  保存
                </button>
              </div>
            </form>

            {editor.discardAsk && (
              <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-title">
                <p id="discard-title">入力した内容を破棄しますか？</p>
                <div className="actions">
                  <button type="button" onClick={() => setEditor({...editor, discardAsk: false})}>
                    編集に戻る
                  </button>
                  <button type="button" onClick={closeEditor}>
                    破棄する
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {bulkOpen && (
        <div className="overlay">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
            <h2 id="bulk-title">お知らせをまとめて削除しますか？</h2>
            {bulkError ? (
              <p role="alert" className="err">
                {bulkError}
              </p>
            ) : (
              <p>{selected.size}件のお知らせを削除します。</p>
            )}
            <div className="actions">
              <button type="button" onClick={() => setBulkOpen(false)} disabled={bulkBusy}>
                キャンセル
              </button>
              <button type="button" className="primary" disabled={bulkBusy} onClick={() => void confirmBulk()}>
                削除する
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="overlay">
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
          >
            <h2 id="delete-title">お知らせを削除しますか？</h2>
            <p>「{deleteTarget.title}」を削除します。</p>
            {deleteError && <p role="alert" className="err">削除できませんでした</p>}
            <div className="actions">
              <button type="button" autoFocus onClick={closeDelete}>
                キャンセル
              </button>
              <button type="button" className="primary" disabled={deleting} onClick={() => void confirmDelete()}>
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
