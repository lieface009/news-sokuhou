import { Bookmark } from 'lucide-react';
import { toggleSaved } from '../lib/actions';
import type { Article } from '../lib/db';
import { untranslated } from '../lib/translate';
import { Signal } from './Signal';
import { ago } from './time';
import { useFeed } from './useFeed';

/** 海外デスクと保存した記事で使う、1記事1枚のカード */
export function ArticleRow({ article: a }: { article: Article }) {
  const f = useFeed();
  const isSaved = f.saved.has(a.id);
  return (
    <article className={`card${a.kind === 'paper' ? ' paper' : ''}${f.reads.has(a.id) ? ' read' : ''}`}>
      {a.kind !== 'paper' && <div className="card-pic"><Signal image={a.image} slots={[]} seed={a.id} /></div>}
      <div className="card-body">
        <h3><button className="card-open" onClick={() => f.open(a.id)}>{a.title}</button></h3>
        <div className="card-foot">
          <p className="card-meta">
            <span>{a.source}</span><time>{ago(a.publishedAt, f.now)}</time>
            {a.preprint && <span className="pre">査読前</span>}
            {a.lang === 'en' && !a.original && <span>英語</span>}
          </p>
          <button className="icon-btn" aria-label={isSaved ? '保存を取り消す' : '保存する'} aria-pressed={isSaved}
            onClick={() => void f.attempt(() => toggleSaved(untranslated(a)), isSaved ? '保存を取り消しました' : '保存しました')}>
            <Bookmark size={20} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </article>
  );
}
