import { askAi } from './ai';
import { db, type Term } from './db';
import { norm } from './text';

export const termId = (word: string) => norm(word).replace(/\s+/g, ' ').trim();

const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

export interface Piece {
  text: string;
  word: boolean;
}

/** 文を、押せる単語に分ける。漢字・カタカナ・英数字の続きは1つの言葉にまとめる */
export function pieces(text: string): Piece[] {
  if (!seg) return [{ text, word: false }];
  const kind = (s: string) => (/^[\u30a0-\u30ffー・]+$/.test(s) ? 'k' : /^[\u4e00-\u9fff々〆]+$/.test(s) ? 'c' : '');
  const out: (Piece & { k: string })[] = [];
  for (const s of seg.segment(text)) {
    const k = kind(s.segment), last = out.at(-1);
    if (last && k && last.k === k && last.text.length + s.segment.length <= 12) last.text += s.segment;
    else out.push({ text: s.segment, word: !!s.isWordLike, k });
  }
  return out.map((p) => ({ text: p.text, word: p.word && !/^[\u3041-\u309f]{1,3}$/.test(p.text) }));
}

export async function lookUp(word: string, context: string, from: Term['from']): Promise<Term> {
  const w = word.trim().slice(0, 60);
  if (!w) throw new Error('調べる言葉を入れてください');
  const old = await db.terms.get(termId(w));
  if (old?.byAi) return old; // 前に調べた言葉は、無料枠を使わずに出す
  const a = await askAi({ task: 'term', word: w, context });
  const t: Term = { ...a, id: termId(w), word: w, memo: old?.memo ?? '', from: old?.from ?? from, byAi: true, at: old?.at ?? Date.now() };
  await db.terms.put(t);
  return t;
}

export async function addOwnTerm(word: string, memo: string, from: Term['from']): Promise<Term> {
  const w = word.trim().slice(0, 60);
  if (!w) throw new Error('言葉を入れてください');
  const old = await db.terms.get(termId(w));
  const t: Term = old ? { ...old, memo: memo.trim() || old.memo }
    : { id: termId(w), word: w, reading: '', short: '', detail: '', memo: memo.trim(), from, byAi: false, at: Date.now() };
  await db.terms.put(t);
  return t;
}
