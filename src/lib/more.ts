import type { SearchKeys } from '../../shared/types';
import { askAi, getPass } from './ai';
import { db, type Article, type More, type NewsLink } from './db';
import { fetchFeed, store, toArticle } from './refresh';
import { norm, tokenize } from './text';
import { translateText, translatorState, untranslated } from './translate';

const LINKS = 5;

/** AIを使えない時の検索語。見出しの長い単語ほど、話題を表しやすいとみなす */
export function plainWordsOf(title: string, n: number): string {
  const seen = new Map<string, number>();
  tokenize(title).forEach((w, i) => { if (!seen.has(w)) seen.set(w, i); });
  return [...seen.keys()]
    .sort((a, b) => b.length - a.length || seen.get(a)! - seen.get(b)!)
    .slice(0, n)
    .sort((a, b) => seen.get(a)! - seen.get(b)!)
    .join(' ');
}

async function findKeys(a: Article): Promise<SearchKeys> {
  const raw = untranslated(a);
  if (await getPass()) return askAi({ task: 'keys', title: raw.title, excerpt: raw.excerpt?.slice(0, 600) ?? null });
  const foreign = a.lang === 'en';
  if (!foreign && (await translatorState('ja-en')) === 'none') {
    throw new Error('設定で「AIの合言葉」を入れると使えます');
  }
  const ja = foreign && !a.original ? '' : plainWordsOf(a.title, 3);
  const en = foreign ? plainWordsOf(raw.title, 4) : (await translateText(ja, 'ja-en')).replace(/[.。]$/, '');
  return { ja: ja || plainWordsOf(raw.title, 2), en, paper: plainWordsOf(en, 2), field: 'epmc' };
}

async function moreOf(a: Article): Promise<More> {
  return (await db.more.get(a.id)) ?? { id: a.id, keys: await findKeys(a), news: null, papers: null, at: Date.now() };
}

/** 検索結果から、話題の合う見出しだけを残す。開いている記事そのものは除く */
export function relevant(items: NewsLink[], words: string, self: string[]): NewsLink[] {
  const keys = norm(words).split(/\s+/).filter((w) => w.length > 1);
  const mine = new Set(self.map((t) => norm(t).replace(/\s+/g, '')));
  const seen = new Set<string>();
  const need = Math.min(2, keys.length);
  return items.filter((i) => {
    const t = norm(i.title), k = t.replace(/\s+/g, '');
    if (mine.has(k) || seen.has(k) || keys.filter((w) => t.includes(w)).length < need) return false;
    seen.add(k);
    return true;
  }).slice(0, LINKS);
}

/** 国内と海外の報道を探して、見出しの違いをまとめる */
export async function compareNews(a: Article): Promise<More> {
  const m = await moreOf(a);
  if (m.news) return m;
  const link = (i: { title: string; url: string; source: string; publishedAt: number | null }): NewsLink => ({ title: i.title, url: i.url, source: i.source, at: i.publishedAt });
  const [h, w] = await Promise.all([
    fetchFeed(`q=${encodeURIComponent(m.keys.ja)}`), fetchFeed(`en=${encodeURIComponent(m.keys.en)}`),
  ]);
  const self = [a.title, a.original?.title ?? ''];
  const home = relevant(h.items.map(link), m.keys.ja, self);
  let abroad = relevant(w.items.map(link), m.keys.en, self);

  // くらべる時は、開いている記事も自分の側に数える
  const mine = a.original?.title ?? a.title;
  const homeTitles = [...(a.lang === 'en' ? [] : [mine]), ...home.map((x) => x.title)];
  const abroadTitles = [...(a.lang === 'en' ? [mine] : []), ...abroad.map((x) => x.title)];
  const compared = (await getPass()) && homeTitles.length && abroadTitles.length
    ? await askAi({ task: 'compare', home: homeTitles, abroad: abroadTitles }) : null;

  if ((await translatorState()) === 'ready') {
    abroad = await Promise.all(abroad.map(async (x) => ({ ...x, title: await translateText(x.title) })));
  }
  const done: More = { ...m, news: { home, abroad, compared }, at: Date.now() };
  await db.more.put(done);
  return done;
}

/** 関係する論文を探す。見つからなければ、言葉を減らしてもう一度だけ探す */
export async function relatedPapers(a: Article): Promise<More> {
  const m = await moreOf(a);
  if (m.papers) return m;
  let items: Awaited<ReturnType<typeof fetchFeed>>['items'] = [];
  const words = m.keys.paper.split(' ').filter(Boolean);
  for (const q of words.length ? [words, ...(words.length > 1 ? [words.slice(0, -1)] : [])] : []) {
    items = (await fetchFeed(`q=${encodeURIComponent(q.join(' '))}&from=${m.keys.field}&related=1`, 'papers')).items;
    if (items.length) break;
  }
  const now = Date.now();
  const rows = items.slice(0, 3).map((i) => toArticle(i, now, [], { lang: 'en', kind: 'paper', shelves: ['search'], authors: i.authors, preprint: i.preprint }));
  if (rows.length) await store(rows);
  const done: More = { ...m, papers: rows.map((r) => r.id), at: now };
  await db.more.put(done);
  return done;
}
