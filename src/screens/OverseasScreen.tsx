import { useMemo, useState } from 'react';
import { Languages, Search } from 'lucide-react';
import { SHELVES } from '../../shared/shelves';
import { patchSettings, type Article } from '../lib/db';
import { getPass } from '../lib/ai';
import { fetchFeed, shelfOn, store, toArticle } from '../lib/refresh';
import { norm } from '../lib/text';
import { translateByAi, translateText, translatorState } from '../lib/translate';
import { ArticleRow } from '../ui/ArticleRow';
import { useAsync } from '../ui/useAsync';
import { useFeed } from '../ui/useFeed';

const PAGE = 20;
const newest = (a: Article, b: Article) => (b.publishedAt ?? b.fetchedAt) - (a.publishedAt ?? a.fetchedAt);

export function OverseasScreen() {
  const f = useFeed();
  const [shelf, setShelf] = useState<string | null>(null);
  const [kind, setKind] = useState<'news' | 'paper'>('news');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const on = SHELVES.filter((s) => shelfOn(s, f.settings));
  const off = SHELVES.filter((s) => !shelfOn(s, f.settings));

  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return f.overseas.filter((a) =>
      (a.kind === 'paper') === (kind === 'paper') &&
      (shelf === null ? !a.shelves!.every((s) => s === 'search') : a.shelves!.includes(shelf)) &&
      words.every((w) => norm(`${a.title} ${a.excerpt ?? ''} ${a.original?.title ?? ''} ${a.source}`).includes(w)),
    ).sort(newest);
  }, [f.overseas, kind, shelf, q]);
  const pick = (s: string | null) => { setShelf(s); setLimit(PAGE); };

  const turnOn = (id: string) => void f.attempt(async () => {
    await patchSettings({ shelves: { ...f.settings.shelves, [id]: true } });
    pick(id);
  }, `「${SHELVES.find((s) => s.id === id)!.name}」の棚を開きました`);
  const current = SHELVES.find((s) => s.id === shelf);

  return (
    <>
      <header className="head"><div><h1>海外デスク</h1><p>海外メディアと論文を、日本語で</p></div></header>
      <TranslateNotice waiting={list.filter((a) => !a.original).slice(0, 20)} />

      <div className="pool" role="group" aria-label="分野の棚">
        <button className="chip" aria-pressed={shelf === null} onClick={() => pick(null)}>すべて</button>
        {on.map((s) => <button key={s.id} className="chip" aria-pressed={shelf === s.id} onClick={() => pick(shelf === s.id ? null : s.id)}>{s.name}</button>)}
        {f.overseas.some((a) => a.shelves!.includes('search')) && (
          <button className="chip" aria-pressed={shelf === 'search'} onClick={() => { pick('search'); setKind('paper'); }}>探した論文</button>
        )}
      </div>
      <div className="seg" role="group" aria-label="種類">
        <button aria-pressed={kind === 'news'} onClick={() => { setKind('news'); setLimit(PAGE); }}>ニュース</button>
        <button aria-pressed={kind === 'paper'} onClick={() => { setKind('paper'); setLimit(PAGE); }}>論文</button>
      </div>
      {kind === 'paper' && <PaperSearch onFound={() => pick('search')} />}
      <div className="tools">
        <label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="この中から絞り込む" aria-label="この中から絞り込む" /></label>
      </div>

      <section className="stories" aria-label="海外の記事" aria-busy={f.loading}>
        {list.slice(0, limit).map((a) => <ArticleRow key={a.id} article={a} />)}
      </section>
      {list.length > limit && <button className="btn wide" onClick={() => setLimit(limit + PAGE)}>もっと見る（残り{list.length - limit}件）</button>}
      {f.ready && !list.length && (
        <p className="empty">{f.loading ? '海外から集めています'
          : kind === 'paper' && current && !current.papers ? 'この棚に論文はありません。' : q ? 'この言葉に合う記事はありません。' : 'まだ記事がありません。ホームの更新ボタンで取り直せます。'}</p>
      )}

      {off.length > 0 && (
        <section className="block">
          <h2>ほかの棚を開く</h2>
          <div className="pool wrap">{off.map((s) => <button key={s.id} className="chip" onClick={() => turnOn(s.id)}>{s.name}</button>)}</div>
        </section>
      )}
      {current && (
        <button className="btn wide" onClick={() => void f.attempt(async () => {
          await patchSettings({ shelves: { ...f.settings.shelves, [current.id]: false } });
          pick(null);
        }, `「${current.name}」の棚を閉じました`)}>「{current.name}」の棚を閉じる</button>
      )}
    </>
  );
}

function TranslateNotice({ waiting }: { waiting: Article[] }) {
  const f = useFeed();
  const pass = useAsync(getPass, '');
  const [busy, setBusy] = useState<string | null>(null);
  if (f.translator === 'ready' || !waiting.length) return null;

  const run = async () => {
    setBusy('準備しています');
    await f.attempt(async () => {
      if (f.translator === 'needs-download') await f.startTranslator((r) => setBusy(`準備しています ${Math.round(r * 100)}%`));
      else await translateByAi(waiting, false);
    }, f.translator === 'needs-download' ? 'これからは自動で日本語になります' : '日本語にしました');
    setBusy(null);
  };
  if (f.translator === 'none' && !pass) {
    return <p className="note">この端末では自動の翻訳を使えないので、原文のまま表示しています。</p>;
  }
  return (
    <button className="btn wide" disabled={!!busy} onClick={() => void run()}>
      <Languages size={18} aria-hidden /> {busy ?? (f.translator === 'needs-download' ? '日本語に訳す準備をする（初回だけ）' : `AIで${waiting.length}件を日本語にする`)}
    </button>
  );
}

function PaperSearch({ onFound }: { onFound(): void }) {
  const f = useFeed();
  const [text, setText] = useState('');
  const [from, setFrom] = useState<'epmc' | 'arxiv'>('epmc');
  const [busy, setBusy] = useState(false);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await f.attempt(async () => {
      let words = text.trim();
      if (/[^\p{ASCII}]/u.test(words)) {
        // 論文は英語で探す。日本語で入れた言葉は、端末の翻訳で英語にする
        if ((await translatorState('ja-en')) === 'none') throw new Error('この端末では日本語から探せません。英語で入れてください');
        words = (await translateText(words, 'ja-en')).replace(/[.。]$/, '');
        setText(words);
      }
      const { items } = await fetchFeed(`q=${encodeURIComponent(words)}&from=${from}`, 'papers');
      if (!items.length) throw new Error('論文が見つかりませんでした。短い言葉で試してください');
      const now = Date.now();
      await store(items.map((i) => toArticle(i, now, [], { lang: 'en', kind: 'paper', shelves: ['search'], authors: i.authors, preprint: i.preprint })));
      onFound();
    });
    setBusy(false);
  };
  return (
    <form onSubmit={search}>
      <div className="add-row">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={100} placeholder="論文を探す（例：koji fermentation）" aria-label="論文を探す言葉" />
        <button className="btn primary" disabled={!text.trim() || busy}>{busy ? '検索中' : '探す'}</button>
      </div>
      <div className="seg" role="group" aria-label="探す場所">
        <button type="button" aria-pressed={from === 'epmc'} onClick={() => setFrom('epmc')}>生物・食品・医学</button>
        <button type="button" aria-pressed={from === 'arxiv'} onClick={() => setFrom('arxiv')}>AI・物理・宇宙</button>
      </div>
    </form>
  );
}
