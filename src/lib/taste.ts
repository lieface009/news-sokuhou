import type { Feedback } from './db';
import { tokenize } from './text';

/** 「興味あり」「興味なし」がそれぞれこの数を超えたら学習を使い始める */
export const NEED_EACH = 3;

export interface Taste {
  ready: boolean;
  likes: number;
  dislikes: number;
  /** 好みに近いほど +1、遠いほど -1。why は効いた単語 */
  judge(title: string, source: string): { value: number; why: string[] };
  topWords: { word: string; value: number }[];
}

const features = (text: string, source: string) => new Set([...tokenize(text), `@${source}`]);

/**
 * 端末の中だけで動く小さなAI（単純ベイズという機械学習）。
 * 押された答えから「この単語が入ると興味ありになりやすい」度合いを覚える。
 * 毎回、残っている答え全部から作り直すので、答えを消せば学習も消える。
 */
export function trainTaste(data: Feedback[]): Taste {
  const count = [new Map<string, number>(), new Map<string, number>()];
  const total = [0, 0];
  let likes = 0, dislikes = 0;
  for (const f of data) {
    if (f.label) likes++;
    else dislikes++;
    total[f.label] += f.weight;
    for (const w of features(f.text, f.source)) {
      count[f.label].set(w, (count[f.label].get(w) ?? 0) + f.weight);
    }
  }
  const odds = (w: string) => {
    const pos = count[1].get(w) ?? 0, neg = count[0].get(w) ?? 0;
    if (pos + neg === 0) return 0;
    return Math.log((pos + 0.5) / (total[1] + 1)) - Math.log((neg + 0.5) / (total[0] + 1));
  };
  const ready = likes >= NEED_EACH && dislikes >= NEED_EACH;
  const words = new Set([...count[0].keys(), ...count[1].keys()]);
  const topWords = [...words]
    .filter((w) => (count[0].get(w) ?? 0) + (count[1].get(w) ?? 0) >= 2)
    .map((word) => ({ word: word.replace(/^@/, ''), value: odds(word) }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 12);
  return {
    ready, likes, dislikes, topWords,
    judge(title, source) {
      if (!ready) return { value: 0, why: [] };
      const hit = [...features(title, source)].map((w) => ({ w, v: odds(w) })).filter((x) => x.v !== 0);
      const sum = hit.reduce((s, x) => s + x.v, 0);
      const value = Math.tanh(sum / 3);
      const why = hit
        .filter((x) => Math.sign(x.v) === Math.sign(sum))
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
        .slice(0, 3)
        .map((x) => x.w.replace(/^@/, ''));
      return { value, why };
    },
  };
}
