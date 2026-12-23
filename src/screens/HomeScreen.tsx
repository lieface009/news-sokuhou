import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, RefreshCw, Search, X } from 'lucide-react';
import { addTopic } from '../lib/actions';
import { closeMorning } from '../lib/morning';
import type { Story } from '../lib/rank';
import { norm } from '../lib/text';
import { inFocus, type Focus } from '../ui/focus';
import { GenCard } from '../ui/GenCard';
import { LeadStory, StoryRow } from '../ui/Rows';
import { clock } from '../ui/time';
import { useFeed } from '../ui/useFeed';
import { Venn } from '../ui/Venn';

const PAGE = 20;
const STARTERS = ['AI', '発酵', '植物', 'ビール', '半導体', '宇宙'];

export function HomeScreen() {
  const f = useFeed();
  const [focus, setFocus] = useState<Focus>(null);
  const [sort, setSort] = useState<'score' | 'new'>('score');
  const [unread, setUnread] = useState(false);
  const [q, setQ] = useState<string | null>(null); // null は検索欄を閉じている
  const [limit, setLimit] = useState(PAGE);
  const [allNew, setAllNew] = useState(false);

  const hasSlot = f.slots.some(Boolean);
  const plain = focus === null && q === null;
  const fresh = plain ? f.morning : []; // 絞り込み中は、朝の一覧を挟まない

  const shown = useMemo(() => {
    const words = norm(q ?? '').split(/\s+/).filter(Boolean);
    const list = f.stories.filter((s) =>
      inFocus(s, focus) &&
      (!unread || !s.members.some((m) => f.reads.has(m.id))) &&
      words.every((w) => s.members.some((m) => norm(`${m.title} ${m.excerpt ?? ''} ${m.source}`).includes(w))));
    return sort === 'new' || !hasSlot ? [...list].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)) : list;
  }, [f.stories, f.reads, focus, unread, q, sort, hasSlot]);
  const freshIds = new Set(fresh.map((s) => s.id));
  const rest = shown.filter((s) => !freshIds.has(s.id));
  const [lead, ...others] = fresh.length ? [fresh[0], ...fresh.slice(1)] : rest;

  const failed = f.statuses.filter((s) => !s.ok);
  const date = new Date(f.now);

  return (
    <>
      <header className="mast">
        <div>
          <h1><span>{date.getMonth() + 1}月{date.getDate()}日</span> {'日月火水木金土'[date.getDay()]}曜日</h1>
          <p>{f.lastFetch ? `${clock(f.lastFetch)}に更新` : 'NEWS速報くん'}</p>
        </div>
        <button className="icon-btn" aria-label={q === null ? '検索と並び順を開く' : '検索と並び順を閉じる'} aria-expanded={q !== null} onClick={() => { setQ(q === null ? '' : null); setUnread(false); }}>
          {q === null ? <Search size={22} /> : <X size={22} />}
        </button>
        <button className="icon-btn" onClick={() => void f.refreshNow()} disabled={f.loading} aria-label="更新する">
          <RefreshCw size={21} className={f.loading ? 'spin' : ''} />
        </button>
      </header>
      {q !== null && (
        <div className="tray">
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="記事を検索" aria-label="記事を検索" />
          <div className="tray-row">
            {hasSlot && (
              <div className="seg" role="group" aria-label="並び順">
                <button aria-pressed={sort === 'score'} onClick={() => setSort('score')}>注目順</button>
                <button aria-pressed={sort === 'new'} onClick={() => setSort('new')}>新着順</button>
              </div>
            )}
            <button className="chip" aria-pressed={unread} onClick={() => setUnread(!unread)}>未読だけ</button>
          </div>
        </div>
      )}

      {f.ready && !hasSlot ? <Welcome /> : (
        <div className="home-top">
          {plain && <GenCard line={sayNow(f.stories, fresh, f.loading, date)} />}
          <TopicStrip focus={focus} setFocus={(x) => { setFocus(x); setLimit(PAGE); }} />
        </div>
      )}

      {failed.length > 0 && failed.length * 2 >= f.statuses.length && !f.loading && (
        <p className="warn">
          {failed.length === f.statuses.length ? 'ニュースを取得できませんでした。前に取得した記事を表示しています。' : `${failed.length}か所の配信元につながりませんでした。`}
          <Link to="/settings">詳しく見る</Link>
        </p>
      )}

      {fresh.length > 0 && (
        <div className="section">
          <h2>昨日から増えた記事 <span>{fresh.length}件</span></h2>
          <button className="icon-btn" aria-label="増えた記事の一覧を閉じる" onClick={() => void f.attempt(closeMorning)}><X size={20} /></button>
        </div>
      )}
      <section className="stories" aria-label={fresh.length ? '昨日から増えた記事' : 'ニュース'} aria-busy={f.loading}>
        {lead && <LeadStory story={lead} />}
        {(fresh.length ? others.slice(0, allNew ? undefined : 4) : others.slice(0, limit)).map((s) => <StoryRow key={s.id} story={s} />)}
      </section>
      {fresh.length > 5 && !allNew && <button className="btn wide" onClick={() => setAllNew(true)}>増えた記事をあと{fresh.length - 5}件見る</button>}

      {fresh.length > 0 && rest.length > 0 && (
        <>
          <div className="section"><h2>これまでの記事</h2></div>
          <section className="stories" aria-label="これまでの記事">{rest.slice(0, limit).map((s) => <StoryRow key={s.id} story={s} />)}</section>
        </>
      )}
      {rest.length > limit && <button className="btn wide" onClick={() => setLimit(limit + PAGE)}>もっと見る（残り{rest.length - limit}件）</button>}

      {f.ready && shown.length === 0 && (
        <p className="empty">
          {f.loading ? 'ニュースを集めています'
            : f.stories.length === 0 ? hasSlot ? '当てはまる記事がまだありません。トピックに関連語を足すと見つかりやすくなります。' : '記事がまだありません。右上のボタンで更新してください。'
              : focus === 'cross' ? '2つ以上のトピックが重なる記事は、今はありません。' : 'この条件に合う記事はありません。'}
        </p>
      )}
    </>
  );
}

