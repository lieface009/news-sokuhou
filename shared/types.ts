/** サーバーから画面へ渡す記事1件。取れなかった項目は null にする（作り話で埋めない） */
export interface FeedItem {
  title: string;
  url: string;
  source: string;
  excerpt: string | null;
  publishedAt: number | null;
  image: string | null;
}

export interface FeedResponse {
  title: string;
  items: FeedItem[];
}

export interface FeedError {
  error: string;
}
