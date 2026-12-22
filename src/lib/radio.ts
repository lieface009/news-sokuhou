import type { RadioItem, RadioPart } from '../../shared/types';
import { askAi, makeVoice } from './ai';
import { db, type Article, type RadioShow } from './db';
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
  const top = home.filter((s) => !s.members.some((m) => isRead(m.id))).slice(0, 5).map((s) => s.lead);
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
export function plainScript(list: Article[], now: number): RadioPart[] {
  const readable = list.filter((a) => a.lang !== 'en' || a.original);
  if (!readable.length) return [];
  const end = (s: string) => (/[。！？!?]$/.test(s) ? s : `${s}。`);
  return readable.map((a, i) => {
    const intro = i === 0 ? `${greeting(now)}。今日のニュースです。` : '次です。';
    const first = (a.excerpt?.match(/[^。]+。/g) ?? []).slice(0, 2).join('');
    const kind = a.kind === 'paper' ? (a.preprint ? '専門家の審査前の論文です。' : '論文です。') : '';
    return { heading: a.title.slice(0, 24), text: `${intro}${kind}${a.source}によると。${end(a.title)}${first}` };
  });
}

/** 番組を用意する。同じ日・同じ声の番組があれば、それを使う */
export async function prepareShow(list: Article[], voice: string, now: number): Promise<RadioShow> {
  const day = newsDay(now);
  const old = await db.radio.get(day);
  if (old) {
    if (old.voice === voice) return old;
    const changed = { ...old, voice, audio: old.parts.map(() => null) };
    await db.radio.put(changed);
    return changed;
  }
  const { parts } = await askAi({ task: 'radio', greeting: greeting(now), items: list.map(toItem) });
  const show: RadioShow = {
    day, voice, parts, audio: parts.map(() => null), at: now,
    items: list.map((a) => ({ id: a.id, title: a.title, source: a.source })),
  };
  await db.radio.put(show);
  return show;
}

export async function partAudio(show: RadioShow, i: number): Promise<Blob> {
  const saved = (await db.radio.get(show.day))?.audio[i];
  if (saved) return saved;
  const blob = await makeVoice(show.parts[i].text, show.voice);
  await db.transaction('rw', db.radio, async () => {
    const now = await db.radio.get(show.day);
    if (now && now.at === show.at && now.voice === show.voice) {
      now.audio[i] = blob;
      await db.radio.put(now);
    }
  });
  return blob;
}
