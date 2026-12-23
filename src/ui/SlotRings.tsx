import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { placeTopic } from '../lib/actions';
import { useFeed } from './useFeed';

/** 3つの円にトピックを入れ替えする所 */
export function SlotRings({ onEmpty }: { onEmpty(): void }) {
  const { slots, stories, attempt } = useFeed();
  const [over, setOver] = useState<number | null>(null);
  const cross = stories.filter((s) => s.hits.length > 1).length;

  return (
    <div className="rings" role="group" aria-label="重ねるトピック">
      {slots.map((t, i) => (
        <div key={i} className={`ring r${i} c${i}${t ? ' filled' : ''}${over === i ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(i); }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const id = e.dataTransfer.getData('text/topic');
            if (id) void attempt(() => placeTopic(id, i));
          }}>
          {t ? (
            <button className="ring-main" aria-label={`「${t.text}」を円から外す`} onClick={() => void attempt(() => placeTopic(t.id, null), `「${t.text}」を円から外しました`)}>
              <b>{t.text}</b>
              <span>{stories.filter((s) => s.hits.some((h) => h.slot === i)).length}件</span>
              <X size={16} aria-hidden />
            </button>
          ) : (
            <button className="ring-main vacant" onClick={onEmpty} aria-label={`円${i + 1}にトピックを入れる`}><Plus size={24} /></button>
          )}
        </div>
      ))}
      {slots.filter(Boolean).length > 1 && <p className="ring-cross"><b>{cross}</b><span>重なり</span></p>}
    </div>
  );
}
