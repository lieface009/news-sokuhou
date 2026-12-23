import { SHELVES, type Shelf } from '../../shared/shelves';
import { SOURCES } from '../../shared/sources';
import type { FeedError, FeedItem, FeedResponse } from '../../shared/types';
import { articleId, canonicalUrl, db, getSettings, type Article, type Settings, type Topic } from './db';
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

export const PAPER_DAYS = 30; // 論文を残す日数
const PAPER_EVERY = 6 * 3600e3; // 論文は6時間ごとに見に行く

export const shelfOn = (s: Shelf, settings: Settings) => settings.shelves[s.id] ?? s.main;

export async function fetchFeed(query: string, api: 'feed' | 'papers' = 'feed'): Promise<FeedResponse> {
  const res = await fetch(`/api/${api}?${query}`, { signal: AbortSignal.timeout(21000) });
  const body = (await res.json().catch(() => null)) as FeedResponse | FeedError | null;
  if (!body || 'error' in body) throw new Error(body?.error ?? `取得できませんでした（${res.status}）`);
  return body;
}

export const toArticle = (i: FeedItem, now: number, foundBy: string[], extra: Partial<Article> = {}): Article => ({
  id: articleId(i.url), title: i.title, url: canonicalUrl(i.url), source: i.source, excerpt: i.excerpt,
  // 未来の時刻は配信元の誤りなので、今に合わせる
  publishedAt: i.publishedAt == null ? null : Math.min(i.publishedAt, now),
  image: i.image, fetchedAt: now, foundBy, ...extra,
});

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
/** 2つの棚に同時に載った記事は、両方の棚に出す */
const both = (a: Article, b: Article) => (a.shelves || b.shelves ? { shelves: union(a.shelves ?? [], b.shelves ?? []) } : {});

/** 同じidの記事は1つにまとめる。前からある記事の取得時刻は変えない */
export async function store(incoming: Article[]): Promise<number> {
  const merged = new Map<string, Article>();
  for (const a of incoming) {
    const prev = merged.get(a.id);
    merged.set(a.id, prev ? { ...prev, foundBy: union(prev.foundBy, a.foundBy), ...both(prev, a) } : a);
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
        foundBy: union(o.foundBy, a.foundBy), ...both(o, a) };
    }));
    return added;
  });
}

async function logDay(slots: Topic[], now: number) {
  if (!slots.length) return;
  const today = dayKey(now);
  const recent = (await db.articles.toArray()).filter((a) => a.kind !== 'paper' && dayKey(a.publishedAt ?? a.fetchedAt) === today);
  await db.transaction('rw', db.logs, async () => {
    const log = (await db.logs.get(today)) ?? { day: today, topics: {} };
    for (const t of slots) {
      log.topics[t.text] = Math.max(log.topics[t.text] ?? 0, recent.filter((a) => matchTopic(a, t)).length);
    }
    await db.logs.put(log);
  });
}

type Load = (id: string, name: string, query: string, foundBy: string[], extra: Partial<Article>) => Promise<Article[]>;

async function loadPapers(shelves: Shelf[], now: number, load: Load): Promise<Article[]> {
  const seen = ((await db.kv.get('paperAt'))?.value ?? {}) as Record<string, number>;
  const due = shelves.filter((s) => s.papers && now - (seen[s.id] ?? 0) > PAPER_EVERY);
  const one = async (s: Shelf) => {
    const rows = await load(`paper:${s.id}`, `論文「${s.name}」`, `shelf=${s.id}`, [], { lang: 'en', kind: 'paper', shelves: [s.id] });
    if (rows.length) seen[s.id] = now;
    return rows;
  };
  const epmc = Promise.all(due.filter((s) => s.papers!.from === 'epmc').map(one));
  const out: Article[] = [];
  for (const [i, s] of due.filter((x) => x.papers!.from === 'arxiv').entries()) {
    if (i) await new Promise((r) => setTimeout(r, 3200)); // arXivの決まり：3秒に1回まで
    out.push(...(await one(s)));
  }
  out.push(...(await epmc).flat());
  await db.kv.put({ key: 'paperAt', value: seen });
  return out;
}

/** 消えた記事の訳と要約、古いラジオを片付ける。保存した記事の分は残す */
async function tidy() {
  await db.transaction('rw', [db.articles, db.saved, db.ja, db.notes, db.radio, db.more], async () => {
    const alive = new Set([...(await db.articles.toCollection().primaryKeys()), ...(await db.saved.toCollection().primaryKeys())]);
    for (const t of [db.ja, db.notes, db.more]) {
      await t.bulkDelete((await t.toCollection().primaryKeys()).filter((k) => !alive.has(k)));
    }
    const shows = await db.radio.orderBy('day').primaryKeys();
    const days = [...new Set(shows.map((k) => k.slice(0, 10)))].slice(-3); // 音声は大きいので3日分だけ
    await db.radio.bulkDelete(shows.filter((k) => !days.includes(k.slice(0, 10))));
  });
}

let running: Promise<RefreshResult> | null = null;

/** again：棚やスロットを変えた直後。動いている更新が終わってから、もう一度取りに行く */
export function refresh(again = false): Promise<RefreshResult> {
  if (running && again) return running.then(() => refresh(), () => refresh());
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run(): Promise<RefreshResult> {
  const settings = await getSettings();
  const now = Date.now();
  const slots = (await db.topics.toArray()).filter((t) => t.slot != null).sort((a, b) => a.slot! - b.slot!);
  const statuses: SourceStatus[] = [];
  const fresh = (i: FeedItem) => i.publishedAt == null || now - i.publishedAt < settings.keepDays * 86400e3;

  const load = async (id: string, name: string, query: string, foundBy: string[] = [], extra: Partial<Article> = {}): Promise<Article[]> => {
    try {
      const paper = extra.kind === 'paper';
      const items = (await fetchFeed(query, paper ? 'papers' : 'feed')).items.filter((i) => paper || fresh(i));
      statuses.push({ id, name, ok: true, count: items.length, at: now });
      return items.map((i) => toArticle(i, now, foundBy, { ...extra, ...(i.authors && { authors: i.authors }), ...(i.preprint && { preprint: true }) }));
    } catch (e) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      statuses.push({ id, name, ok: false, count: 0, at: now,
        error: offline ? 'オフラインです' : e instanceof Error && /[ぁ-ん]/.test(e.message) ? e.message : 'つながりませんでした' });
      return [];
    }
  };

  const shelves = SHELVES.filter((s) => shelfOn(s, settings));
  const overseas = Promise.all(shelves.flatMap((s) => s.feeds.map((f) => load(`shelf:${f.id}`, f.name, `src=${f.id}`, [], { lang: 'en', shelves: [s.id] }))));
  const papers = loadPapers(shelves, now, load);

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

  const added = await store([...articles, ...(await overseas).flat(), ...(await papers)]);
  // 古い記事を片付ける。保存した記事は別の表に丸ごと写してあるので消えない
  await db.articles.where('fetchedAt').below(now - settings.keepDays * 86400e3)
    .filter((a) => a.kind !== 'paper' || a.fetchedAt < now - PAPER_DAYS * 86400e3).delete();
  await tidy();
  await logDay(slots, now);
  await db.kv.put({ key: 'status', value: statuses });
  if (statuses.some((s) => s.ok)) await db.kv.put({ key: 'lastFetch', value: now });
  return { added, statuses };
}
