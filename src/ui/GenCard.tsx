import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import { HOST } from '../../shared/host';
import { Gen } from './Gen';
import { useRadio } from './useRadio';

/** ゲンさんのひとこと。今の状況を1文で伝えて、番組へつなぐ */
export function GenCard({ line }: { line: string }) {
  const r = useRadio();
  const on = r.phase !== 'off';
  return (
    <section className="gen-card" aria-label={HOST.name}>
      <Link to="/radio" aria-label={`${HOST.name}の${HOST.program}を開く`}><Gen size={84} talking={r.phase === 'playing'} /></Link>
      <div className="gen-say">
        <p>{line}</p>
        <button className="btn gen-btn" disabled={r.phase === 'preparing'} onClick={() => (on ? r.toggle() : r.start())}>
          {r.phase === 'playing' ? <Pause size={18} aria-hidden /> : <Play size={18} fill="currentColor" aria-hidden />}
          {r.phase === 'preparing' ? '準備しています' : r.phase === 'playing' ? '止める' : r.phase === 'paused' ? '続きを聞く' : 'ニュースを聞く'}
        </button>
      </div>
    </section>
  );
}
