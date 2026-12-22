import { isVoice } from '../../shared/voices';
import { DEFAULT_SETTINGS, db, type Article, type Feedback, type Settings, type Topic } from './db';
import { dayKey } from './refresh';
import { norm } from './text';

export const MAX_TOPICS = 30;

export const splitWords = (s: string) => [...new Set(s.split(/[,、，\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 20);

export async function addTopic(text: string, extra: Partial<Topic> = {}): Promise<Topic> {
  const t = text.trim();
  if (!t) throw new Error('トピック名を入れてください');
  if (t.length > 40) throw new Error('トピック名は40文字までです');
  return db.transaction('rw', db.topics, async () => {
    const all = await db.topics.toArray();
    if (all.length >= MAX_TOPICS) throw new Error(`トピックは${MAX_TOPICS}個までです`);
    if (all.some((x) => norm(x.text) === norm(t))) throw new Error('同じトピックがもうあります');
    const used = new Set(all.map((x) => x.slot));
    const slot = [0, 1, 2].find((i) => !used.has(i)) ?? null; // 空きスロットがあれば入れる
    const topic: Topic = { id: crypto.randomUUID(), related: [], exclude: [], priority: 'normal', createdAt: Date.now(), slot, ...extra, text: t };
    await db.topics.add(topic);
    return topic;
  });
}

export async function editTopic(id: string, patch: Partial<Topic>) {
  const text = patch.text?.trim();
  if (text !== undefined) {
    if (!text) throw new Error('トピック名を入れてください');
    if (text.length > 40) throw new Error('トピック名は40文字までです');
    const same = (await db.topics.toArray()).some((x) => x.id !== id && norm(x.text) === norm(text));
    if (same) throw new Error('同じトピックがもうあります');
    // 名前が変わったら、前の名前で検索した結果との結びつきを外す
    const old = await db.topics.get(id);
    if (old && norm(old.text) !== norm(text)) {
      await db.articles.toCollection().modify((a) => { a.foundBy = a.foundBy.filter((x) => x !== id); });
    }
    patch = { ...patch, text };
  }
  await db.topics.update(id, patch);
}

/** スロットに入れる。先に入っていたトピックは、入れ替わりで元の場所へ動く */
export async function placeTopic(id: string, slot: number | null) {
  await db.transaction('rw', db.topics, async () => {
    const me = await db.topics.get(id);
    if (!me) return;
    if (slot != null) {
      const there = (await db.topics.toArray()).find((t) => t.slot === slot && t.id !== id);
      if (there) await db.topics.update(there.id, { slot: me.slot });
    }
    await db.topics.update(id, { slot });
  });
}

export async function toggleSaved(a: Article): Promise<boolean> {
  return db.transaction('rw', db.saved, db.feedback, async () => {
    if (await db.saved.get(a.id)) {
      await db.saved.delete(a.id);
      const f = await db.feedback.get(a.id);
      if (f?.label === 1 && f.weight === 1) await db.feedback.delete(a.id);
      return false;
    }
    await db.saved.put({ id: a.id, article: a, savedAt: Date.now() });
    const f = await db.feedback.get(a.id);
    if (!f || f.weight < 1) await db.feedback.put(answer(a, 1, 1));
    return true;
  });
}

const answer = (a: Article, label: 0 | 1, weight: number): Feedback => ({
  id: a.id, text: a.title, source: a.source, label, weight, at: Date.now(),
});

/** 明示した答えは重さ2、保存は1、読んだだけは0.3 */
export async function setInterest(a: Article, label: 0 | 1 | null) {
  if (label == null) await db.feedback.delete(a.id);
  else await db.feedback.put(answer(a, label, 2));
}

export async function markRead(a: Article) {
  const now = Date.now();
  await db.transaction('rw', db.reads, db.feedback, async () => {
    if (await db.reads.get(a.id)) return;
    await db.reads.put({ id: a.id, title: a.title, url: a.url, source: a.source, day: dayKey(now), at: now });
    if (!(await db.feedback.get(a.id))) await db.feedback.put(answer(a, 1, 0.3));
  });
}

const BACKUP = ['topics', 'saved', 'reads', 'logs', 'feedback', 'terms', 'notes', 'ja'] as const;

export async function exportData(): Promise<string> {
  const out: Record<string, unknown> = { app: 'news-sokuhou', version: 8, exportedAt: new Date().toISOString() };
  for (const t of BACKUP) out[t] = await db.table(t).toArray();
  // 訳と要約は、保存した記事の分だけ書き出す
  const kept = new Set((out.saved as { id: string }[]).map((s) => s.id));
  for (const t of ['notes', 'ja']) out[t] = (out[t] as { id: string }[]).filter((x) => kept.has(x.id));
  out.settings = (await db.kv.get('settings'))?.value ?? DEFAULT_SETTINGS;
  return JSON.stringify(out, null, 1);
}

const isHttp = (u: unknown) => typeof u === 'string' && /^https?:\/\//i.test(u);
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isArticle = (v: unknown) =>
  isObj(v) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.source === 'string' && isHttp(v.url) &&
  isStrs(v.foundBy) && typeof v.fetchedAt === 'number' && (v.excerpt === null || typeof v.excerpt === 'string') &&
  (v.publishedAt === null || typeof v.publishedAt === 'number') && (v.image === null || isHttp(v.image));

const VALID: Record<(typeof BACKUP)[number], (v: Record<string, unknown>) => boolean> = {
  topics: (v) => typeof v.id === 'string' && typeof v.text === 'string' && isStrs(v.related) && isStrs(v.exclude) &&
    ['high', 'normal', 'low'].includes(v.priority as string) && typeof v.createdAt === 'number' &&
    (v.slot === null || [0, 1, 2].includes(v.slot as number)),
  saved: (v) => typeof v.id === 'string' && isArticle(v.article) && typeof v.savedAt === 'number',
  reads: (v) => typeof v.id === 'string' && typeof v.title === 'string' && isHttp(v.url) && typeof v.source === 'string' &&
    typeof v.day === 'string' && typeof v.at === 'number',
  logs: (v) => typeof v.day === 'string' && isObj(v.topics) && Object.values(v.topics).every((n) => typeof n === 'number'),
  feedback: (v) => typeof v.id === 'string' && typeof v.text === 'string' && typeof v.source === 'string' &&
    (v.label === 0 || v.label === 1) && typeof v.weight === 'number' && typeof v.at === 'number',
  terms: (v) => ['id', 'word', 'reading', 'short', 'detail', 'memo'].every((k) => typeof v[k] === 'string') &&
    typeof v.byAi === 'boolean' && typeof v.at === 'number' && (v.from === null || (isObj(v.from) && typeof v.from.title === 'string' && isHttp(v.from.url))),
  notes: (v) => ['id', 'did', 'found', 'caution'].every((k) => typeof v[k] === 'string') && typeof v.at === 'number',
  ja: (v) => typeof v.id === 'string' && typeof v.title === 'string' && (v.excerpt === undefined || v.excerpt === null || typeof v.excerpt === 'string'),
};

function cleanSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  const d = DEFAULT_SETTINGS;
  const num = (x: unknown, ok: number[], def: number) => (ok.includes(x as number) ? (x as number) : def);
  return {
    sources: isObj(s.sources) ? Object.fromEntries(Object.entries(s.sources).filter(([, b]) => typeof b === 'boolean')) as Record<string, boolean> : d.sources,
    google: ['fill', 'always', 'off'].includes(s.google as string) ? (s.google as Settings['google']) : d.google,
    custom: Array.isArray(s.custom)
      ? s.custom.filter((c) => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.url === 'string' && c.url.startsWith('https://')).slice(0, 20)
      : d.custom,
    keepDays: num(s.keepDays, [3, 7, 14], d.keepDays),
    refreshMin: num(s.refreshMin, [15, 30, 60, 0], d.refreshMin),
    learn: typeof s.learn === 'boolean' ? s.learn : d.learn,
    shelves: isObj(s.shelves) ? Object.fromEntries(Object.entries(s.shelves).filter(([, b]) => typeof b === 'boolean')) as Record<string, boolean> : d.shelves,
    voice: isVoice(s.voice) ? s.voice : d.voice,
  };
}

/** 書き出したデータに置き換える。全部を確かめてから書くので、途中で失敗しても今のデータは残る */
export async function importData(raw: string) {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('ファイルを読めませんでした');
  }
  if (!isObj(data) || data.app !== 'news-sokuhou') throw new Error('このアプリのバックアップではありません');
  const tables = new Map<string, unknown[]>();
  for (const t of BACKUP) {
    const rows = data[t] ?? [];
    if (!Array.isArray(rows) || !rows.every((r) => isObj(r) && VALID[t](r))) throw new Error('バックアップの中身が壊れています');
    tables.set(t, rows);
  }
  const slots = (tables.get('topics') as Topic[]).map((t) => t.slot).filter((s) => s != null);
  if (new Set(slots).size !== slots.length) throw new Error('バックアップの中身が壊れています');
  await db.transaction('rw', [...BACKUP.map((t) => db.table(t)), db.kv], async () => {
    for (const t of BACKUP) {
      await db.table(t).clear();
      await db.table(t).bulkPut(tables.get(t)!);
    }
    await db.kv.put({ key: 'settings', value: cleanSettings((data as Record<string, unknown>).settings) });
  });
}

export async function eraseAll() {
  await db.transaction('rw', db.tables, () => Promise.all(db.tables.map((t) => t.clear())));
}
