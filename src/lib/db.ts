import Dexie, { type Table } from 'dexie';
import type { Compared, PaperSummary, RadioPart, SearchKeys, TermAnswer } from '../../shared/types';
import type { VoiceId } from '../../shared/voices';

export type Priority = 'high' | 'normal' | 'low';

export interface Topic {
  id: string;
  text: string;
  related: string[];
  exclude: string[];
  priority: Priority;
  createdAt: number;
  slot: number | null;
}

export interface Article {
  id: string;
  title: string;
  url: string;
  source: string;
  excerpt: string | null;
  publishedAt: number | null;
  image: string | null;
  fetchedAt: number;
  /** Google検索で見つけた記事なら、その検索に使ったトピックのid */
  foundBy: string[];
  /** 海外デスクの記事だけ。外国語の記事は en */
  lang?: 'en';
  kind?: 'paper';
  shelves?: string[];
  authors?: string;
  preprint?: boolean;
  /** 日本語に直して表示している時の、元の見出しと紹介文 */
  original?: { title: string; excerpt: string | null };
}

/** 日本語訳。記事を取り直しても消えないように、記事とは別に持つ */
export interface Ja {
  id: string;
  title: string;
  /** undefined は、まだ紹介文を訳していない */
  excerpt?: string | null;
  by: 'device' | 'gemini';
}

export interface PaperNote extends PaperSummary {
  id: string;
  at: number;
}

export interface Term extends TermAnswer {
  id: string;
  word: string;
  /** 自分で書いたメモ */
  memo: string;
  from: { title: string; url: string } | null;
  byAi: boolean;
  at: number;
}

export interface NewsLink {
  title: string;
  url: string;
  source: string;
  at: number | null;
}

/** 記事ごとに調べた、国内外の報道と関係する論文。調べ直さなくて済むように残す */
export interface More {
  id: string;
  keys: SearchKeys;
  news: { home: NewsLink[]; abroad: NewsLink[]; compared: Compared | null } | null;
  /** 論文の記事id。null はまだ探していない */
  papers: string[] | null;
  at: number;
}

export interface RadioShow {
  /** 日付。特別回は、後ろに番組の種類が付く（showKey） */
  day: string;
  voice: string;
  parts: RadioPart[];
  items: { id: string; title: string; source: string }[];
  audio: (Blob | null)[];
  at: number;
}

export interface Saved {
  id: string;
  article: Article;
  savedAt: number;
}

export interface Read {
  id: string;
  title: string;
  url: string;
  source: string;
  day: string;
  at: number;
}

export interface DayLog {
  day: string;
  topics: Record<string, number>;
}

/** 好みの学習に使う答え。1=興味あり 0=興味なし */
export interface Feedback {
  id: string;
  text: string;
  source: string;
  label: 0 | 1;
  weight: number;
  at: number;
}

export interface CustomFeed {
  id: string;
  name: string;
  url: string;
}

export interface Settings {
  sources: Record<string, boolean>;
  google: 'fill' | 'always' | 'off';
  custom: CustomFeed[];
  keepDays: number;
  refreshMin: number;
  learn: boolean;
  shelves: Record<string, boolean>;
  voice: VoiceId;
}

export const DEFAULT_SETTINGS: Settings = {
  sources: {},
  google: 'fill',
  custom: [],
  keepDays: 7,
  refreshMin: 15,
  learn: true,
  shelves: {},
  voice: 'Sadachbia',
};

interface Kv {
  key: string;
  value: unknown;
}

export class AppDatabase extends Dexie {
  topics!: Table<Topic, string>;
  articles!: Table<Article, string>;
  saved!: Table<Saved, string>;
  reads!: Table<Read, string>;
  logs!: Table<DayLog, string>;
  feedback!: Table<Feedback, string>;
  kv!: Table<Kv, string>;
  ja!: Table<Ja, string>;
  notes!: Table<PaperNote, string>;
  terms!: Table<Term, string>;
  radio!: Table<RadioShow, string>;
  more!: Table<More, string>;

  constructor(name = 'NewsSokuhoDB') {
    super(name);
    // V6.4 までの形
    this.version(1).stores({
      users: 'id, email',
      keywords: 'id, user_id, text',
      newsItems: 'id, url, language, published_at',
      keywordNews: 'id, keyword_id, news_item_id',
      favorites: 'id, user_id, news_item_id',
      calendarEntries: 'id, user_id, date',
    });
    // V7：トピックと保存した記事だけ引き継ぐ
    this.version(2)
      .stores({
        topics: 'id, slot',
        articles: 'id, fetchedAt',
        saved: 'id, savedAt',
        reads: 'id, day',
        logs: 'day',
        feedback: 'id',
        kv: 'key',
      })
      .upgrade(async (tx) => {
        const seen = new Set<string>();
        const oldTopics = (await tx.table('keywords').toArray()) as {
          id: string; text: string; priority?: Priority; created_at?: number;
        }[];
        for (const k of oldTopics) {
          const text = String(k.text ?? '').trim();
          if (!text || seen.has(text.toLowerCase())) continue;
          const slot = seen.size < 3 ? seen.size : null;
          seen.add(text.toLowerCase());
          await tx.table('topics').put({
            id: k.id, text, related: [], exclude: [], priority: k.priority ?? 'normal',
            createdAt: k.created_at ?? Date.now(), slot,
          } satisfies Topic);
        }
        const favs = (await tx.table('favorites').toArray()) as { news_item_id: string; liked_at?: number }[];
        for (const f of favs) {
          const n = await tx.table('newsItems').get(f.news_item_id);
          if (!n?.url) continue;
          // 旧版の公開時刻・紹介文・画像は作り物だったので引き継がない
          const article: Article = {
            id: articleId(n.url), title: n.title, url: n.url, source: n.source, excerpt: null,
            publishedAt: null, image: null, fetchedAt: n.fetched_at ?? Date.now(), foundBy: [],
          };
          await tx.table('saved').put({ id: article.id, article, savedAt: f.liked_at ?? Date.now() } satisfies Saved);
        }
      });
    // 旧版の表を消す（読める形で残っていたパスワードもここで消える）
    this.version(3).stores({
      users: null, keywords: null, newsItems: null, keywordNews: null, favorites: null, calendarEntries: null,
    });
    // V8：海外デスク・用語メモ・ラジオ
    this.version(4).stores({ ja: 'id', notes: 'id', terms: 'id, at', radio: 'day' });
    // V9：国内外くらべと、関係する論文
    this.version(5).stores({ more: 'id' });
  }
}

/** 計測用の付け足しを外して、同じ記事のURLをそろえる */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_.*|ref|fbclid|gclid|oc)$/i.test(k)) u.searchParams.delete(k);
    }
    u.hash = '';
    return u.href;
  } catch {
    return raw;
  }
}

export function articleId(url: string): string {
  // 53ビットのハッシュ（cyrb53）。URLから毎回同じidを作る
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (const ch of canonicalUrl(url)) {
    const c = ch.codePointAt(0)!;
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export const db = new AppDatabase();

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...(row?.value as Partial<Settings> | undefined) };
}

export async function patchSettings(patch: Partial<Settings>): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    await db.kv.put({ key: 'settings', value: { ...(await getSettings()), ...patch } });
  });
}
