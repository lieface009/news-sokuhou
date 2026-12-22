import type { Article } from './db';
import { cosine, norm, tokenize, vectorize } from './text';

const WINDOW = 48 * 3600e3;
export const SAME_STORY = 0.5;

const when = (a: Article) => a.publishedAt ?? a.fetchedAt;

/**
 * 同じ話題の記事を束ねる。
 * 見出しの単語が似ていて、48時間以内に出た記事を1つにする。
 * 束の先頭の記事とだけ比べるので、少しずつ似た記事が数珠つなぎに広がらない。
 */
export function clusterArticles(articles: Article[]): Article[][] {
  const list = [...articles].sort((a, b) => when(a) - when(b) || a.id.localeCompare(b.id));
  const vecs = vectorize(list.map((a) => tokenize(a.title)));
  const byWord = new Map<string, number[]>(); // 単語 → その単語を先頭記事に持つ束
  const clusters: { head: number; members: Article[] }[] = [];
  const byTitle = new Map<string, number>();

  list.forEach((a, i) => {
    const key = norm(a.title).replace(/\s+/g, '');
    let best = byTitle.get(key) ?? -1;
    if (best >= 0 && when(a) - when(list[clusters[best].head]) > WINDOW) best = -1;
    if (best < 0 && vecs[i].size >= 3) {
      let bestSim = SAME_STORY;
      const seen = new Set<number>();
      for (const w of vecs[i].keys()) for (const c of byWord.get(w) ?? []) seen.add(c);
      for (const c of seen) {
        const head = clusters[c].head;
        if (vecs[head].size < 3 || when(a) - when(list[head]) > WINDOW) continue;
        const sim = cosine(vecs[i], vecs[head]);
        if (sim >= bestSim) {
          bestSim = sim;
          best = c;
        }
      }
    }
    if (best >= 0) {
      clusters[best].members.push(a);
      return;
    }
    const c = clusters.push({ head: i, members: [a] }) - 1;
    byTitle.set(key, c);
    for (const w of vecs[i].keys()) {
      const arr = byWord.get(w);
      if (arr) arr.push(c);
      else byWord.set(w, [c]);
    }
  });
  return clusters.map((c) => c.members);
}
