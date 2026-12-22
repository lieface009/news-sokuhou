import { db } from './db';
import type { Story } from './rank';
import { dayKey } from './refresh';

/** 1日の区切りは午前4時。夜ふかしして見た分は前の日に数える */
const DAY_STARTS = 4 * 3600e3;
const MORNING_ENDS = 11; // 午前11時まで

export interface Visit {
  day: string;
  /** 最後に画面を見ていた時刻 */
  lastSeen: number;
  /** 前の日までで最後に見た時刻。これより後に届いた記事が「増えた記事」。初めて使う日は null */
  since: number | null;
  /** 今朝の一覧を閉じた */
  closed: boolean;
}

export const newsDay = (t: number) => dayKey(t - DAY_STARTS);

export const isMorning = (t: number) => {
  const h = new Date(t).getHours();
  return h >= 4 && h < MORNING_ENDS;
};

export function nextVisit(prev: Visit | null, now: number): Visit {
  const day = newsDay(now);
  if (prev?.day === day) return { ...prev, lastSeen: now };
  return { day, lastSeen: now, since: prev?.lastSeen ?? null, closed: false };
}

export async function recordVisit(now: number) {
  await db.transaction('rw', db.kv, async () => {
    const prev = ((await db.kv.get('visit'))?.value ?? null) as Visit | null;
    await db.kv.put({ key: 'visit', value: nextVisit(prev, now) });
  });
}

export async function closeMorning() {
  await db.transaction('rw', db.kv, async () => {
    const v = (await db.kv.get('visit'))?.value as Visit | undefined;
    if (v) await db.kv.put({ key: 'visit', value: { ...v, closed: true } });
  });
}

/**
 * 前に見た後で届いた、まだ読んでいない話題。
 * 昨日より前に公開された記事は、今朝初めて見つかったものでも入れない
 */
export function morningStories(stories: Story[], visit: Visit | null, isRead: (id: string) => boolean, now: number): Story[] {
  if (!visit || visit.since === null || visit.closed || visit.day !== newsDay(now) || !isMorning(now)) return [];
  const since = visit.since;
  const y = new Date(now);
  const yesterday = new Date(y.getFullYear(), y.getMonth(), y.getDate() - 1).getTime();
  return stories.filter((s) =>
    s.members.every((m) => m.fetchedAt > since) && // 前からあった話題の続報は「増えた」に数えない
    (s.at ?? s.lead.fetchedAt) >= yesterday &&
    !s.members.some((m) => isRead(m.id)));
}
