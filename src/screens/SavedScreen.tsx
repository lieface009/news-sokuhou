import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Search } from 'lucide-react';
import { norm } from '../lib/text';
import { ArticleRow } from '../ui/ArticleRow';
import { useFeed } from '../ui/useFeed';

export function SavedScreen() {
  const f = useFeed();
  const [q, setQ] = useState('');
  const all = useMemo(() => [...f.saved.values()].sort((a, b) => b.savedAt - a.savedAt), [f.saved]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = all.filter((s) => words.every((w) => norm(`${f.inJa(s.article).title} ${s.article.title} ${s.article.excerpt ?? ''} ${s.article.source}`).includes(w)));

  return (
    <>
      <header className="head"><div><h1>ブックマーク</h1><p>{all.length}件を保存</p></div>
        <Link className="btn small" to="/calendar"><CalendarDays size={18} aria-hidden /> 読んだ記録</Link></header>
      {all.length > 0 && (
        <div className="tools"><label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="保存した記事を検索" aria-label="保存した記事を検索" /></label></div>
      )}
      <section className="stories">
        {list.map(({ article }) => <ArticleRow key={article.id} article={f.inJa(article)} />)}
      </section>
      {f.ready && list.length === 0 && (
        <p className="empty">{all.length ? 'この言葉に合う記事はありません。' : 'まだ保存した記事はありません。記事のしおりを押すと、期間を過ぎてもここに残ります。'}</p>
      )}
    </>
  );
}
