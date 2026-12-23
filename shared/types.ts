import type { ShowKind } from './host.js';

/** サーバーから画面へ渡す記事1件。取れなかった項目は null にする（作り話で埋めない） */
export interface FeedItem {
  title: string;
  url: string;
  source: string;
  excerpt: string | null;
  publishedAt: number | null;
  image: string | null;
  /** 論文だけ */
  authors?: string;
  /** 論文だけ：専門家の審査（査読）を受ける前のもの */
  preprint?: boolean;
}

export interface FeedResponse {
  title: string;
  items: FeedItem[];
}

export interface FeedError {
  error: string;
  /** 無料枠の「1分に何回」に当たった時、あと何秒待てばよいか */
  retryAfter?: number;
}

export interface PaperSummary {
  did: string;
  found: string;
  caution: string;
}

export interface TermAnswer {
  reading: string;
  short: string;
  detail: string;
}

/** 同じ話題を探すための言葉 */
export interface SearchKeys {
  ja: string;
  en: string;
  /** 論文を探す英語。関係する研究分野が無ければ空 */
  paper: string;
  /** epmc＝生物・食品・医学、arxiv＝AI・物理・宇宙 */
  field: 'epmc' | 'arxiv';
}

/** 国内と海外の見出しの違い */
export interface Compared {
  common: string;
  home: string;
  abroad: string;
}

export interface RadioItem {
  title: string;
  excerpt: string | null;
  source: string;
  kind: 'home' | 'overseas' | 'paper';
  preprint?: boolean;
}

export interface RadioPart {
  heading: string;
  text: string;
}

/** Vercelの設定ができているか */
export interface AiStatus {
  key: 'ok' | 'bad' | 'missing' | 'unknown';
  pass: 'ok' | 'short' | 'missing';
  /** 使いたいモデルが、このキーで見えるか */
  text: boolean;
  voice: boolean;
}

export type AiTask =
  | { task: 'check' }
  | { task: 'paper'; title: string; abstract: string }
  | { task: 'term'; word: string; context: string }
  | { task: 'keys'; title: string; excerpt: string | null }
  | { task: 'compare'; home: string[]; abroad: string[] }
  | { task: 'translate'; items: { title: string; excerpt: string | null }[] }
  | { task: 'radio'; show: ShowKind; greeting: string; items: RadioItem[] };

export interface AiResults {
  check: { ok: true };
  paper: PaperSummary;
  term: TermAnswer;
  keys: SearchKeys;
  compare: Compared;
  translate: { items: { title: string; excerpt: string | null }[] };
  radio: { parts: RadioPart[] };
}
