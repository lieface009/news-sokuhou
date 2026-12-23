import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as aiStatus, POST as ai } from '../api/ai';
import { retrySeconds } from '../api/_lib/gemini';
import { arxivUrl, epmcUrl, inAbstract, parseEpmc, plainWords, GET as papers } from '../api/papers';
import { parseArxiv } from '../api/_lib/parseFeed';
import { POST as voice } from '../api/voice';
import { resolveTarget } from '../api/feed';
import { SHELF_FEEDS, SHELVES } from '../shared/shelves';
import { SOURCES } from '../shared/sources';
import { exportData, importData } from '../src/lib/actions';
import { forVoice, SHOWS } from '../shared/host';
import { looksLikeKey } from '../shared/pass';
import { askAi, getPass, setPass } from '../src/lib/ai';
import { db, DEFAULT_SETTINGS, type Article, type RadioShow } from '../src/lib/db';
import { greeting, partAudio, pickShow, plainScript, prepareRest, heardIds, madeShow, showKey, spread, writeShow } from '../src/lib/radio';
import { refresh } from '../src/lib/refresh';
import { distinct, fillIppai, isBrew, nextOn, onAir, pickIppai, pickWeek } from '../src/lib/shows';
import { compareNews, plainWordsOf, relatedPapers, relevant } from '../src/lib/more';
import { addOwnTerm, lookUp, pieces } from '../src/lib/terms';
import { inJapanese, splitText, untranslated } from '../src/lib/translate';

const H = 3600e3, NOW = Date.now();
let n = 0;
const art = (title: string, o: Partial<Article> = {}): Article => ({
  id: `v${n++}`, title, url: `https://example.com/v${n}`, source: 'S', excerpt: null, publishedAt: NOW - H, image: null, fetchedAt: NOW, foundBy: [], ...o,
});

describe('棚と論文', () => {
  it('配信元のidが重ならず、棚のフィードを引ける', () => {
    const ids = [...SOURCES, ...SHELF_FEEDS].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of SHELF_FEEDS) expect(resolveTarget(new URLSearchParams({ src: f.id }))?.url).toBe(f.url);
    expect(SHELVES.filter((s) => s.main).map((s) => s.name)).toEqual(['植物', 'バイオ', '食品', '飲料', '酒類']);
  });
  it('Europe PMC：概要の小見出し・査読前・訂正記事を正しく扱う', () => {
    const r = parseEpmc(JSON.stringify({ resultList: { result: [
      { id: '1', source: 'MED', title: 'Koji &lt;i&gt;fermentation&lt;/i&gt; of <b>soy</b>.', authorString: 'A B, C D.', journalInfo: { journal: { title: 'Food Chem' } }, abstractText: '<h4>Background</h4>Soy is common.', firstPublicationDate: '2026-12-20' },
      { id: 'PPR9', source: 'PPR', title: 'Yeast', abstractText: 'x', firstPublicationDate: '2026-12-19' },
      { id: '3', source: 'MED', title: 'Correction: Koji', abstractText: 'x' }, { title: 'idなし' }, { id: 'PPR10', source: 'PPR', title: 'yeast.', abstractText: 'x' },
    ] } }));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ title: 'Koji fermentation of soy', source: 'Food Chem', excerpt: 'Background：Soy is common.', url: 'https://europepmc.org/article/MED/1', preprint: false, publishedAt: Date.UTC(2026, 11, 20) });
    expect(r[1]).toMatchObject({ source: 'プレプリント', preprint: true });
  });
  it('arXiv：概要・著者・リンクを取る', () => {
    const r = parseArxiv(`<feed><title>q</title><entry><id>http://arxiv.org/abs/2612.1v1</id><published>2026-12-21T10:00:00Z</published><title>A
      model</title><summary> We show
      this. </summary><author><name>X Y</name></author><author><name>Z</name></author><link href="http://arxiv.org/abs/2612.1v1" rel="alternate" type="text/html"/><link title="pdf" href="http://arxiv.org/pdf/2612.1v1" rel="related"/></entry></feed>`);
    expect(r[0]).toMatchObject({ title: 'A model', excerpt: 'We show this.', authors: 'X Y, Z', url: 'https://arxiv.org/abs/2612.1v1', preprint: true });
  });
  it('棚の検索文は、かっこと引用符がそろっている', () => {
    for (const s of SHELVES) {
      const q = s.papers?.query ?? '';
      expect([...q].filter((c) => c === '(').length).toBe([...q].filter((c) => c === ')').length);
      expect([...q].filter((c) => c === '"').length % 2).toBe(0);
      if (s.papers?.from === 'epmc') expect(q).toMatch(/^\(TITLE:"[^"]+".*\) NOT \(TITLE:/);
    }
  });
  it('検索の命令を混ぜられない', async () => {
    expect(plainWords('koji) OR (TITLE:"x" AND y')).toBe('koji TITLE x y');
    expect(inAbstract('sake yeast')).toBe('TITLE_ABS:"sake" AND TITLE_ABS:"yeast"');
    expect(epmcUrl('koji', Date.UTC(2026, 11, 22), 10, 5)).toContain('2026-12-12');
    expect(arxivUrl('all:a', 5, true)).toContain('sortBy=submittedDate');
    expect((await papers(new Request('http://h/api/papers?q=()'))).status).toBe(400);
  });
});

