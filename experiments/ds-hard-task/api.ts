// お知らせの読み書き。通信の代わりに、少し待ってから返す。
export type Status = '公開中' | '下書き';
export type Notice = {
  id: number;
  title: string;
  status: Status;
  /** 2026-07-01 の形。決まっていなければ null */
  publishOn: string | null;
  body: string;
};
export type NoticeInput = Omit<Notice, 'id'>;

/** duplicate は同じ件名があるとき、network は通信に失敗したとき */
export class ApiError extends Error {
  code: 'duplicate' | 'network';
  constructor(code: 'duplicate' | 'network') {
    super(code);
    this.code = code;
  }
}

type Action = 'list' | 'save' | 'delete';
// 確認スクリプトが失敗を起こすための窓口。画面のコードからは使わない。
type TestHook = {fail: Partial<Record<Action, number>>; calls: Action[]};
const hook: TestHook = ((window as unknown as {__noticeTest?: TestHook}).__noticeTest ??= {
  fail: {},
  calls: [],
});

let notices: Notice[] = seed();
let nextId = notices.length + 1;

async function request(action: Action, ms: number) {
  hook.calls.push(action);
  await new Promise((resolve) => setTimeout(resolve, ms));
  const rest = hook.fail[action] ?? 0;
  if (rest > 0) {
    hook.fail[action] = rest - 1;
    throw new ApiError('network');
  }
}

function assertUnique(title: string, id?: number) {
  if (notices.some((n) => n.title === title && n.id !== id)) throw new ApiError('duplicate');
}

export async function listNotices(): Promise<Notice[]> {
  await request('list', 300);
  return notices.map((n) => ({...n}));
}

export async function createNotice(input: NoticeInput): Promise<Notice> {
  await request('save', 600);
  assertUnique(input.title);
  const notice = {...input, id: nextId++};
  notices = [notice, ...notices];
  return {...notice};
}

export async function updateNotice(id: number, input: NoticeInput): Promise<Notice> {
  await request('save', 600);
  assertUnique(input.title, id);
  const notice = {...input, id};
  notices = notices.map((n) => (n.id === id ? notice : n));
  return {...notice};
}

export async function deleteNotice(id: number): Promise<void> {
  await request('delete', 300);
  notices = notices.filter((n) => n.id !== id);
}

function seed(): Notice[] {
  return Array.from({length: 23}, (_, i) => {
    const draft = i % 4 === 3;
    return {
      id: i + 1,
      title: `お知らせ${String(i + 1).padStart(2, '0')}${i % 2 === 0 ? 'のご案内' : 'の変更'}`,
      status: draft ? '下書き' : '公開中',
      publishOn: draft ? null : `2026-07-${String(i + 1).padStart(2, '0')}`,
      body: `お知らせ${i + 1}の本文です。`,
    };
  });
}
