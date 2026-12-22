import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addTopic, editTopic, exportData, importData, markRead, placeTopic, setInterest, splitWords, toggleSaved } from '../src/lib/actions';
import { clusterArticles } from '../src/lib/cluster';
import { AppDatabase, articleId, canonicalUrl, db, type Article, type Feedback, type Topic } from '../src/lib/db';
import { keySentences, pickDigest, risingWords } from '../src/lib/digest';
import { morningStories, nextVisit, recordVisit, closeMorning, type Visit } from '../src/lib/morning';
import { buildStories, freshness, matchTopic } from '../src/lib/rank';
import { refresh } from '../src/lib/refresh';
import { trainTaste } from '../src/lib/taste';
import { includesWord, norm } from '../src/lib/text';

const NOW = Date.UTC(2026, 11, 22, 12);
const H = 3600e3;
let n = 0;
const art = (title: string, o: Partial<Article> = {}): Article => ({
  id: `a${n++}`, title, url: `https://example.com/${n}`, source: '甲新聞', excerpt: null, publishedAt: NOW - H, image: null, fetchedAt: NOW, foundBy: [], ...o,
});
const topic = (text: string, o: Partial<Topic> = {}): Topic => ({ id: `t-${text}`, text, related: [], exclude: [], priority: 'normal', createdAt: 0, slot: 0, ...o });
const none = trainTaste([]);

describe('言葉の当てはまり', () => {
  it.each([
    ['生成AIの新モデル', 'AI', true], ['He said so', 'AI', false], ['MacBook Airが安い', 'ai', false],
    ['ＡＩ半導体', 'AI', true], ['iPhone18が登場', 'iPhone', false], ['iPhone 18が登場', 'iPhone', true],
    ['C++の新仕様', 'C++', true], ['日本の宇宙開発', '宇宙 日本', true], ['宇宙開発', '宇宙 日本', false],
  ])('%s ← %s', (t, w, want) => expect(includesWord(norm(t), w)).toBe(want));
  it('見出し＞関連語＞紹介文＞検索の順に強く、除く言葉で消える', () => {
    const t = topic('半導体', { related: ['TSMC'], exclude: ['セール'] });
    expect(matchTopic(art('半導体が不足'), t)?.strength).toBe(1);
    expect(matchTopic(art('TSMCが増産'), t)?.where).toBe('related');
    expect(matchTopic(art('工場を新設', { excerpt: '半導体の工場' }), t)?.where).toBe('body');
    expect(matchTopic(art('新工場', { foundBy: [t.id] }), t)?.where).toBe('search');
    expect(matchTopic(art('半導体セール'), t)).toBeNull();
    expect(matchTopic(art('天気'), t)).toBeNull();
  });
});

