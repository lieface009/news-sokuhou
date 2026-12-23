import { forVoice, HOST, SHOWS, type ShowKind } from '../../shared/host';
import type { RadioItem, RadioPart } from '../../shared/types';
import { AiFail, askAi, makeVoice } from './ai';
import { db, type Article, type RadioShow } from './db';
import { pickDigest } from './digest';
import { newsDay } from './morning';
import type { Story } from './rank';

const newest = (a: Article, b: Article) => (b.publishedAt ?? b.fetchedAt) - (a.publishedAt ?? a.fetchedAt);

/** 1つの棚に偏らないように、棚を順番に回って選ぶ */
export function spread(list: Article[], n: number): Article[] {
  const groups = new Map<string, Article[]>();
  for (const a of [...list].sort(newest)) {
    const k = a.shelves?.[0] ?? '';
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  const out: Article[] = [];
  while (out.length < n) {
    const before = out.length;
    for (const g of groups.values()) {
      const a = g.shift();
      if (a && out.length < n) out.push(a);
    }
    if (out.length === before) break;
  }
  return out;
}

/** 番組で読む記事。注目5本・海外3本・論文2本。読み終えた記事は入れない */
export function pickShow(home: Story[], overseas: Article[], isRead: (id: string) => boolean, now: number): Article[] {
  // 似た話ばかりにならないように選ぶ
  const top = pickDigest(home.filter((s) => !s.members.some((m) => isRead(m.id))), 5).map((s) => s.lead);
  const used = new Set(top.map((a) => a.id));
  const left = overseas.filter((a) => !used.has(a.id) && !isRead(a.id));
  const news = left.filter((a) => a.kind !== 'paper' && now - (a.publishedAt ?? a.fetchedAt) < 48 * 3600e3);
  return [...top, ...spread(news, 3), ...spread(left.filter((a) => a.kind === 'paper' && a.excerpt), 2)];
}

const toItem = (a: Article): RadioItem => ({
  title: a.title, excerpt: a.excerpt?.slice(0, 700) ?? null, source: a.source,
  kind: a.kind === 'paper' ? 'paper' : a.lang === 'en' ? 'overseas' : 'home', preprint: a.preprint,
});

export function greeting(now: number): string {
  const d = new Date(now), h = d.getHours();
  const hello = h >= 4 && h < 11 ? 'おはようございます' : h >= 11 && h < 18 ? 'こんにちは' : 'こんばんは';
  return `${hello}。${d.getMonth() + 1}月${d.getDate()}日、${'日月火水木金土'[d.getDay()]}曜日です`;
}

/** AIを使えない時の原稿。見出しと紹介文をそのまま読む。訳していない外国語の記事は飛ばす */
export function plainScript(list: Article[], now: number, kind: ShowKind = 'daily'): RadioPart[] {
  const readable = list.filter((a) => a.lang !== 'en' || a.original);
  if (!readable.length) return [];
  const end = (s: string) => (/[。！？!?]$/.test(s) ? s : `${s}。`);
  return readable.map((a, i) => {
    const intro = i === 0 ? `${greeting(now)}。${HOST.hello}${SHOWS[kind].open}` : '次です。';
    const first = (a.excerpt?.match(/[^。]+。/g) ?? []).slice(0, 2).join('');
    const label = a.kind === 'paper' ? (a.preprint ? '専門家の審査前の論文です。' : '論文です。') : '';
    const outro = i === readable.length - 1 ? HOST.bye : '';
    return { heading: a.title.slice(0, 24), text: `${intro}${label}${a.source}によると。${end(a.title)}${first}${outro}` };
  });
}

export const showKey = (kind: ShowKind, now: number) => newsDay(now) + (kind === 'daily' ? '' : `_${kind}`);

/** 今日もう作った番組。声を変えていたら、原稿はそのままで声だけ作り直す */
export async function madeShow(kind: ShowKind, voice: string, now: number): Promise<RadioShow | null> {
  const old = await db.radio.get(showKey(kind, now));
  if (!old || old.voice === voice) return old ?? null;
  const changed = { ...old, voice, audio: old.parts.map(() => null) };
  await db.radio.put(changed);
  return changed;
}

/** ほかの番組でもう話した記事。同じ話を繰り返さないために使う */
export async function heardIds(kind: ShowKind, now: number): Promise<Set<string>> {
  const mine = showKey(kind, now);
  return new Set((await db.radio.toArray()).filter((s) => s.day !== mine).flatMap((s) => s.items.map((i) => i.id)));
}

/** 原稿をAIに頼んで、番組を作る */
export async function writeShow(kind: ShowKind, list: Article[], voice: string, now: number): Promise<RadioShow> {
  const day = showKey(kind, now);
  const { parts } = await askAi({ task: 'radio', show: kind, greeting: greeting(now), items: list.map(toItem) });
  const show: RadioShow = {
    day, voice, parts, audio: parts.map(() => null), at: now,
    items: list.map((a) => ({ id: a.id, title: a.title, source: a.source })),
  };
  await db.radio.put(show);
  return show;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const making = new Map<string, Promise<Blob>>(); // 今作っている声。同じ所を二重に頼まない
const waiting = new Set<string>(); // 無料枠が空くのを待っている所

const keyOf = (show: RadioShow, i: number) => [show.day, show.at, show.voice, i].join('|');
const savedAudio = async (show: RadioShow, i: number) => {
  const now = await db.radio.get(show.day);
  return now && now.at === show.at && now.voice === show.voice ? (now.audio[i] ?? null) : null;
};

/**
 * 1つ分の声。声の無料枠は「1分に3回まで」（2026-12-23 に確認）なので、当たったら待って同じ声で作る。
 * 今すぐ聞く時は20秒まで、裏で先に作る時は90秒まで待つ。それより長ければ軽い方の声になる
 */
async function make(show: RadioShow, i: number, maxWait: number): Promise<Blob> {
  const key = keyOf(show, i);
  for (let tries = 0; ; tries++) {
    try {
      const blob = await makeVoice(forVoice(show.parts[i].text), show.voice, tries < 3 ? maxWait : 0);
      await db.transaction('rw', db.radio, async () => {
        const now = await db.radio.get(show.day);
        if (now && now.at === show.at && now.voice === show.voice) {
          now.audio[i] = blob;
          await db.radio.put(now);
        }
      });
      return blob;
    } catch (e) {
      if (!(e instanceof AiFail) || e.retryAfter === undefined || tries >= 3) throw e;
      waiting.add(key);
      await sleep((e.retryAfter + 1) * 1000);
      waiting.delete(key);
      const done = await savedAudio(show, i); // 待つ間に、別の所で出来ていたら使う
      if (done) return done;
    }
  }
}

export async function partAudio(show: RadioShow, i: number, ahead = false): Promise<Blob> {
  const done = await savedAudio(show, i);
  if (done) return done;
  const key = keyOf(show, i), now = making.get(key);
  // 裏で作っている最中なら受け取る。長く待っている所なら、待たずに自分で頼む
  if (now && (ahead || !waiting.has(key))) return now;
  const job = make(show, i, ahead ? 90 : 20).finally(() => { if (making.get(key) === job) making.delete(key); });
  making.set(key, job);
  return job;
}

/** 聞いている間に、残りの声を順番に用意しておく。途中で聞くのをやめたら、そこで止める */
export async function prepareRest(show: RadioShow, alive: () => boolean): Promise<void> {
  for (let i = 0; i < show.parts.length && alive(); i++) await partAudio(show, i, true);
}
