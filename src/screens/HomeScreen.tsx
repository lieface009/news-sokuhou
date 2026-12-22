import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Search, Sparkles } from 'lucide-react';
import { addTopic, placeTopic } from '../lib/actions';
import { pickDigest } from '../lib/digest';
import { norm } from '../lib/text';
import type { Story } from '../lib/rank';
import { aiState, summarizeStories } from '../lib/deviceAi';
import { Morning } from '../ui/Morning';
import { inFocus, type Focus } from '../ui/focus';
import { RadioButton } from '../ui/RadioBar';
import { SlotRings } from '../ui/SlotRings';
import { StoryCard } from '../ui/StoryCard';
import { clock } from '../ui/time';
import { useFeed } from '../ui/useFeed';
import { useAsync } from '../ui/useAsync';

const PAGE = 20;
const STARTERS = ['AI', '半導体', '宇宙', 'ゲーム', '経済', 'スマホ'];

export function HomeScreen() {
  const f = useFeed();
  const [focus, setFocus] = useState<Focus>(null);
  const [sort, setSort] = useState<'score' | 'new'>('score');
  const [unread, setUnread] = useState(false);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const hasSlot = f.slots.some(Boolean);
  const pool = f.topics.filter((t) => t.slot == null);

  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const list = f.stories.filter((s) =>
      inFocus(s, focus) &&
      (!unread || !s.members.some((m) => f.reads.has(m.id))) &&
      words.every((w) => s.members.some((m) => norm(`${m.title} ${m.excerpt ?? ''} ${m.source}`).includes(w))));
    return sort === 'new' || !hasSlot ? [...list].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)) : list;
  }, [f.stories, f.reads, focus, unread, q, sort, hasSlot]);

  const add = async (name: string) => {
    if (await f.attempt(() => addTopic(name), `「${name.trim()}」を追加しました`)) setText('');
  };
  const failed = f.statuses.filter((s) => !s.ok);

  return (
    <>
      <header className="head">
        <div>
          <h1>インテリジェンス・フィード</h1>
          <p>{f.lastFetch ? `${clock(f.lastFetch)}に更新` : '情報の交差地点を探索する'}</p>
        </div>
        <button className="icon-btn boxed" onClick={() => void f.refreshNow()} disabled={f.loading} aria-label="更新する">
          <RefreshCw size={20} className={f.loading ? 'spin' : ''} />
        </button>
      </header>

      {f.morning.length > 0 && <Morning stories={f.morning} />}

      <SlotRings focus={focus} setFocus={setFocus} onEmpty={() => input.current?.focus()} />

      <form className="add-row" onSubmit={(e) => { e.preventDefault(); void add(text); }}>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={40}
          placeholder="追いかけたいトピック" aria-label="新しいトピック" enterKeyHint="done" />
        <button className="btn primary" disabled={!text.trim()}>追加</button>
      </form>

      {f.ready && f.topics.length === 0 ? (
        <div className="pool">
          {STARTERS.map((s) => <button key={s} className="chip" onClick={() => void add(s)}>{s}</button>)}
        </div>
      ) : pool.length > 0 && (
        <div className="pool" role="group" aria-label="スロットに入っていないトピック">
          {pool.map((t) => (
            <button key={t.id} className="chip" draggable onDragStart={(e) => e.dataTransfer.setData('text/topic', t.id)}
              onClick={() => {
                const free = f.slots.findIndex((s) => !s);
                if (free >= 0) void f.attempt(() => placeTopic(t.id, free));
                else f.toast('スロットがいっぱいです。どれかを外してください');
              }}>{t.text}</button>
          ))}
        </div>
      )}

      {failed.length > 0 && failed.length * 2 >= f.statuses.length && !f.loading && (
        <p className="warn">
          {failed.length === f.statuses.length ? 'ニュースを取得できませんでした。前に取得した記事を表示しています。' : `${failed.length}か所の配信元につながりませんでした。`}
          <Link to="/settings">詳しく見る</Link>
        </p>
      )}

      {hasSlot && f.stories.length > 3 && f.morning.length === 0 && <Digest stories={f.stories} />}

      <div className="tools">
        <label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="記事を検索" aria-label="記事を検索" />
        </label>
        {hasSlot && (
          <div className="seg" role="group" aria-label="並び順">
            <button aria-pressed={sort === 'score'} onClick={() => setSort('score')}>注目順</button>
            <button aria-pressed={sort === 'new'} onClick={() => setSort('new')}>新着順</button>
          </div>
        )}
        <button className="chip" aria-pressed={unread} onClick={() => setUnread(!unread)}>未読だけ</button>
      </div>

      <section className="stories" aria-label="ニュース" aria-busy={f.loading}>
        {shown.slice(0, limit).map((s, i) => <StoryCard key={s.id} story={s} big={i === 0} />)}
      </section>
      {shown.length > limit && <button className="btn wide" onClick={() => setLimit(limit + PAGE)}>もっと見る（残り{shown.length - limit}件）</button>}
      {f.ready && shown.length === 0 && (
        f.loading ? <p className="empty">ニュースを集めています</p> : (
          <p className="empty">
            {f.stories.length === 0
              ? hasSlot ? '当てはまる記事がまだありません。トピックに関連語を足すと見つかりやすくなります。' : '記事がまだありません。右上のボタンで更新してください。'
              : focus === 'cross' ? '2つ以上のトピックが重なる記事は、今はありません。' : 'この条件に合う記事はありません。'}
          </p>
        )
      )}
    </>
  );
}

function Digest({ stories }: { stories: Story[] }) {
  const { open, toast } = useFeed();
  const ai = useAsync(aiState, 'none');
  const [out, setOut] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const picks = useMemo(() => pickDigest(stories), [stories]);

  const run = async () => {
    setBusy(ai === 'needs-download' ? 'AIを準備しています' : 'まとめています');
    try {
      const lines = await summarizeStories(stories, (r) => setBusy(r < 1 ? `AIを準備しています ${Math.round(r * 100)}%` : 'まとめています'));
      if (!lines.length) throw new Error();
      setOut(lines);
    } catch {
      toast('AIでまとめられませんでした。もう一度試してください');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="digest">
      <div className="morning-head"><h2>今日の要点</h2><RadioButton /></div>
      {out ? (
        <>
          <ul className="points">{out.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="note">端末内のAIが見出しと紹介文から作りました。正確な内容は記事で確かめてください。</p>
        </>
      ) : (
        <ol>
          {picks.map((s) => (
            <li key={s.id}>
              <button onClick={() => open(s.lead.id)}>
                <span className="dots">{s.hits.map((h) => <i key={h.slot} className={`c${h.slot}`} />)}</span>{s.lead.title}
              </button>
            </li>
          ))}
        </ol>
      )}
      {ai !== 'none' && (
        <button className="btn" disabled={!!busy} onClick={() => (out ? setOut(null) : void run())}>
          <Sparkles size={17} aria-hidden /> {busy ?? (out ? '見出しに戻す' : 'AIで文章にまとめる')}
        </button>
      )}
    </section>
  );
}
