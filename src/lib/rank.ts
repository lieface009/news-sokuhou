import type { Article, Topic } from './db';
import { clusterArticles } from './cluster';
import type { Taste } from './taste';
import { includesWord, norm } from './text';

export type Where = 'title' | 'body' | 'related' | 'search';

export interface Hit {
  topic: Topic;
  slot: number;
  where: Where;
  strength: number;
}

export interface Score {
  total: number;
  match: number;
  fresh: number;
  cross: number;
  buzz: number;
  taste: number;
  tasteWhy: string[];
}

export interface Story {
  id: string;
  lead: Article;
  members: Article[];
  outlets: string[];
  hits: Hit[];
  score: Score;
  at: number | null;
}

const PRIORITY = { high: 1, normal: 0.85, low: 0.6 } as const;

/** トピックに当てはまるか。当てはまる強さは、言葉が見つかった場所で決まる */
export function matchTopic(a: Article, topic: Topic): { where: Where; strength: number } | null {
  const title = norm(a.title), body = norm(a.excerpt ?? '');
  const has = (t: string) => (w: string) => includesWord(t, w);
  if (topic.exclude.some((w) => has(title)(w) || has(body)(w))) return null;
  if (has(title)(topic.text)) return { where: 'title', strength: 1 };
  if (topic.related.some(has(title))) return { where: 'related', strength: 0.8 };
  if (has(body)(topic.text)) return { where: 'body', strength: 0.65 };
  if (topic.related.some(has(body))) return { where: 'related', strength: 0.5 };
  if (a.foundBy.includes(topic.id)) return { where: 'search', strength: 0.45 };
  return null;
}

/** 公開から12時間で半分になる新しさ。時刻が分からない記事は控えめに見る */
export function freshness(at: number | null, now: number): number {
  if (at == null) return 0.25;
  return Math.pow(0.5, Math.max(0, now - at) / (12 * 3600e3));
}

function pickLead(members: Article[], hitScore: (a: Article) => number): Article {
  const q = (a: Article) => hitScore(a) * 2 + (a.excerpt ? 1 : 0) + (a.image ? 0.5 : 0);
  return members.reduce((best, a) => (q(a) > q(best) ? a : best));
}

/**
 * 記事を束ねて採点する（100点満点）。
 * 一致45・新しさ25・交差20・話題の広がり10。学習済みなら好みで±15。
 */
export function buildStories(articles: Article[], slots: Topic[], taste: Taste, now: number): Story[] {
  const stories: Story[] = [];
  for (const members of clusterArticles(articles)) {
    const hits: Hit[] = [];
    slots.forEach((topic) => {
      let best: { where: Where; strength: number } | null = null;
      for (const a of members) {
        const m = matchTopic(a, topic);
        if (m && (!best || m.strength > best.strength)) best = m;
      }
      if (best) hits.push({ topic, slot: topic.slot ?? 0, ...best });
    });
    if (slots.length && !hits.length) continue;

    const lead = pickLead(members, (a) => Math.max(0, ...hits.map((h) => matchTopic(a, h.topic)?.strength ?? 0)));
    const times = members.map((a) => a.publishedAt).filter((t): t is number => t != null);
    const at = times.length ? Math.max(...times) : null;
    const outlets = [...new Set(members.map((a) => a.source))];
    const judged = taste.judge(lead.title, lead.source);

    const match = Math.max(0, ...hits.map((h) => h.strength * PRIORITY[h.topic.priority])) * 45;
    const fresh = freshness(at, now) * 25;
    const cross = hits.length >= 3 ? 20 : hits.length === 2 ? 14 : 0;
    const buzz = Math.min(10, (outlets.length - 1) * 4);
    const liked = judged.value * 15;
    stories.push({
      id: lead.id, lead, members, outlets, hits, at,
      score: {
        total: Math.max(0, Math.min(100, Math.round(match + fresh + cross + buzz + liked))),
        match: Math.round(match), fresh: Math.round(fresh), cross, buzz,
        taste: Math.round(liked), tasteWhy: judged.why,
      },
    });
  }
  return stories.sort((a, b) => b.score.total - a.score.total || (b.at ?? 0) - (a.at ?? 0));
}
