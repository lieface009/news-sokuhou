import { SHELVES } from '../shared/shelves.js';
import type { FeedError, FeedItem, FeedResponse } from '../shared/types.js';
import { dateOf, decode, parseArxiv, stripHtml, toText } from './_lib/parseFeed.js';
import { FetchError, safeFetch } from './_lib/safeFetch.js';

export const config = { maxDuration: 20 };

const json = (body: FeedResponse | FeedError, status: number, cache: string) =>
  Response.json(body, { status, headers: { 'cache-control': cache, 'x-content-type-options': 'nosniff' } });

const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/** 検索の命令に使われる記号を外し、言葉として探す */
export const plainWords = (q: string) => q.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\b(AND|OR|NOT)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** 本文まで探すと関係の薄い論文が混ざるので、題と概要だけを探す */
export const inAbstract = (q: string) => q.split(' ').map((w) => `TITLE_ABS:"${w}"`).join(' AND ');

export function epmcUrl(query: string, now: number, days: number, size: number, newest = true): string {
  const p = new URLSearchParams({
    query: `(${query}) AND (FIRST_PDATE:[${day(now - days * 86400e3)} TO ${day(now)}]) AND (HAS_ABSTRACT:y)${newest ? ' sort_date:y' : ''}`,
    resultType: 'core', format: 'json', pageSize: String(size),
  });
  return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${p}`;
}

export function arxivUrl(query: string, size: number, newest: boolean): string {
  const p = new URLSearchParams({
    search_query: query, max_results: String(size), sortBy: newest ? 'submittedDate' : 'relevance', sortOrder: 'descending',
  });
  return `https://export.arxiv.org/api/query?${p}`;
}

const NOT_RESEARCH = /^(author |publisher )?(correction|erratum|corrigendum|retraction|retracted|editorial|expression of concern)\b/i;

export function parseEpmc(raw: string): FeedItem[] {
  const data = JSON.parse(raw) as { resultList?: { result?: Record<string, unknown>[] } };
  const seen = new Set<string>(); // 同じ論文の改訂版などが並ぶのを防ぐ
  return (data.resultList?.result ?? []).flatMap((r) => {
    const s = (v: unknown) => (typeof v === 'string' ? v : '');
    // 題や概要の飾りタグは、文字参照（&lt;i&gt;）の形で来ることがあるので、先に戻してから外す
    const plain = (v: unknown) => stripHtml(decode(s(v)));
    const title = plain(r.title).replace(/\.$/, '');
    if (!title || !s(r.source) || !s(r.id) || NOT_RESEARCH.test(title) || seen.has(title.toLowerCase())) return [];
    seen.add(title.toLowerCase());
    const journal = (r.journalInfo as { journal?: { title?: string } } | undefined)?.journal?.title;
    const preprint = r.source === 'PPR';
    return [{
      title,
      url: `https://europepmc.org/article/${encodeURIComponent(s(r.source))}/${encodeURIComponent(s(r.id))}`,
      source: plain(journal) || (preprint ? 'プレプリント' : 'Europe PMC'),
      excerpt: plain(r.abstractText).slice(0, 4000) || null,
      publishedAt: dateOf(s(r.firstPublicationDate)),
      image: null, preprint, authors: plain(r.authorString).split(', ').slice(0, 6).join(', '),
    }];
  });
}

/** ?shelf=分野のid ／ ?q=言葉&from=epmc|arxiv（&related=1 で近い順） */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url, 'http://localhost').searchParams;
  const now = Date.now();
  let from: string, url: string;
  const shelf = SHELVES.find((s) => s.id === params.get('shelf'))?.papers;
  const q = plainWords(params.get('q') ?? '');
  if (shelf) {
    from = shelf.from;
    url = from === 'epmc' ? epmcUrl(shelf.query, now, 21, 25) : arxivUrl(shelf.query, 25, true);
  } else if (q && q.length <= 120) {
    const related = params.has('related'); // 記事に関係する論文：新しさより、近さを優先する
    from = params.get('from') === 'arxiv' ? 'arxiv' : 'epmc';
    url = from === 'epmc' ? epmcUrl(inAbstract(q), now, 365 * (related ? 5 : 2), related ? 8 : 25, !related) : arxivUrl(q.split(' ').map((w) => `all:${w}`).join(' AND '), 25, false);
  } else return json({ error: '探す言葉の指定が正しくありません' }, 400, 'no-store');

  try {
    const { body, contentType } = await safeFetch(url);
    const text = toText(body, contentType);
    const items = from === 'epmc' ? parseEpmc(text) : parseArxiv(text);
    // 論文は1日に何度も増えないので、6時間は同じ結果を使い回す（arXivの「3秒に1回まで」も守りやすくなる）
    return json({ title: '', items }, 200, 'public, s-maxage=21600, stale-while-revalidate=43200');
  } catch (e) {
    if (!(e instanceof FetchError)) console.error('[papers]', url, e);
    return json({ error: e instanceof FetchError ? e.message : '論文サイトにつながりませんでした' }, 502, 'no-store');
  }
}
