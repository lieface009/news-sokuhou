import { SOURCES } from '../../shared/sources';
import type { FeedError, FeedItem, FeedResponse } from '../../shared/types';
import { articleId, canonicalUrl, db, getSettings, type Article, type Topic } from './db';
import { matchTopic } from './rank';

export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
  at: number;
}

export interface RefreshResult {
  added: number;
  statuses: SourceStatus[];
}

const ENOUGH = 8; // 公式RSSでこれだけ見つかれば、Googleニュースには聞かない

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function fetchFeed(query: string): Promise<FeedResponse> {
  const res = await fetch(`/api/feed?${query}`, { signal: AbortSignal.timeout(16000) });
  const body = (await res.json().catch(() => null)) as FeedResponse | FeedError | null;
  if (!body || 'error' in body) throw new Error(body?.error ?? `取得できませんでした（${res.status}）`);
  return body;
}

const toArticle = (i: FeedItem, now: number, foundBy: string[]): Article => ({
  id: articleId(i.url), title: i.title, url: canonicalUrl(i.url), source: i.source, excerpt: i.excerpt,
  // 未来の時刻は配信元の誤りなので、今に合わせる
  publishedAt: i.publishedAt == null ? null : Math.min(i.publishedAt, now),
  image: i.image, fetchedAt: now, foundBy,
});

/** 同じidの記事は1つにまとめる。前からある記事の取得時刻は変えない */
async function store(incoming: Article[]): Promise<number> {
  const merged = new Map<string, Article>();
  for (const a of incoming) {
    const prev = merged.get(a.id);
    merged.set(a.id, prev ? { ...prev, foundBy: [...new Set([...prev.foundBy, ...a.foundBy])] } : a);
  }
  const rows = [...merged.values()];
  return db.transaction('rw', db.articles, async () => {
    const old = await db.articles.bulkGet(rows.map((a) => a.id));
    let added = 0;
    await db.articles.bulkPut(rows.map((a, i) => {
      const o = old[i];
      if (!o) {
        added++;
        return a;
      }
      return { ...a, fetchedAt: o.fetchedAt, publishedAt: a.publishedAt ?? o.publishedAt,
        foundBy: [...new Set([...o.foundBy, ...a.foundBy])] };
    }));
    return added;
  });
}

async function logDay(slots: Topic[], now: number) {
  if (!slots.length) return;
  const today = dayKey(now);
  const recent = (await db.articles.toArray()).filter((a) => dayKey(a.publishedAt ?? a.fetchedAt) === today);
  await db.transaction('rw', db.logs, async () => {
    const log = (await db.logs.get(today)) ?? { day: today, topics: {} };
    for (const t of slots) {
      log.topics[t.text] = Math.max(log.topics[t.text] ?? 0, recent.filter((a) => matchTopic(a, t)).length);
    }
    await db.logs.put(log);
  });
}

let running: Promise<RefreshResult> | null = null;

export function refresh(): Promise<RefreshResult> {
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run(): Promise<RefreshResult> {
  const settings = await getSettings();
  const now = Date.now();
  const slots = (await db.topics.toArray()).filter((t) => t.slot != null).sort((a, b) => a.slot! - b.slot!);
  const statuses: SourceStatus[] = [];
  const fresh = (i: FeedItem) => i.publishedAt == null || now - i.publishedAt < settings.keepDays * 86400e3;

  const load = async (id: string, name: string, query: string, foundBy: string[] = []): Promise<Article[]> => {
    try {
      const items = (await fetchFeed(query)).items.filter(fresh);
      statuses.push({ id, name, ok: true, count: items.length, at: now });
      return items.map((i) => toArticle(i, now, foundBy));
    } catch (e) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      statuses.push({ id, name, ok: false, count: 0, at: now,
        error: offline ? 'オフラインです' : e instanceof Error && /[ぁ-ん]/.test(e.message) ? e.message : 'つながりませんでした' });
      return [];
    }
  };

  const official = await Promise.all([
    ...SOURCES.filter((s) => settings.sources[s.id] !== false).map((s) => load(s.id, s.name, `src=${s.id}`)),
    ...settings.custom.map((c) => load(c.id, c.name, `url=${encodeURIComponent(c.url)}`)),
  ]);
  const articles = official.flat();

  if (settings.google !== 'off') {
    const thin = slots.filter((t) => settings.google === 'always' || articles.filter((a) => matchTopic(a, t)).length < ENOUGH);
    const jobs = thin.map((t) => load(`google:${t.id}`, `Googleニュース「${t.text}」`, `q=${encodeURIComponent(t.text)}`, [t.id]));
    if (!slots.length) jobs.push(load('google:top', 'Googleニュース 主要', 'top=1'));
    articles.push(...(await Promise.all(jobs)).flat());
  }

  const added = await store(articles);
  // 古い記事を片付ける。保存した記事は別の表に丸ごと写してあるので消えない
  await db.articles.where('fetchedAt').below(now - settings.keepDays * 86400e3).delete();
  await logDay(slots, now);
  await db.kv.put({ key: 'status', value: statuses });
  if (statuses.some((s) => s.ok)) await db.kv.put({ key: 'lastFetch', value: now });
  return { added, statuses };
}