describe('同じ話題をまとめる', () => {
  it('言い回しの違う同じニュースは束ね、別のニュースは分ける', () => {
    const a = [
      art('TSMC、熊本第2工場の稼働を2027年に延期'), art('TSMC熊本第2工場、稼働延期へ 2027年', { source: '乙' }),
      art('ラピダス、北海道の工場で試作ラインを稼働'), art('任天堂、新型ゲーム機の価格を改定'), art('ソニー、新型ゲーム機の値下げを検討'),
      art('グーグル、検索に新しいAI機能を追加'), art('アップル、写真アプリに新しいAI機能を追加'),
    ];
    const c = clusterArticles(a);
    expect(c.filter((x) => x.length > 1).map((x) => new Set(x.map((m) => m.id)))).toEqual([new Set([a[0].id, a[1].id])]);
  });
  it('同じ見出しでも48時間以上離れていれば別', () => {
    expect(clusterArticles([art('今日の天気'), art('今日の天気', { publishedAt: NOW - 80 * H })])).toHaveLength(2);
    expect(clusterArticles([art('今日の天気'), art('今日の 天気')])).toHaveLength(1);
  });
  it('2000件でも2秒以内', () => {
    const w = ['半導体', '工場', '宇宙', 'ロケット', '政府', '株価', '新型', 'スマホ', '選挙', '医療', '気温', '地震', '電池', '自動車', '映画'];
    const many = Array.from({ length: 2000 }, (_, i) => art(`${w[i % 15]}と${w[(i * 7) % 13]}の${w[(i * 11) % 14]}で${i}番目`, { publishedAt: NOW - (i % 160) * H }));
    const t = performance.now();
    clusterArticles(many);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('採点', () => {
  const s0 = topic('半導体', { slot: 0 }), s1 = topic('AI', { slot: 1 });
  it('同じ入力なら毎回同じ点（乱数なし）', () => {
    const a = [art('AI半導体の需要'), art('半導体の歴史')];
    expect(buildStories(a, [s0, s1], none, NOW)).toEqual(buildStories(a, [s0, s1], none, NOW));
  });
  it('2つのトピックが重なる記事が上に来る。点の内訳は合計と合う', () => {
    const r = buildStories([art('半導体の歴史'), art('AI半導体の需要')], [s0, s1], none, NOW);
    expect(r[0].lead.title).toBe('AI半導体の需要');
    expect(r[0].hits).toHaveLength(2);
    const { total, match, fresh, cross, buzz } = r[0].score;
    expect(Math.abs(total - (match + fresh + cross + buzz))).toBeLessThanOrEqual(1);
  });
  it('優先度と新しさが効く', () => {
    const hi = buildStories([art('半導体')], [{ ...s0, priority: 'high' }], none, NOW)[0].score.total;
    const lo = buildStories([art('半導体')], [{ ...s0, priority: 'low' }], none, NOW)[0].score.total;
    expect(hi).toBeGreaterThan(lo);
    expect(freshness(NOW - 12 * H, NOW)).toBeCloseTo(0.5);
    expect(freshness(NOW + H, NOW)).toBe(1);
  });
  it('当てはまらない記事は出さない。スロットが空なら全部出す', () => {
    expect(buildStories([art('天気')], [s0], none, NOW)).toHaveLength(0);
    expect(buildStories([art('天気')], [], none, NOW)).toHaveLength(1);
  });
});

describe('好みの学習', () => {
  const fb = (text: string, label: 0 | 1, weight = 2): Feedback => ({ id: `f${n++}`, text, source: '甲', label, weight, at: 0 });
  const like = ['ロケット打ち上げ成功', '月面探査ロケットの計画', '火星探査機が着陸'], hate = ['芸能人の熱愛報道', '人気俳優が結婚報道', '芸能界の引退報道'];
  it('答えが足りないうちは何もしない', () => {
    expect(trainTaste([fb(like[0], 1), fb(hate[0], 0)]).judge('ロケット', '甲').value).toBe(0);
  });
  it('初めて見る記事でも好みを当てる', () => {
    const t = trainTaste([...like.map((x) => fb(x, 1)), ...hate.map((x) => fb(x, 0))]);
    expect(t.ready).toBe(true);
    expect(t.judge('新型ロケットの探査計画', '乙').value).toBeGreaterThan(0.3);
    expect(t.judge('女優の熱愛報道', '乙').value).toBeLessThan(-0.3);
    expect(t.judge('ロケット', '乙').why).toContain('ロケット');
  });
});

describe('要点', () => {
  it('似た話ばかり選ばない', () => {
    const s = buildStories([art('半導体工場を熊本に新設'), art('半導体工場を熊本県に追加新設'), art('半導体の株価が急落'), art('半導体の輸出規制を強化')], [topic('半導体')], none, NOW);
    expect(new Set(pickDigest(s).map((x) => x.id)).size).toBe(3);
    expect(pickDigest([])).toEqual([]);
  });
  it('原文の文だけを抜き出し、途中で切れた文は使わない', () => {
    const e = ['TSMCは熊本第2工場の稼働を延期すると発表した。理由は需要の減少だと説明している。', '熊本第2工場の稼働延期が発表された。地元の自治体は影響を調べている。続きは途中で切れて…'];
    const out = keySentences(e.map((x) => art('t', { excerpt: x })));
    expect(out).toHaveLength(3);
    for (const o of out) expect(e.join('')).toContain(o.text);
    expect(out.some((o) => o.text.endsWith('…'))).toBe(false);
  });
  it('2社以上に出た言葉だけを候補にする', () => {
    const w = risingWords([art('ロケット打ち上げ'), art('ロケット失敗', { source: '乙' }), art('将棋')], [], NOW);
    expect(w).toContain('ロケット');
    expect(w).not.toContain('将棋');
  });
});

describe('昨日から増えた記事', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const seen = nextVisit(null, at(21, 22));
  const list = (a: Article[], v: Visit | null, now: number, read: string[] = []) =>
    morningStories(buildStories(a, [], none, now), v, (id) => read.includes(id), now).map((s) => s.lead.title);
  const fresh = art('朝の記事', { publishedAt: at(22, 5), fetchedAt: at(22, 7) });
  const night = art('昨夜もう届いた話', { publishedAt: at(21, 20), fetchedAt: at(21, 21) });
  const old = art('先週の古い話題', { publishedAt: at(15, 9), fetchedAt: at(22, 7) });

  it('前に見た後で届いた、昨日以降の未読だけを出す', () => {
    const v = nextVisit(seen, at(22, 7));
    expect(list([fresh, night, old], v, at(22, 7))).toEqual(['朝の記事']);
    expect(list([fresh], v, at(22, 7), [fresh.id])).toEqual([]);
  });
  it('朝の4時から11時まで。同じ朝に開き直しても残る', () => {
    const v = nextVisit(nextVisit(seen, at(22, 7)), at(22, 10));
    expect(list([fresh], v, at(22, 10, 59))).toHaveLength(1);
    expect(list([fresh], v, at(22, 11))).toEqual([]);
  });
  it('夜中の2時に見た分は前の日に数える', () => {
    const v = nextVisit(nextVisit(seen, at(22, 2)), at(22, 7));
    expect(v.since).toBe(at(22, 2));
  });
  it('初めて使う日と、閉じた後は出さない', async () => {
    expect(list([fresh], nextVisit(null, at(22, 7)), at(22, 7))).toEqual([]);
    await db.kv.clear();
    await recordVisit(at(21, 22));
    await recordVisit(at(22, 7));
    await closeMorning();
    await recordVisit(at(22, 8));
    const v = (await db.kv.get('visit'))!.value as Visit;
    expect(list([fresh], v, at(22, 8))).toEqual([]);
    expect(nextVisit(v, at(23, 7)).closed).toBe(false);
  });
});

describe('保存と引き継ぎ', () => {
  beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });
  afterEach(() => vi.unstubAllGlobals());

  it('URLの付け足しを外して同じ記事とみなす', () => {
    expect(articleId('https://e.com/a?ref=rss&utm_source=x')).toBe(articleId('https://e.com/a'));
    expect(canonicalUrl('https://e.com/a?id=1#x')).toBe('https://e.com/a?id=1');
  });
  it('トピック：空きスロットに入る・重複を断る・入れ替え', async () => {
    const a = await addTopic(' AI '), b = await addTopic('宇宙');
    expect([a.slot, b.slot, a.text]).toEqual([0, 1, 'AI']);
    await expect(addTopic('ａｉ')).rejects.toThrow('同じ');
    await placeTopic(a.id, 1);
    expect((await db.topics.get(b.id))?.slot).toBe(0);
    await expect(editTopic(a.id, { text: '宇宙' })).rejects.toThrow('同じ');
    expect(splitWords('a、b, a,,')).toEqual(['a', 'b']);
  });
  it('バックアップを書き出して戻せる。壊れたものは断り、今のデータを残す', async () => {
    await addTopic('AI');
    const a = art('x');
    await toggleSaved(a);
    await markRead(a);
    await setInterest(a, 0);
    const raw = await exportData();
    await db.topics.clear();
    await importData(raw);
    expect(await db.topics.count()).toBe(1);
    expect((await db.feedback.get(a.id))?.label).toBe(0);
    const bad = JSON.parse(raw);
    bad.saved[0].article.url = 'javascript:alert(1)';
    await expect(importData(JSON.stringify(bad))).rejects.toThrow('壊れて');
    await expect(importData('{')).rejects.toThrow('読めません');
    expect(await db.saved.count()).toBe(1);
  });

  const serve = (fn: (q: URLSearchParams) => unknown) => vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const body = fn(new URL(u, 'http://x').searchParams);
    return Response.json(body, { status: body && typeof body === 'object' && 'error' in body ? 502 : 200 });
  }));
  const item = (title: string, o = {}) => ({ title, url: `https://e.com/${encodeURIComponent(title)}`, source: 'S', excerpt: null, publishedAt: Date.now() - H, image: null, ...o });

  it('足りないトピックだけGoogleに聞き、1か所の失敗で止まらない', async () => {
    await addTopic('AI');
    await addTopic('宇宙');
    const asked: string[] = [];
    serve((q) => {
      if (q.get('q')) asked.push(q.get('q')!);
      if (q.get('src') === 'cnn') return { error: '時間内に応答がありませんでした' };
      if (q.get('src') === 'gigazine') return { title: 'G', items: Array.from({ length: 9 }, (_, i) => item(`AI の話 ${i}`)) };
      return { title: '', items: q.get('q') ? [item('星の話')] : [] };
    });
    const r = await refresh();
    expect(asked).toEqual(['宇宙']);
    expect(r.added).toBe(10);
    expect(r.statuses.find((s) => s.id === 'cnn')).toMatchObject({ ok: false, error: '時間内に応答がありませんでした' });
    expect((await refresh()).added).toBe(0);
    expect(Object.values((await db.logs.toArray())[0].topics)).toEqual([9, 1]);
  });
  it('期限切れの記事は消えても、保存した記事は残る', async () => {
    const old = art('古い', { fetchedAt: Date.now() - 30 * 24 * H });
    await db.articles.put(old);
    await toggleSaved(old);
    serve(() => ({ title: '', items: [] }));
    await refresh();
    expect(await db.articles.count()).toBe(0);
    expect((await db.saved.get(old.id))?.article.title).toBe('古い');
  });

  it('V6.4のデータを引き継ぎ、旧パスワードを消す', async () => {
    const name = 'MigrateTest';
    const v6 = new Dexie(name);
    v6.version(1).stores({ users: 'id, email', keywords: 'id, user_id, text', newsItems: 'id, url, language, published_at', keywordNews: 'id, keyword_id, news_item_id', favorites: 'id, user_id, news_item_id', calendarEntries: 'id, user_id, date' });
    await v6.table('users').add({ id: 'u', email: 'a@b', password_hash: 'c2VjcmV0' });
    await v6.table('keywords').bulkAdd([{ id: 'k1', user_id: 'u', text: 'AI', priority: 'high', created_at: 1 }, { id: 'k2', user_id: 'v', text: 'ai', priority: 'low', created_at: 2 }]);
    await v6.table('newsItems').add({ id: 'n', title: '記事', url: 'https://e.com/1', source: 'S', published_at: 5, fetched_at: 6, thumbnail_url: 'https://picsum.photos/1', excerpt: '嘘' });
    await v6.table('favorites').add({ id: 'f', user_id: 'u', news_item_id: 'n', liked_at: 7 });
    v6.close();
    const v7 = new AppDatabase(name);
    await v7.open();
    expect((await v7.topics.toArray()).map((t) => [t.text, t.slot, t.priority])).toEqual([['AI', 0, 'high']]);
    expect((await v7.saved.toArray())[0]).toMatchObject({ savedAt: 7, article: { title: '記事', image: null, publishedAt: null } });
    expect(v7.tables.map((t) => t.name)).not.toContain('users');
    v7.close();
  });
});
