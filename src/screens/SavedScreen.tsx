import { useMemo, useState } from 'react';
import { Bookmark, Search } from 'lucide-react';
import { toggleSaved } from '../lib/actions';
import { norm } from '../lib/text';
import { Signal } from '../ui/Signal';
import { ago } from '../ui/time';
import { useFeed } from '../ui/useFeed';

export function SavedScreen() {
  const f = useFeed();
  const [q, setQ] = useState('');
  const all = useMemo(() => [...f.saved.values()].sort((a, b) => b.savedAt - a.savedAt), [f.saved]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = all.filter((s) => words.every((w) => norm(`${s.article.title} ${s.article.excerpt ?? ''} ${s.article.source}`).includes(w)));

  return (
    <>
      <header className="head"><div><h1>ブックマーク</h1><p>{all.length}件を保存</p></div></header>
      {all.length > 0 && (
        <div className="tools"><label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="保存した記事を検索" aria-label="保存した記事を検索" /></label></div>
      )}
      <section className="stories">
        {list.map(({ article: a }) => (
          <article className="card" key={a.id}>
            <div className="card-pic"><Signal image={a.image} slots={[]} seed={a.id} /></div>
            <div className="card-body">
              <h3><button className="card-open" onClick={() => f.open(a.id)}>{a.title}</button></h3>
              <div className="card-foot">
                <p className="card-meta"><span>{a.source}</span><time>{ago(a.publishedAt, f.now)}</time></p>
                <button className="icon-btn" aria-label="保存を取り消す" aria-pressed onClick={() => void f.attempt(() => toggleSaved(a), '保存を取り消しました')}>
                  <Bookmark size={20} fill="currentColor" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>
      {f.ready && list.length === 0 && (
        <p className="empty">{all.length ? 'この言葉に合う記事はありません。' : 'まだ保存した記事はありません。記事のしおりを押すと、期間を過ぎてもここに残ります。'}</p>
      )}
    </>
  );
}
