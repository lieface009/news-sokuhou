import { Bookmark } from 'lucide-react';
import type { Story } from '../lib/rank';
import { toggleSaved } from '../lib/actions';
import { untranslated } from '../lib/translate';
import { Signal } from './Signal';
import { ago } from './time';
import { useFeed } from './useFeed';

export function StoryCard({ story, big }: { story: Story; big?: boolean }) {
  const { saved, reads, now, attempt, open } = useFeed();
  const isSaved = story.members.some((m) => saved.has(m.id));
  const isRead = story.members.some((m) => reads.has(m.id));
  const { lead } = story;

  const save = () => {
    const kept = story.members.find((m) => saved.has(m.id)) ?? lead;
    return attempt(() => toggleSaved(untranslated(kept)), isSaved ? '保存を取り消しました' : '保存しました');
  };

  return (
    <article className={`card${big ? ' big' : ''}${isRead ? ' read' : ''}`}>
      <div className="card-pic"><Signal image={lead.image} slots={story.hits.map((h) => h.slot)} seed={lead.id} /></div>
      <div className="card-body">
        <h3>
          <button className="card-open" onClick={() => open(lead.id)}>{lead.title}</button>
        </h3>
        {big && lead.excerpt && <p className="card-excerpt">{lead.excerpt}</p>}
        <p className="card-meta">
          <span>{lead.lang === 'en' && '海外・'}{lead.source}{story.outlets.length > 1 && ` ほか${story.outlets.length - 1}社`}</span>
          <time>{ago(story.at, now)}</time>
          {isRead && <span>既読</span>}
        </p>
        <div className="card-foot">
          <div className="hits">
            {story.hits.map((h) => <span key={h.topic.id} className={`hit c${h.slot}`}>{h.topic.text}</span>)}
          </div>
          {story.hits.length > 0 && <span className="score" aria-label={`注目度 ${story.score.total}点`}>{story.score.total}<small>点</small></span>}
          <button className="icon-btn" onClick={save} aria-pressed={isSaved} aria-label={isSaved ? '保存を取り消す' : '保存する'}>
            <Bookmark size={20} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </article>
  );
}
