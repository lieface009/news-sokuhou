import { Bookmark } from 'lucide-react';
import { toggleSaved } from '../lib/actions';
import type { Article } from '../lib/db';
import type { Story } from '../lib/rank';
import { untranslated } from '../lib/translate';
import { ShelfIcon } from './ShelfIcon';
import { Thumb } from './Thumb';
import { ago } from './time';
import { useFeed } from './useFeed';

function SaveButton({ members }: { members: Article[] }) {
  const { saved, attempt } = useFeed();
  const kept = members.find((m) => saved.has(m.id));
  return (
    <button className="icon-btn save" aria-pressed={!!kept} aria-label={kept ? '保存を取り消す' : '保存する'}
      onClick={() => void attempt(() => toggleSaved(untranslated(kept ?? members[0])), kept ? '保存を取り消しました' : '保存しました')}>
      <Bookmark size={20} fill={kept ? 'currentColor' : 'none'} />
    </button>
  );
}

const Hits = ({ story }: { story: Story }) => (story.hits.length ? (
  <p className="hits">{story.hits.map((h) => <span key={h.topic.id} className={`hit c${h.slot}`}>{h.topic.text}</span>)}</p>
) : null);

const Meta = ({ a, at, extra }: { a: Article; at: number | null; extra?: string }) => {
  const { now } = useFeed();
  return (
    <p className="meta">
      <span>{a.source}{extra}</span><time>{ago(at, now)}</time>
      {a.preprint && <span className="pre">査読前</span>}
      {a.lang === 'en' && !a.original && <span>英語</span>}
    </p>
  );
};

/** 一番の注目。大きな見出しで見せる */
export function LeadStory({ story }: { story: Story }) {
  const { open, reads } = useFeed();
  const { lead } = story;
  return (
    <article className={`lead${story.members.some((m) => reads.has(m.id)) ? ' read' : ''}`}>
      <Thumb className="lead-pic" src={lead.image} />
      <div className="lead-body">
        <Hits story={story} />
        <h2><button className="opener" onClick={() => open(lead.id)}>{lead.title}</button></h2>
        {lead.excerpt && <p className="lead-text">{lead.excerpt}</p>}
        <div className="row-foot">
          <Meta a={lead} at={story.at} extra={story.outlets.length > 1 ? ` ほか${story.outlets.length - 1}社` : ''} />
          <SaveButton members={[lead, ...story.members.filter((m) => m !== lead)]} />
        </div>
      </div>
    </article>
  );
}

export function StoryRow({ story }: { story: Story }) {
  const { open, reads } = useFeed();
  const { lead } = story;
  return (
    <article className={`row${story.members.some((m) => reads.has(m.id)) ? ' read' : ''}`}>
      <div className="row-body">
        <Hits story={story} />
        <h3><button className="opener" onClick={() => open(lead.id)}>{lead.title}</button></h3>
        <div className="row-foot">
          <Meta a={lead} at={story.at} extra={story.outlets.length > 1 ? ` ほか${story.outlets.length - 1}社` : ''} />
          <SaveButton members={[lead, ...story.members.filter((m) => m !== lead)]} />
        </div>
      </div>
      <Thumb className="row-pic" src={lead.image} />
    </article>
  );
}

/** 海外デスクと、保存した記事の1行 */
export function ArticleRow({ article: a, big }: { article: Article; big?: boolean }) {
  const { open, reads } = useFeed();
  const shelf = a.shelves?.find((s) => s !== 'search') ?? a.shelves?.[0];
  const body = (
    <>
      {big ? <h2><button className="opener" onClick={() => open(a.id)}>{a.title}</button></h2>
        : <h3><button className="opener" onClick={() => open(a.id)}>{a.title}</button></h3>}
      {big && a.excerpt && <p className="lead-text">{a.excerpt}</p>}
      <div className="row-foot">
        {shelf && <ShelfIcon id={shelf} size={16} />}
        <Meta a={a} at={a.publishedAt} />
        <SaveButton members={[a]} />
      </div>
    </>
  );
  const read = reads.has(a.id) ? ' read' : '';
  return big
    ? <article className={`lead${read}`}><Thumb className="lead-pic" src={a.image} /><div className="lead-body">{body}</div></article>
    : <article className={`row${read}`}><div className="row-body">{body}</div><Thumb className="row-pic" src={a.image} /></article>;
}
