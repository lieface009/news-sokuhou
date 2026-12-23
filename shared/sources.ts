export interface SourceDef {
  id: string;
  name: string;
  genre: string;
  url: string;
  site: string;
}

/**
 * 初めから用意している配信元。
 * 2026-12-22 に各フィードが応答し、記事を返すことを確認済み。
 *
 * 入れていないもの：
 *  - Yahoo!ニュース：RSSを使ったアプリの公開を禁止している
 *  - ITmedia：アプリへの組み込みは問い合わせが必要
 *  - PR TIMES：二次利用を禁止している
 */
export const SOURCES: SourceDef[] = [
  { id: 'cnn', name: 'CNN.co.jp', genre: '国際', url: 'https://feeds.cnn.co.jp/rss/cnn/cnn.rdf', site: 'https://www.cnn.co.jp/' },
  { id: 'toyokeizai', name: '東洋経済オンライン', genre: '経済', url: 'https://toyokeizai.net/list/feed/rss', site: 'https://toyokeizai.net/' },
  { id: 'impress', name: 'Impress Watch', genre: 'テック・生活', url: 'https://www.watch.impress.co.jp/data/rss/1.0/ipw/feed.rdf', site: 'https://www.watch.impress.co.jp/' },
  { id: 'gigazine', name: 'GIGAZINE', genre: 'テック・科学', url: 'https://gigazine.net/news/rss_2.0/', site: 'https://gigazine.net/' },
  { id: 'publickey', name: 'Publickey', genre: 'IT開発', url: 'https://www.publickey1.jp/atom.xml', site: 'https://www.publickey1.jp/' },
];

const GOOGLE = 'https://news.google.com/rss';
const GOOGLE_JA = 'hl=ja&gl=JP&ceid=JP:ja';

export const googleTopUrl = () => `${GOOGLE}?${GOOGLE_JA}`;
/** 海外の報道を探す。英語版（米国）のGoogleニュース */
export const googleSearchEnUrl = (q: string) =>
  `${GOOGLE}/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=en-US&gl=US&ceid=US:en`;
export const googleSearchUrl = (q: string) =>
  `${GOOGLE}/search?q=${encodeURIComponent(`${q} when:7d`)}&${GOOGLE_JA}`;
