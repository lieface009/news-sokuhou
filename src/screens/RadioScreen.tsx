import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, Pause, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { HOST, SHOWS, type ShowKind } from '../../shared/host';
import { getPass } from '../lib/ai';
import { nextOn, onAir, TRIAL } from '../lib/shows';
import { Gen } from '../ui/Gen';
import { useFeed } from '../ui/useFeed';
import { useRadio } from '../ui/useRadio';

export function RadioScreen() {
  const r = useRadio();
  const { open, now: today } = useFeed();
  const pass = useLiveQuery(getPass);
  const on = r.phase !== 'off';
  const part = r.parts[r.index];
  const now = useRef<HTMLLIElement>(null);
  useEffect(() => {
    now.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [r.index]);

  return (
    <div className="studio">
      <header className="studio-head">
        <Gen size={196} talking={r.phase === 'playing'} />
        <h1>{on && r.kind !== 'daily' ? SHOWS[r.kind].name : HOST.program}</h1>
        <p className="studio-host">{HOST.name}</p>
        <p className="studio-now">{r.phase === 'preparing' && !part ? 'ゲンさんが原稿を読み込んでいます。1分ほどかかることがあります' : part ? part.heading : '今日のニュースを、4分ほどで話します'}</p>
      </header>

      <div className="studio-keys">
        <button className="icon-btn" aria-label="前へ" disabled={!on || r.index === 0} onClick={() => r.go(r.index - 1)}><SkipBack size={26} /></button>
        <button className="big-play" aria-label={r.phase === 'playing' ? '一時停止' : on ? '再生' : '番組を始める'} disabled={r.phase === 'preparing'} onClick={() => (on ? r.toggle() : r.start())}>
          {r.phase === 'preparing' ? <LoaderCircle size={34} className="spin" /> : r.phase === 'playing' ? <Pause size={34} fill="currentColor" /> : <Play size={34} fill="currentColor" />}
        </button>
        <button className="icon-btn" aria-label="次へ" disabled={!on || r.index + 1 >= r.parts.length} onClick={() => r.go(r.index + 1)}><SkipForward size={26} /></button>
      </div>

      {on && r.parts.length > 0 && (
        <>
          <ol className="script" aria-label="原稿">
            {r.parts.map((p, i) => (
              <li key={i} ref={i === r.index ? now : undefined} aria-current={i === r.index}>
                <button onClick={() => r.go(i)}><b>{p.heading}</b>{i === r.index && <span>{p.text}</span>}</button>
              </li>
            ))}
          </ol>
          <button className="btn wide" onClick={r.stop}><Square size={16} aria-hidden /> 番組を終える</button>
          <section className="block">
            <h2>元になった記事</h2>
            <ul className="links">
              {r.items.map((i) => <li key={i.id}><button onClick={() => open(i.id)}><b>{i.title}</b><small>{i.source}</small></button></li>)}
            </ul>
          </section>
          <p className="note">{r.by === 'ai' ? '原稿と声はAIが作りました。正確な内容は記事で確かめてください。' : '端末の声で、見出しと紹介文を読んでいます。'}</p>
        </>
      )}
      {!on && (
        <section className="shows" aria-label="番組">
          {(['daily', 'ippai', 'week'] as ShowKind[]).map((k) => {
            const ready = TRIAL || onAir(k, today);
            return (
              <button key={k} disabled={!ready} onClick={() => r.start(k)}>
                <span><b>{SHOWS[k].name}</b><small>{SHOWS[k].about}</small></span>
                <em>{onAir(k, today) ? <Play size={18} fill="currentColor" aria-hidden /> : ready ? '試しに聞く' : <>{SHOWS[k].when}<br />次は{nextOn(k, today)}</>}</em>
              </button>
            );
          })}
        </section>
      )}
      {!on && TRIAL && <p className="note center">確認用ページなので、特別回をいつでも試せます。</p>}
      {!on && pass === '' && <p className="note center">今は端末の声で読みます。<Link to="/settings">設定で合言葉を入れる</Link>と、ゲンさんの声になります。</p>}
    </div>
  );
}