describe('AIの受け口', () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  let replies: Response[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.stubEnv('APP_PASSCODE', 'ひみつの合言葉です');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string, o: RequestInit) => {
      calls.push({ url, body: JSON.parse(o.body as string) });
      return replies.shift()!;
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const send = (h: typeof ai, body: object) => h(new Request('http://h/api', { method: 'POST', body: JSON.stringify({ pass: 'ひみつの合言葉です', ...body }) }));
  const text = (v: unknown) => Response.json({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(v) }] }] });

  it('設定なし・違う合言葉・短すぎる合言葉では、Geminiを呼ばない', async () => {
    expect((await send(ai, { task: 'check', pass: 'x' })).status).toBe(401);
    vi.stubEnv('APP_PASSCODE', 'short');
    expect((await send(ai, { task: 'check', pass: 'short' })).status).toBe(503);
    vi.stubEnv('GEMINI_API_KEY', '');
    expect((await send(ai, { task: 'check' })).status).toBe(503);
    expect(calls).toHaveLength(0);
  });
  it('設定の確認：状態だけを返し、キーも合言葉も漏らさない', async () => {
    const list = (...m: string[]) => Response.json({ models: m.map((x) => ({ name: `models/${x}` })) });
    vi.stubGlobal('fetch', vi.fn(async () => replies.shift()!));
    replies = [list('gemini-3.8-flash', 'gemini-3.8-flash-tts')];
    const raw = await (await aiStatus()).text();
    expect(JSON.parse(raw)).toEqual({ key: 'ok', pass: 'ok', text: true, voice: true });
    expect(raw).not.toContain('ひみつ');
    replies = [new Response('', { status: 400 })];
    expect(await (await aiStatus()).json()).toMatchObject({ key: 'bad' });
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('APP_PASSCODE', '1234567');
    expect(await (await aiStatus()).json()).toEqual({ key: 'missing', pass: 'short', text: false, voice: false });
  });
  it('合言葉は、空白・全角・引用符の違いだけなら通す。大文字と小文字は区別する', async () => {
    vi.stubEnv('APP_PASSCODE', ' "Koji-2026" \n');
    const ok = async (pass: string) => (await send(ai, { task: 'check', pass })).status;
    expect(await ok('Koji-2026')).toBe(200);
    expect(await ok('　Ｋｏｊｉ－２０２６\u200b ')).toBe(200);
    expect(await ok('koji-2026')).toBe(401);
    expect(await ok('')).toBe(401);
    expect([looksLikeKey(`AIza${'x'.repeat(35)}`), looksLikeKey('Koji-2026')]).toEqual([true, false]);
  });
  it('論文の要約：形を決めて頼み、保存しない設定で送る', async () => {
    replies = [text({ did: 'a', found: 'b', caution: 'c' })];
    const r = await send(ai, { task: 'paper', title: 'T', abstract: 'x'.repeat(100) });
    expect(await r.json()).toEqual({ did: 'a', found: 'b', caution: 'c' });
    expect(calls[0].body).toMatchObject({ model: 'gemini-3.8-flash', store: false, response_format: { type: 'text', mime_type: 'application/json' } });
  });
  it('混んでいる時は次のモデルで試し、全部だめなら理由を返す', async () => {
    replies = [new Response('', { status: 503 }), text({ reading: '', short: 's', detail: 'd' })];
    expect((await send(ai, { task: 'term', word: 'ATP' })).status).toBe(200);
    replies = [new Response('', { status: 429 }), new Response('', { status: 429 })];
    const r = await send(ai, { task: 'term', word: 'ATP' });
    expect([r.status, ((await r.json()) as { error: string }).error]).toEqual([429, expect.stringContaining('無料枠の上限')]);
  });
  it('くらべる言葉：引用符を外し、知らない分野は生物側で探す', async () => {
    replies = [text({ ja: '「半導体」 密輸', en: '"chip smuggling"', paper: '', field: 'xyz' })];
    expect(await (await send(ai, { task: 'keys', title: 'T' })).json()).toEqual({ ja: '半導体 密輸', en: 'chip smuggling', paper: '', field: 'epmc' });
    expect((await send(ai, { task: 'compare', home: ['a'], abroad: [] })).status).toBe(400);
  });
  it('ラジオの原稿は、樽見ゲンとして頼む', async () => {
    replies = [text({ parts: [{ heading: 'h', text: 't' }] })];
    await send(ai, { task: 'radio', greeting: 'おはようございます', items: [{ title: 'a', source: 's', kind: 'home' }] });
    expect(calls[0].body.system_instruction).toContain('樽見ゲンです。');
    expect(calls[0].body.system_instruction).not.toContain(SHOWS.ippai.open);
    replies = [text({ parts: [{ heading: 'h', text: 't' }] })];
    await send(ai, { task: 'radio', show: 'week', greeting: 'おはようございます', items: [{ title: 'a', source: 's', kind: 'home' }] });
    expect(calls[1].body.system_instruction).toContain(SHOWS.week.open);
    expect(forVoice('樽見ゲンです。')).toBe('たるみゲンです。');
  });
  it('件数の合わない訳、知らない頼みごとを断る', async () => {
    replies = [text({ items: [] })];
    expect((await send(ai, { task: 'translate', items: [{ title: 'a' }] })).status).toBe(502);
    expect((await send(ai, { task: 'constructor' })).status).toBe(400);
  });
  it('声の回数制限：待てる長さなら待ち時間を返し、長ければ軽い方の声で作る', async () => {
    const limit = (s: string) => Response.json({ error: { message: `Rate limit exceeded for model x (limit: 3 requests per minute on Free Tier). Please retry in ${s} or upgrade`, code: 'too_many_requests' } }, { status: 429 });
    const wav = () => Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(2000)]).toString('base64') }] }] });
    replies = [limit('53s')];
    const r = await send(voice, { text: 'あ', maxWait: 90 });
    expect([r.status, await r.json()]).toEqual([429, { error: expect.stringContaining('53秒'), retryAfter: 53 }]);
    expect(calls).toHaveLength(1);
    replies = [limit('53s'), wav()];
    expect((await send(voice, { text: 'あ', maxWait: 20 })).status).toBe(200);
    expect(calls.at(-1)!.body.model).toBe('gemini-3.8-flash-lite-tts');
    replies = [limit('1h2m3s'), limit('1h2m3s')];
    expect((await send(voice, { text: 'あ' })).status).toBe(429);
    expect([retrySeconds('retry in 1m5.2s'), retrySeconds('nope')]).toEqual([66, null]);
  });
  it('音声：WAVをそのまま流し、原稿の指示タグを外す', async () => {
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(200_000, 7)]);
    replies = [Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: wav.toString('base64') }] }] })];
    const r = await send(voice, { text: 'こんにちは<laugh>', voice: 'なにか' });
    expect(Buffer.from(await r.arrayBuffer()).equals(wav)).toBe(true);
    expect(JSON.stringify(calls[0].body)).toContain('こんにちはlaugh');
    expect(calls[0].body.generation_config).toEqual({ speech_config: [{ voice: 'Sadachbia' }] });
    expect((await send(voice, { text: 'あ'.repeat(701) })).status).toBe(400);
  });
});

