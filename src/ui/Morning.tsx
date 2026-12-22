import { useState } from 'react';
import { X } from 'lucide-react';
import { closeMorning } from '../lib/morning';
import type { Story } from '../lib/rank';
import { ago } from './time';
import { RadioButton } from './RadioBar';
import { useFeed } from './useFeed';

const FIRST = 5;

export function Morning({ stories }: { stories: Story[] }) {
  const { open, now, attempt } = useFeed();
  const [all, setAll] = useState(false);
  return (
    <section className="digest morning" aria-label="今朝の新着">
      <div className="morning-head">
        <h2>昨日から増えた記事 {stories.length}件</h2>
        <button className="icon-btn" aria-label="今朝の新着を閉じる" onClick={() => void attempt(closeMorning)}><X size={20} /></button>
      </div>
      <RadioButton label="ラジオで聞く" />
      <ol>
        {stories.slice(0, all ? undefined : FIRST).map((s) => (
          <li key={s.id}>
            <button onClick={() => open(s.lead.id)}>
              {s.hits.length > 0 && <span className="dots">{s.hits.map((h) => <i key={h.slot} className={`c${h.slot}`} />)}</span>}
              <span>{s.lead.title}<small>{s.lead.source}、{ago(s.at, now)}</small></span>
            </button>
          </li>
        ))}
      </ol>
      {!all && stories.length > FIRST && <button className="btn" onClick={() => setAll(true)}>残り{stories.length - FIRST}件も見る</button>}
    </section>
  );
}
