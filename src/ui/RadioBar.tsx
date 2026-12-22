import { useState } from 'react';
import { ChevronUp, Headphones, LoaderCircle, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { useFeed } from './useFeed';
import { useRadio } from './useRadio';

export function RadioButton({ label = '耳で聞く' }: { label?: string }) {
  const r = useRadio();
  return (
    <button className="btn" onClick={r.start} disabled={r.phase === 'preparing'}>
      <Headphones size={18} aria-hidden /> {label}
    </button>
  );
}

/** 再生中だけ出る小さな操作盤。押すと原稿と、元になった記事が開く */
export function RadioBar() {
  const r = useRadio();
  const { open } = useFeed();
  const [wide, setWide] = useState(false);
  if (r.phase === 'off') return null;
  const part = r.parts[r.index];
  return (
    <aside className={`radio${wide ? ' wide' : ''}`} aria-label="ラジオ">
      <div className="radio-bar">
        <button className="radio-title" aria-expanded={wide} onClick={() => setWide(!wide)}>
          <ChevronUp size={18} aria-hidden />
          <span><b>{part?.heading ?? '番組を準備しています'}</b>
            <small>{!part ? '最初は1分ほどかかることがあります' : `${r.index + 1}/${r.parts.length}・${r.by === 'ai' ? 'AIの声' : '端末の声'}`}</small></span>
        </button>
        <button className="icon-btn" aria-label="前へ" disabled={r.index === 0} onClick={() => r.go(r.index - 1)}><SkipBack size={20} /></button>
        <button className="icon-btn radio-play" aria-label={r.phase === 'playing' ? '一時停止' : '再生'} disabled={r.phase === 'preparing'} onClick={r.toggle}>
          {r.phase === 'preparing' ? <LoaderCircle size={22} className="spin" /> : r.phase === 'playing' ? <Pause size={22} /> : <Play size={22} />}
        </button>
        <button className="icon-btn" aria-label="次へ" disabled={r.index + 1 >= r.parts.length} onClick={() => r.go(r.index + 1)}><SkipForward size={20} /></button>
        <button className="icon-btn" aria-label="ラジオを終える" onClick={r.stop}><X size={20} /></button>
      </div>
      {wide && (
        <div className="radio-more">
          {part && <p>{part.text}</p>}
          <h3>この番組の元になった記事</h3>
          <ul className="links">
            {r.items.map((i) => <li key={i.id}><button onClick={() => { setWide(false); open(i.id); }}><b>{i.title}</b><span className="card-meta"><i>{i.source}</i></span></button></li>)}
          </ul>
          {r.by === 'ai' && <p className="note">原稿と声はAIが作りました。正確な内容は記事で確かめてください。</p>}
        </div>
      )}
    </aside>
  );
}