describe('覚えていた合言葉が古くなった時', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('忘れて、設定で入れ直せるようにする', async () => {
    await setPass('old');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: '合言葉が違います' }, { status: 401 })));
    await expect(askAi({ task: 'check' })).rejects.toThrow('入れ直して');
    expect(await getPass()).toBe('');
    await expect(askAi({ task: 'check' }, 'typed')).rejects.toThrow('合言葉が違います');
  });
});

describe('もっと知る', () => {
  beforeEach(async () => { await Promise.all(db.tables.map((x) => x.clear())); });
  afterEach(() => vi.unstubAllGlobals());
  const link = (title: string) => ({ title, url: `https://e.com/${title}`, source: 'S', at: 1 });

  it('話題の合う見出しだけ残し、自分自身と重複を除く', () => {
    const r = relevant(['米下院、半導体の密輸防止法案', '半導体の密輸 とは', '半導体株が上昇', '半導体の密輸 とは', '開いている 半導体 密輸の記事'].map(link), '半導体 密輸', ['開いている半導体密輸の記事']);
    expect(r.map((x) => x.title)).toEqual(['米下院、半導体の密輸防止法案', '半導体の密輸 とは']);
    expect(plainWordsOf('エヌビディアの半導体が密輸された疑い', 2)).toBe('エヌビディア 半導体');
  });

  it('国内外をくらべた結果を残し、開き直しても探し直さない', async () => {
    await setPass('p');
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
      const task = o?.body ? JSON.parse(o.body as string) : null;
      asked.push(task ? task.task : new URL(u, 'http://x').search);
      if (task?.task === 'keys') return Response.json({ ja: '半導体 密輸', en: 'chip smuggling', paper: 'koji enzyme', field: 'epmc' });
      if (task?.task === 'compare') return Response.json({ common: 'c', home: String(task.home.length), abroad: String(task.abroad.length) });
      const item = (title: string) => ({ title, url: `https://e.com/${title}`, source: 'S', excerpt: 'x', publishedAt: NOW, image: null });
      if (u.includes('/api/papers')) return Response.json({ title: '', items: u.includes('koji%20enzyme') ? [] : [1, 2, 3, 4].map((x) => item(`paper ${x}`)) });
      return Response.json({ title: '', items: u.includes('?en=') ? [item('Chip smuggling bill')] : [] });
    }));
    const a = art('半導体の密輸を取り締まる法案');
    const m = await compareNews(a);
    expect(m.news).toMatchObject({ home: [], compared: { home: '1', abroad: '1' } }); // 開いている記事も国内側に数える
    expect(m.news!.abroad).toHaveLength(1);
    const n0 = asked.length;
    await compareNews(a);
    expect(asked).toHaveLength(n0);
    const p = await relatedPapers(a); // 見つからなければ言葉を減らして探す。検索語は作り直さない
    expect(p.papers).toHaveLength(3);
    expect(asked.filter((x) => x === 'keys')).toHaveLength(1);
    expect((await db.articles.get(p.papers![0]))).toMatchObject({ kind: 'paper', shelves: ['search'] });
    expect((await db.more.get(a.id))?.news).not.toBeNull();
  });

  it('合言葉も翻訳もない端末では、使える方法を伝える', async () => {
    await expect(compareNews(art('半導体の話'))).rejects.toThrow('合言葉');
  });
});

