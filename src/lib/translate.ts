import { askAi } from './ai';
import { db, type Article, type Ja } from './db';

/** Chrome に入っている翻訳機能。端末の中で動き、利用料はかからない */
interface TranslatorSession {
  translate(text: string): Promise<string>;
  measureInputUsage?(text: string): Promise<number>;
  inputQuota?: number;
}
interface TranslatorApi {
  availability(o: object): Promise<string>;
  create(o: object): Promise<TranslatorSession>;
}
const api = () => (globalThis as unknown as { Translator?: TranslatorApi }).Translator;

export type TranslatorState = 'none' | 'needs-download' | 'ready';
type Pair = 'en-ja' | 'ja-en';
const langs = (p: Pair) => ({ sourceLanguage: p.slice(0, 2), targetLanguage: p.slice(3) });

export async function translatorState(pair: Pair = 'en-ja'): Promise<TranslatorState> {
  try {
    const a = await api()?.availability(langs(pair));
    if (a === 'available') return 'ready';
    return a === 'downloadable' || a === 'downloading' ? 'needs-download' : 'none';
  } catch {
    return 'none';
  }
}

const sessions = new Map<Pair, Promise<TranslatorSession>>();

/** 初回のダウンロードは、ボタンを押した直後に呼ぶ必要がある */
export function openTranslator(pair: Pair = 'en-ja', onProgress?: (ratio: number) => void): Promise<TranslatorSession> {
  let s = sessions.get(pair);
  if (!s) {
    if (!api()) return Promise.reject(new Error('この端末では翻訳を使えません'));
    s = api()!.create({
      ...langs(pair),
      monitor(m: EventTarget) {
        m.addEventListener('downloadprogress', (e) => onProgress?.((e as ProgressEvent).loaded));
      },
    });
    s.catch(() => sessions.delete(pair));
    sessions.set(pair, s);
  }
  return s;
}

/** 長い文は、文の切れ目で分けて訳す */
export function splitText(text: string, max = 900): string[] {
  const out: string[] = [];
  let buf = '';
  // 「3.5」のような小数では切らないよう、記号の後に空白がある所だけで分ける
  for (const s of text.trim().split(/(?<=[.!?])\s+/)) {
    if (buf && buf.length + s.length + 1 > max) {
      out.push(buf);
      buf = '';
    }
    buf = buf ? `${buf} ${s}` : s;
  }
  if (buf) out.push(buf);
  return out;
}

export async function translateText(text: string, pair: Pair = 'en-ja'): Promise<string> {
  const t = await openTranslator(pair);
  const parts: string[] = [];
  for (const p of splitText(text)) parts.push(await t.translate(p));
  return parts.join(pair === 'en-ja' ? '' : ' ');
}

/** 一覧では見出しと短い紹介文だけ訳す。論文の概要は長いので、開いた時に訳す */
export async function translateOnDevice(a: Article, whole: boolean): Promise<Ja> {
  const old = await db.ja.get(a.id);
  const ja: Ja = old ? { ...old } : { id: a.id, title: await translateText(a.title), by: 'device' };
  if (ja.excerpt === undefined && (whole || a.kind !== 'paper')) {
    ja.excerpt = a.excerpt ? await translateText(a.excerpt) : null;
  }
  return ja;
}

export async function translateByAi(list: Article[], whole: boolean): Promise<void> {
  for (let i = 0; i < list.length; i += 10) {
    const part = list.slice(i, i + 10);
    const { items } = await askAi({
      task: 'translate',
      items: part.map((a) => ({ title: a.title, excerpt: whole || a.kind !== 'paper' ? a.excerpt : null })),
    });
    await db.ja.bulkPut(part.map((a, j): Ja => ({
      id: a.id, title: items[j].title, by: 'gemini',
      ...(whole || a.kind !== 'paper' ? { excerpt: items[j].excerpt } : {}),
    })));
  }
}

/** 保存やAIへの入力には、訳す前の記事を使う */
export function untranslated(a: Article): Article {
  if (!a.original) return a;
  const { original, ...rest } = a;
  return { ...rest, ...original };
}

/** 訳があれば、日本語の見出しと紹介文に差し替えた記事を返す */
export function inJapanese(a: Article, ja: Ja | undefined): Article {
  if (!ja || a.lang !== 'en') return a;
  return { ...a, title: ja.title, excerpt: ja.excerpt === undefined ? a.excerpt : ja.excerpt, original: { title: a.title, excerpt: a.excerpt } };
}
