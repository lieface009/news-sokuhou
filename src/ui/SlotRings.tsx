import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { placeTopic } from '../lib/actions';
import type { Focus } from './focus';
import { useFeed } from './useFeed';

export function SlotRings({ focus, setFocus, onEmpty }: { focus: Focus; setFocus(f: Focus): void; onEmpty(): void }) {
  const { slots, stories, attempt } = useFeed();
  const [over, setOver] = useState<number | null>(null);
  const cross = stories.filter((s) => s.hits.length > 1).length;
  const filled = slots.filter(Boolean).length;

  return (
    <div className="rings" role="group" aria-label="スロット">
      {slots.map((t, i) => (
        <div key={i} className={`ring r${i} c${i}${t ? ' filled' : ''}${over === i ? ' over' : ''}${focus === i ? ' focus' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(i); }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const id = e.dataTransfer.getData('text/topic');
            if (id) void attempt(() => placeTopic(id, i));
          }}>
          {t ? (
            <>
              <button className="ring-main" aria-pressed={focus === i} onClick={() => setFocus(focus === i ? null : i)}>
                <b>{t.text}</b>
                <span>{stories.filter((s) => s.hits.some((h) => h.slot === i)).length}件</span>
              </button>
              <button className="ring-x" aria-label={`「${t.text}」をスロットから外す`}
                onClick={() => { if (focus === i || filled <= 2) setFocus(null); void attempt(() => placeTopic(t.id, null)); }}>
                <X size={15} />
              </button>
            </>
          ) : (
            <button className="ring-main empty-slot" onClick={onEmpty} aria-label={`スロット${i + 1}にトピックを入れる`}>
              <Plus size={22} />
            </button>
          )}
        </div>
      ))}
      {filled > 1 && (
        <button className={`ring-cross${focus === 'cross' ? ' focus' : ''}`} aria-pressed={focus === 'cross'}
          onClick={() => setFocus(focus === 'cross' ? null : 'cross')}>
          <b>{cross}</b><span>交差</span>
        </button>
      )}
    </div>
  );
}
