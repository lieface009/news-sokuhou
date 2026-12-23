import type { ShowKind } from '../../shared/host';
import type { Article, Saved, Settings } from './db';
import { newsDay } from './morning';
import { spread } from './radio';
import type { Story } from './rank';
import { fetchFeed, store, toArticle } from './refresh';
import { cosine, tokenize, vectorize } from './text';

const DAY = 86400e3;
const FRI = 5, SAT = 6, SUN = 0;

/** 確認用ページ（GitHubの枝ごとのページ）では、曜日を待たずに特別回を試せる */
export const TRIAL = typeof location !== 'undefined' && location.hostname.includes('-git-');

/** 番組の曜日。ニュースと同じく、1日の区切りは午前4時 */
const weekday = (now: number) => new Date(`${newsDay(now)}T12:00:00`).getDay();

export function onAir(kind: ShowKind, now: number): boolean {
  const d = weekday(now);
  return kind === 'daily' || (kind === 'ippai' ? d === FRI : d === SAT || d === SUN);
}

/** 次に流れる日 */
export function nextOn(kind: ShowKind, now: number): string {
  for (let i = 0; i < 7; i++) {
    const t = now + i * DAY;
    if (onAir(kind, t)) {
      const [, m, d] = newsDay(t).split('-').map(Number);
      return `${m}月${d}日`;
    }
  }
  return '';
}

// お酒と発酵の話題かどうか。「ワインレッド」や「醤油ラーメン」のような、名前だけの物は入れない
const BREW_JA = /発酵|醸造|日本酒|清酒|地酒|新酒|酒造|酒蔵|酒類|焼酎|泡盛|梅酒|ワイン(?!レッド|ディング)|ビール(?!ス)|ウイスキー|ウィスキー|麹|こうじ菌|酵母|乳酸菌|杜氏/;
const BREW_EN = /\b(ferment\w*|koji|yeasts?|brewer(y|ies|s)?|winemak\w*|winer(y|ies)|distiller(y|ies|s)?|sourdough|kombucha|kefir)\b/i;
const NOT_BREW = /飲酒運転|酒気帯び|酒に酔|泥酔|小説|逮捕/;
/** 宣伝・催しの告知・施設の案内。検索で補う時だけ外す */
const PROMO = /食べ放題|飲み放題|開催|販売中|発売|予約|キャンペーン|セール|クラウドファンディング|ふるさと納税|飲み比べ|限定/;
const PROMO_SOURCE = /PR ?TIMES|CAMPFIRE|キャンプファイヤー|TVer|Makuake|公式ホームページ|公式サイト/i;

export function isBrew(a: Article): boolean {
  if (a.shelves?.includes('alcohol')) return true;
  const title = `${a.title} ${a.original?.title ?? ''}`;
  return !NOT_BREW.test(title) && (BREW_JA.test(title) || BREW_EN.test(title));
}

/** 同じ話の別記事を外しながら、前から順に n 本選ぶ */
export function distinct(list: Article[], n: number, besides: Article[] = []): Article[] {
  const all = [...besides, ...list];
  const vecs = vectorize(all.map((a) => tokenize(a.title)));
  const chosen = besides.map((_, i) => i);
  for (let i = besides.length; i < all.length && chosen.length < besides.length + n; i++) {
    if (chosen.every((j) => all[j].id !== all[i].id && cosine(vecs[i], vecs[j]) < 0.35)) chosen.push(i);
  }
  return chosen.slice(besides.length).map((i) => all[i]);
}

/** まだ聞いても読んでもいない記事を先にする */
const freshFirst = (list: Article[], skip: (id: string) => boolean) => [...list.filter((a) => !skip(a.id)), ...list.filter((a) => skip(a.id))];

/** ゲンの一杯：国内4本・海外4本・論文2本。お酒と発酵の話題だけ */
export function pickIppai(home: Story[], overseas: Article[], skip: (id: string) => boolean, now: number): { home: Article[]; rest: Article[] } {
  const recent = (a: Article) => now - (a.publishedAt ?? a.fetchedAt) < 7 * DAY;
  const ja = home.map((s) => s.lead).filter((a) => a.lang !== 'en' && recent(a) && isBrew(a));
  const abroad = overseas.filter(isBrew);
  const news = abroad.filter((a) => a.kind !== 'paper' && recent(a));
  const papers = abroad.filter((a) => a.kind === 'paper' && a.excerpt);
  const take = (list: Article[], n: number) => distinct(freshFirst(spread(list, list.length), skip), n);
  return { home: distinct(freshFirst(ja, skip), 4), rest: [...take(news, 4), ...take(papers, 2)] };
}

const ASK = '酒造り OR 醸造所 OR 発酵食品 OR 酵母';

/** 国内の話題が足りない時だけ、Googleニュースで補う。見つからなくても番組は続ける */
export async function fillIppai(have: Article[], settings: Settings, now: number): Promise<Article[]> {
  if (have.length >= 3 || settings.google === 'off') return have;
  try {
    const { items } = await fetchFeed(`q=${encodeURIComponent(ASK)}`);
    const found = items.map((i) => toArticle(i, now, []))
      .filter((a) => isBrew(a) && !PROMO.test(a.title) && !PROMO_SOURCE.test(a.source) && now - (a.publishedAt ?? now) < 7 * DAY);
    const add = distinct(found, 4 - have.length, have);
    await store(add); // 番組の「元になった記事」から開けるように残す
    return [...have, ...add];
  } catch {
    return have;
  }
}

/** 週末のまとめ：この1週間に保存した記事。多い時は新しい10本を、保存した順に */
export function pickWeek(saved: Iterable<Saved>, now: number): Article[] {
  return [...saved].filter((s) => now - s.savedAt < 7 * DAY)
    .sort((a, b) => b.savedAt - a.savedAt).slice(0, 10).reverse().map((s) => s.article);
}