function sayNow(stories: Story[], fresh: Story[], loading: boolean, date: Date): string {
  const h = date.getHours();
  const hello = h >= 4 && h < 11 ? 'おはよう！' : h >= 11 && h < 18 ? 'おつかれさん。' : 'こんばんは。';
  if (!stories.length) return loading ? `${hello}今、ニュースを仕込んでるところだよ。` : `${hello}今日はまだ静かだね。`;
  if (fresh.length) return `${hello}昨日から${fresh.length}件増えたよ。`;
  const cross = stories.filter((s) => s.hits.length > 1).length;
  return cross ? `${hello}重なる話題が${cross}件あるよ。` : `${hello}集まった話題は${stories.length}件だね。`;
}

/** 3つのトピックと重なり。押すと絞り込む */
function TopicStrip({ focus, setFocus }: { focus: Focus; setFocus(f: Focus): void }) {
  const { slots, stories } = useFeed();
  const count = (i: number) => stories.filter((s) => s.hits.some((h) => h.slot === i)).length;
  const cross = stories.filter((s) => s.hits.length > 1).length;
  const many = slots.filter(Boolean).length > 1;
  const lit = typeof focus === 'number' ? [focus] : [0, 1, 2].filter((i) => slots[i]);
  return (
    <section className="strip" aria-label="トピック">
      <button className="strip-venn" disabled={!many} aria-pressed={focus === 'cross'} aria-label={`重なる記事 ${cross}件`} onClick={() => setFocus(focus === 'cross' ? null : 'cross')}>
        <Venn on={lit} center={many ? cross : undefined} />
        {many && <span>重なり</span>}
      </button>
      <div className="strip-list">
        {slots.map((t, i) => (t ? (
          <button key={t.id} className={`strip-item c${i}`} aria-pressed={focus === i} onClick={() => setFocus(focus === i ? null : i)}>
            <i /><b>{t.text}</b><span>{count(i)}件</span>
          </button>
        ) : <Link key={i} className={`strip-item c${i} vacant`} to="/keywords"><i /><b>トピックを足す</b></Link>))}
      </div>
      <Link className="icon-btn strip-edit" to="/keywords" aria-label="トピックを編集する"><Pencil size={18} /></Link>
    </section>
  );
}

function Welcome() {
  const f = useFeed();
  const [text, setText] = useState('');
  const add = async (name: string) => {
    if (await f.attempt(() => addTopic(name), `「${name.trim()}」を追加しました`)) setText('');
  };
  return (
    <section className="welcome">
      <Venn on={[0, 1, 2]} />
      <h2>追いかけたいことを、3つまで重ねる</h2>
      <p>重なった所のニュースが、上に来ます。</p>
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); void add(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder="追いかけたいトピック" aria-label="新しいトピック" enterKeyHint="done" />
        <button className="btn primary" disabled={!text.trim()}>追加</button>
      </form>
      <div className="pool wrap">{STARTERS.map((s) => <button key={s} className="chip" onClick={() => void add(s)}>{s}</button>)}</div>
    </section>
  );
}