describe('翻訳', () => {
  it('長い文は切れ目で分け、小数では切らず、文字を落とさない', () => {
    const s = 'It grew 3.5 percent. '.repeat(100);
    const p = splitText(s, 200);
    expect(p.every((x) => x.length <= 200 && x.endsWith('.'))).toBe(true);
    expect(p.join(' ')).toBe(s.trim());
    expect(splitText('no end')).toEqual(['no end']);
  });
  it('訳した記事から原文に戻せる', () => {
    const a = art('Title', { lang: 'en', excerpt: 'Body' });
    const j = inJapanese(a, { id: a.id, title: '題', excerpt: '本文', by: 'device' });
    expect([j.title, j.excerpt]).toEqual(['題', '本文']);
    expect(untranslated(j)).toEqual(a);
    expect(inJapanese(a, { id: a.id, title: '題', by: 'device' }).excerpt).toBe('Body');
  });
});

describe('ラジオと用語', () => {
  beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });
  afterEach(() => vi.unstubAllGlobals());

  it('棚が偏らず、読んだ記事と古いニュースは入らない', () => {
    const food = Array.from({ length: 5 }, (_, i) => art(`food${i}`, { lang: 'en', shelves: ['food'] }));
    const wine = art('wine', { lang: 'en', shelves: ['alcohol'], publishedAt: NOW - 5 * H });
    const old = art('old', { lang: 'en', shelves: ['plants'], publishedAt: NOW - 90 * H });
    expect(spread([...food, wine], 2).map((a) => a.shelves![0]).sort()).toEqual(['alcohol', 'food']);
    const picked = pickShow([], [...food, wine, old], (id) => id === wine.id, NOW).map((a) => a.title);
    expect(picked).toHaveLength(3);
    expect(picked).not.toContain('wine');
    expect(picked).not.toContain('old');
  });
  it('AIなしの原稿は、訳していない英語を読まない', () => {
    const at = new Date(2026, 11, 23, 7).getTime();
    expect(greeting(at)).toBe('おはようございます。12月23日、水曜日です');
    const p = plainScript([art('English', { lang: 'en' }), art('日本語の記事', { excerpt: '一文目。二文目。三文目。' })], at);
    expect(p).toHaveLength(1);
    expect(p[0].text).toContain('水曜日です。樽見ゲンです。');
    expect(p[0].text).toContain('日本語の記事。一文目。二文目。');
    expect(p[0].text).toMatch(/樽見ゲンでした。$/);
    expect(p[0].text).not.toContain('三文目');
    expect(plainScript([art('E', { lang: 'en' })], at)).toEqual([]);
  });
  it('同じ日の番組は作り直さず、声を変えた時は原稿だけ使い回す', async () => {
    await setPass('p');
    const f = vi.fn(async () => Response.json({ parts: [{ heading: 'h', text: 't' }] }));
    vi.stubGlobal('fetch', f);
    await writeShow('daily', [art('a')], 'Puck', NOW);
    expect((await madeShow('daily', 'Puck', NOW))?.voice).toBe('Puck');
    const s = await madeShow('daily', 'Achird', NOW);
    expect(f).toHaveBeenCalledTimes(1);
    expect([s?.voice, s?.items[0].title]).toEqual(['Achird', 'a']);
    expect(await madeShow('ippai', 'Puck', NOW)).toBeNull(); // 特別回は別の番組
    expect([(await heardIds('ippai', NOW)).size, (await heardIds('daily', NOW)).size]).toEqual([1, 0]);
  });
  it('声の用意：回数制限に当たったら待って同じ声で続け、同じ所を二重に頼まない', async () => {
    await setPass('p');
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const show: RadioShow = { day: 'd', voice: 'Sadachbia', at: 1, items: [], audio: [null, null, null], parts: ['一', '二', '三'].map((text) => ({ heading: '', text })) };
      await db.radio.put(show);
      const asked: string[] = [];
      let limited = 1;
      vi.stubGlobal('fetch', vi.fn(async (_: string, o: RequestInit) => {
        const { text } = JSON.parse(o.body as string);
        asked.push(text);
        if (text === '三' && limited-- > 0) return Response.json({ error: '待って', retryAfter: 40 }, { status: 429 });
        return new Response(new Uint8Array(10));
      }));
      const [a, b] = await Promise.all([partAudio(show, 0), partAudio(show, 0)]);
      expect(a.size + b.size).toBe(20);
      const rest = prepareRest(show, () => true);
      await vi.waitFor(() => expect(asked).toEqual(['一', '二', '三']));
      await new Promise((r) => setImmediate(r));
      await vi.advanceTimersByTimeAsync(41_000);
      await rest;
      expect(asked).toEqual(['一', '二', '三', '三']);
      expect((await db.radio.get('d'))!.audio.every(Boolean)).toBe(true);
      await prepareRest(show, () => true);
      expect(asked).toHaveLength(4); // 出来ている声は作り直さない
    } finally {
      vi.useRealTimers();
    }
  });
  it('特別回は金曜と土日だけ。1日の区切りは午前4時', () => {
    const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime(); // 12月25日が金曜
    expect([onAir('ippai', at(25, 3)), onAir('ippai', at(25, 5)), onAir('ippai', at(26, 3)), onAir('ippai', at(26, 5))]).toEqual([false, true, true, false]);
    expect([onAir('week', at(25, 20)), onAir('week', at(26, 9)), onAir('week', at(27, 9)), onAir('week', at(28, 3)), onAir('week', at(28, 9))]).toEqual([false, true, true, true, false]);
    expect([nextOn('ippai', at(23, 10)), nextOn('week', at(28, 9))]).toEqual(['12月25日', '1月2日']);
    expect(showKey('ippai', at(25, 9))).toBe('2026-12-25_ippai');
  });
  it('お酒と発酵の話題だけを見分ける', () => {
    for (const t of ['日本酒の「酒蔵」、2025年度は利益4割減', '蜂の巣から採取…独自の酵母でビール開発', 'Koji enzymes in soybean', 'A new brewery opens']) expect(isBrew(art(t)), t).toBe(true);
    for (const t of ['飲酒運転で逮捕', 'ワインレッドの新色スマホ', 'For the sake of science', '酒気帯び運転、ビールを飲み', '［連載小説15］白鷺醸造から', 'AIの新モデル']) expect(isBrew(art(t)), t).toBe(false);
    expect(isBrew(art('Holiday gift guide', { lang: 'en', shelves: ['alcohol'] }))).toBe(true);
  });
  it('ゲンの一杯：足りない時だけ検索で補い、宣伝と似た記事は入れない', async () => {
    const hit = (title: string, source = '新聞') => ({ title, url: `https://e.com/${encodeURIComponent(title)}`, source, excerpt: null, publishedAt: NOW - H, image: null });
    const f = vi.fn(async () => Response.json({ title: '', items: [
      hit('ブドウ「神紅」のクラフトビール誕生 松江の高生が協力'), hit('島根のブドウ「神紅」のクラフトビール誕生 高校生が協力'), hit('日本酒祭りを開催'), hit('酒蔵の診断', 'PR TIMES'), hit('欧州産の酒の組合設立 醸造所で発展図る'),
    ] }));
    vi.stubGlobal('fetch', f);
    const got = await fillIppai([], DEFAULT_SETTINGS, NOW);
    expect(got.map((a) => a.title)).toEqual(['ブドウ「神紅」のクラフトビール誕生 松江の高生が協力', '欧州産の酒の組合設立 醸造所で発展図る']);
    expect(await db.articles.count()).toBe(2);
    expect(await fillIppai([], { ...DEFAULT_SETTINGS, google: 'off' }, NOW)).toEqual([]);
    expect(await fillIppai([art('a'), art('b'), art('c')], DEFAULT_SETTINGS, NOW)).toHaveLength(3);
    expect(f).toHaveBeenCalledTimes(1);
    const wine = art('Wine news', { lang: 'en', shelves: ['alcohol'] }), beer = art('Beer sales grow', { lang: 'en', shelves: ['alcohol'], publishedAt: NOW - 9 * H });
    const p = pickIppai([], [wine, beer, art('AI chip', { lang: 'en', shelves: ['ai'] })], (id) => id === wine.id, NOW);
    expect(p.rest.map((a) => a.title)).toEqual(['Beer sales grow', 'Wine news']); // 聞いた記事は後回し
    expect(distinct([wine, wine], 2)).toHaveLength(1);
  });
  it('週末のまとめ：1週間に保存した記事を、保存した順に10本まで', () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, article: art(`記事${i}`), savedAt: NOW - i * 14 * H }));
    const got = pickWeek(rows, NOW).map((a) => a.title);
    expect([got.length, got[0], got.at(-1)]).toEqual([10, '記事9', '記事0']);
    expect(pickWeek([{ id: 'x', article: art('古い'), savedAt: NOW - 170 * H }], NOW)).toEqual([]);
  });
  it('続く漢字・カタカナは1語にまとめ、助詞は押せない', () => {
    const p = pieces('植物由来タンパク質の発酵を調べた。');
    expect(p.map((x) => x.text).join('')).toBe('植物由来タンパク質の発酵を調べた。');
    expect(p.filter((x) => x.word).map((x) => x.text)).toEqual(expect.arrayContaining(['植物由来', '発酵']));
    expect(p.find((x) => x.text === 'の')?.word).toBe(false);
  });
  it('一度調べた言葉はAIを呼ばず、自分のメモは消えない', async () => {
    await setPass('p');
    await addOwnTerm('ＡＴＰ', '電池みたいなもの', null);
    const f = vi.fn(async () => Response.json({ reading: 'エーティーピー', short: 's', detail: 'd' }));
    vi.stubGlobal('fetch', f);
    expect((await lookUp('ATP', '', null)).memo).toBe('電池みたいなもの');
    await lookUp('atp', '', null);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await db.terms.count()).toBe(1);
  });
  it('バックアップに用語は入り、合言葉は入らない', async () => {
    await setPass('ないしょ');
    await addOwnTerm('麹', '', null);
    const raw = await exportData();
    expect(raw).not.toContain('ないしょ');
    await db.terms.clear();
    await importData(raw);
    expect(await db.terms.count()).toBe(1);
    const v7 = JSON.parse(raw);
    delete v7.terms; delete v7.notes; delete v7.ja;
    await importData(JSON.stringify(v7)); // V7のバックアップも読める
  });
  it('棚の記事と論文を取り、論文は6時間あけ、論文は長く残す', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      asked.push(u);
      const items = u.includes('shelf=food') ? [{ title: 'P', url: 'https://e.com/p', source: 'J', excerpt: 'x', publishedAt: NOW - 20 * 24 * H, image: null, preprint: true }]
        : u.includes('src=sd-food') || u.includes('src=fooddive') ? [{ title: 'N', url: 'https://e.com/n', source: 'F', excerpt: null, publishedAt: NOW, image: null }] : [];
      return Response.json({ title: '', items });
    }));
    await refresh();
    const rows = await db.articles.toArray();
    expect(rows.find((a) => a.title === 'P')).toMatchObject({ kind: 'paper', lang: 'en', shelves: ['food'], preprint: true });
    expect(rows.filter((a) => a.title === 'N')).toHaveLength(1);
    expect(asked.some((u) => u.includes('src=nasa'))).toBe(false); // 閉じている棚は取りに行かない
    await refresh();
    expect(asked.filter((u) => u.includes('shelf=food'))).toHaveLength(1);
    await db.articles.toCollection().modify((a) => { a.fetchedAt -= 10 * 24 * H; });
    await refresh();
    expect((await db.articles.toArray()).some((a) => a.title === 'P')).toBe(true);
  });
});
