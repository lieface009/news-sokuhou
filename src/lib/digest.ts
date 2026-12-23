import type { Article } from './db';
import type { Story } from './rank';
import { cosine, tokenize, vectorize } from './text';

/** 点の高い話題から、似た話ばかりにならないように選ぶ */
export function pickDigest(stories: Story[], n = 3): Story[] {
  const pool = stories.slice(0, 30);
  const vecs = vectorize(pool.map((s) => tokenize(s.lead.title)));
  const chosen: number[] = [];
  while (chosen.length < Math.min(n, pool.length)) {
    let best = -1, bestV = -Infinity;
    pool.forEach((s, i) => {
      if (chosen.includes(i)) return;
      const near = Math.max(0, ...chosen.map((j) => cosine(vecs[i], vecs[j])));
      const newSlot = s.hits.some((h) => !chosen.some((j) => pool[j].hits.some((x) => x.slot === h.slot)));
      const v = s.score.total / 100 - near * 0.7 + (newSlot ? 0.15 : 0);
      if (v > bestV) {
        bestV = v;
        best = i;
      }
    });
    chosen.push(best);
  }
  return chosen.map((i) => pool[i]);
}

export const splitSentences = (s: string) =>
  (s.match(/[^。！？!?]+[。！？!?]?/g) ?? []).map((x) => x.trim()).filter((x) => x.length >= 12);

/** 複数の記事の紹介文から、中心になる文をそのまま抜き出す（文を作り変えない） */
export function keySentences(members: Article[], n = 3): { text: string; source: string }[] {
  const all = members.flatMap((a) => splitSentences(a.excerpt ?? '')
    .filter((t) => !/(…|\.\.\.|……)$/.test(t)) // 途中で切れた文は使わない
    .map((text) => ({ text, source: a.source })));
  if (all.length <= n) return [];
  const vecs = vectorize(all.map((s) => tokenize(s.text)));
  const central = vecs.map((v, i) => vecs.reduce((sum, w, j) => (i === j ? sum : sum + cosine(v, w)), 0));
  const chosen: number[] = [];
  for (const i of [...central.keys()].sort((a, b) => central[b] - central[a])) {
    if (chosen.length >= n) break;
    if (chosen.every((j) => cosine(vecs[i], vecs[j]) < 0.6)) chosen.push(i);
  }
  return chosen.sort((a, b) => a - b).map((i) => all[i]);
}

/** 複数の配信元によく出ている言葉（トピックの候補） */
export function risingWords(articles: Article[], known: string[], now: number, n = 10): string[] {
  const seen = new Map<string, { sources: Set<string>; count: number }>();
  for (const a of articles) {
    if (a.kind === 'paper' || (a.lang === 'en' && !a.original)) continue;
    if (now - (a.publishedAt ?? a.fetchedAt) > 48 * 3600e3) continue;
    for (const w of new Set(tokenize(a.title))) {
      if (/^[\u3041-\u309f]+$/.test(w) || /\d/.test(w)) continue;
      if (/^[\u4e00-\u9fff]{1,2}$/.test(w) && w.length < 2) continue;
      const e = seen.get(w) ?? { sources: new Set(), count: 0 };
      e.sources.add(a.source);
      e.count++;
      seen.set(w, e);
    }
  }
  const skip = new Set(known.map((k) => k.normalize('NFKC').toLowerCase()));
  return [...seen]
    .filter(([w, e]) => e.sources.size >= 2 && !skip.has(w))
    .sort((a, b) => b[1].sources.size - a[1].sources.size || b[1].count - a[1].count)
    .slice(0, n)
    .map(([w]) => w);
}
