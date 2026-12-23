import { SHELF_FEEDS } from '../shared/shelves.js';
import { SOURCES, googleSearchEnUrl, googleSearchUrl, googleTopUrl } from '../shared/sources.js';
import type { FeedError, FeedResponse } from '../shared/types.js';
import { parseFeed, toText } from './_lib/parseFeed.js';
import { FetchError, safeFetch } from './_lib/safeFetch.js';

/** Vercelの設定：最長15秒で打ち切る */
export const config = { maxDuration: 15 };

function json(body: FeedResponse | FeedError, status: number, cache: string) {
  return Response.json(body, { status, headers: { 'cache-control': cache, 'x-content-type-options': 'nosniff' } });
}

/** ?src=配信元のid ／ ?q=検索語 ／ ?en=英語の検索語 ／ ?top=1 ／ ?url=自分で足したRSS のどれか1つ */
export function resolveTarget(params: URLSearchParams): { url: string; name?: string; titleOnly?: boolean } | null {
  const src = params.get('src');
  if (src) {
    const own = SOURCES.find((s) => s.id === src);
    if (own) return { url: own.url, name: own.name };
    const def = SHELF_FEEDS.find((s) => s.id === src);
    return def ? { url: def.url, name: def.name, titleOnly: def.titleOnly } : null;
  }
  const q = params.get('q')?.trim();
  if (q) return q.length <= 60 ? { url: googleSearchUrl(q) } : null;
  const en = params.get('en')?.trim();
  if (en) return en.length <= 100 ? { url: googleSearchEnUrl(en) } : null;
  if (params.get('top')) return { url: googleTopUrl() };
  const url = params.get('url');
  return url && url.length <= 500 ? { url } : null;
}

export async function GET(request: Request): Promise<Response> {
  const target = resolveTarget(new URL(request.url, 'http://localhost').searchParams);
  if (!target) return json({ error: '取得先の指定が正しくありません' }, 400, 'no-store');
  try {
    const { body, contentType } = await safeFetch(target.url);
    const feed = parseFeed(toText(body, contentType), target.name);
    if (target.titleOnly) feed.items = feed.items.map((i) => ({ ...i, excerpt: null }));
    // 10分は同じ結果を使い回し、配信元への負担を減らす
    return json({ ...feed, items: feed.items.slice(0, 100) }, 200, 'public, s-maxage=600, stale-while-revalidate=1800');
  } catch (e) {
    const known = e instanceof FetchError || (e instanceof Error && e.message.startsWith('RSS'));
    if (!known) console.error('[feed]', target.url, e);
    return json({ error: known ? (e as Error).message : '配信元につながりませんでした' }, 502, 'no-store');
  }
}
