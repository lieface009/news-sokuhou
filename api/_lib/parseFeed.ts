import { XMLParser } from 'fast-xml-parser';
import type { FeedItem, FeedResponse } from '../../shared/types.js';

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false, // 文字参照は decode() で自分で戻す
  trimValues: true,
});

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', yen: '¥', copy: '©', reg: '®', trade: '™',
};

export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

const list = (v: unknown): unknown[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** タグの中の文字を取り出す。CDATA以外は文字参照を1段戻す */
function text(v: unknown): string {
  const first = list(v)[0];
  if (first == null) return '';
  if (typeof first === 'object') return text((first as Node)['#text']);
  return decode(String(first)).trim();
}

export function stripHtml(html: string): string {
  return decode(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/h\d>/gi, '：') // 論文の概要の小見出し
      .replace(/<br\s*\/?>|<\/p>/gi, ' ')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function excerptOf(html: string, title: string): string | null {
  const plain = stripHtml(html).replace(/(続きを読む|Read more|Continue reading|\[…\]|\[\.\.\.\])[.…。→\s]*$/i, '').replace(/The post .{1,300} appeared first on .{1,100}$/, '').trim();
  if (plain.length < 10 || plain === title) return null;
  return plain.length > 240 ? `${plain.slice(0, 239)}…` : plain;
}

export function httpUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(raw, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export function dateOf(...raws: string[]): number | null {
  for (const raw of raws) {
    if (!raw) continue;
    // 時差の書かれていない日時は日本時間とみなす
    const iso = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(raw) ? `${raw.replace(' ', 'T')}+09:00` : raw;
    const t = Date.parse(iso.replace(/\bJST\b/, '+0900'));
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

function imageOf(item: Node, html: string): string | null {
  const candidates: string[] = [];
  for (const key of ['media:content', 'media:thumbnail', 'enclosure']) {
    for (const m of list(item[key])) {
      const node = m as Node;
      const url = decode(String(node['@url'] ?? ''));
      const type = String(node['@type'] ?? '');
      if (url && (key === 'media:thumbnail' || type.startsWith('image') || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(url))) {
        candidates.push(url);
      }
    }
  }
  const tag = html.match(/<img\b[^>]*>/i)?.[0] ?? '';
  const inHtml = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
  const tiny = /(width|height)\s*=\s*["']?1["'\s>]/i.test(tag); // 1px の計測用画像は使わない
  if (inHtml && !tiny) candidates.push(decode(inHtml));
  for (const c of candidates) {
    const u = httpUrl(c);
    if (u?.startsWith('https:')) return u;
  }
  return null;
}

function atomLink(v: unknown): string {
  const links = list(v);
  const alt = links.find((l) => typeof l === 'object' && ((l as Node)['@rel'] ?? 'alternate') === 'alternate');
  const pick = (alt ?? links[0]) as Node | string | undefined;
  return typeof pick === 'object' ? decode(String(pick['@href'] ?? '')) : String(pick ?? '');
}

export function toText(body: Buffer, contentType: string): string {
  const head = body.subarray(0, 200).toString('latin1');
  const charset =
    contentType.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/encoding=["']([\w-]+)["']/i)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

/** 「見出し | 分野 | 媒体名」のように、後ろに付いた媒体名と分野を外す */
export function trimSiteName(title: string, names: (string | undefined)[]): string {
  const parts = title.split(/\s*[|｜]\s*/);
  if (parts.length < 2 || !names.includes(parts.at(-1))) return title;
  parts.pop();
  if (parts.length > 1 && parts.at(-1)!.length <= 12) parts.pop();
  return parts.join(' | ');
}

export function parseFeed(xml: string, sourceName?: string): FeedResponse {
  const root = parser.parse(xml) as Node;
  const rss = (root.rss as Node | undefined)?.channel as Node | undefined;
  const rdf = root['rdf:RDF'] as Node | undefined;
  const atom = root.feed as Node | undefined;
  const isAtom = !rss && !rdf && !!atom;
  if (!rss && !rdf && !atom) throw new Error('RSSとして読めませんでした');

  const head = (rss ?? (rdf?.channel as Node | undefined) ?? atom) as Node;
  const feedTitle = stripHtml(text(head?.title));
  const rawItems = list(rss ? rss.item : rdf ? rdf.item : atom?.entry) as Node[];

  const items: FeedItem[] = [];
  for (const it of rawItems) {
    let title = stripHtml(text(it.title)).replace(/\*([^*]+)\*/g, '$1'); // 学名を囲む *斜体* の記号を外す
    const url = httpUrl(isAtom ? atomLink(it.link) : text(it.link) || text(it.guid));
    if (!title || !url) continue;

    // Googleニュースは「見出し - 媒体名」。媒体名は <source> にある
    const outlet = stripHtml(text(it.source));
    const fromGoogle = new URL(url).hostname === 'news.google.com';
    if (outlet && title.endsWith(` - ${outlet}`)) title = title.slice(0, -(outlet.length + 3)).trim();

    title = trimSiteName(title, [feedTitle, sourceName]);

    const html = text(isAtom ? (it.summary ?? it.content) : (it.description ?? it['content:encoded']));
    const richHtml = `${html} ${text(it['content:encoded'] ?? it.content)}`;
    items.push({
      title,
      url,
      source: outlet || sourceName || feedTitle || new URL(url).hostname,
      excerpt: fromGoogle ? null : excerptOf(html, title), // Googleの説明欄はリンク集なので使わない
      publishedAt: dateOf(text(it.pubDate), text(it['dc:date']), text(it.published), text(it.updated)),
      image: fromGoogle ? null : imageOf(it, richHtml),
    });
  }
  return { title: feedTitle, items };
}

/** arXiv の検索結果（Atom）。概要と著者を全部取る */
export function parseArxiv(xml: string): FeedItem[] {
  const feed = (parser.parse(xml) as Node).feed as Node | undefined;
  if (!feed) throw new Error('RSSとして読めませんでした');
  return (list(feed.entry) as Node[]).flatMap((it) => {
    const title = stripHtml(text(it.title)), url = httpUrl(atomLink(it.link) || text(it.id));
    if (!title || !url || title === 'Error') return [];
    return [{
      title, url: url.replace(/^http:/, 'https:'), source: 'arXiv', excerpt: stripHtml(text(it.summary)).slice(0, 4000) || null,
      publishedAt: dateOf(text(it.published)), image: null, preprint: true,
      authors: list(it.author).map((a) => text((a as Node).name)).filter(Boolean).slice(0, 6).join(', '),
    }];
  });
}
