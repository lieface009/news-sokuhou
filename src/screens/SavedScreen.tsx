import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { norm } from '../lib/text';
import { LibraryTabs } from '../ui/LibraryTabs';
import { ArticleRow } from '../ui/Rows';
import { useFeed } from '../ui/useFeed';

export function SavedScreen() {
  const f = useFeed();
  const [q, setQ] = useState('');
  const all = useMemo(() => [...f.saved.values()].sort((a, b) => b.savedAt - a.savedAt), [f.saved]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = all.filter((s) => words.every((w) => norm(`${f.inJa(s.article).title} ${s.article.title} ${s.article.excerpt ?? ''} ${s.article.source}`).includes(w)));

  return (
    <>
      <LibraryTabs />
      {all.length > 5 && (
        <div className="find-foot"><label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="保存した記事を検索" aria-label="保存した記事を検索" /></label></div>
      )}
      <section className="stories">
        {list.map(({ article }) => <ArticleRow key={article.id} article={f.inJa(article)} />)}
      </section>
      {f.ready && list.length === 0 && (
        <p className="empty">{all.length ? 'この言葉に合う記事はありません。' : 'まだ保存した記事はありません。記事のしおりの印を押すと、期間を過ぎてもここに残ります。'}</p>
      )}
    </>
  );
}
