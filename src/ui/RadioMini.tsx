import { Link, useLocation } from 'react-router-dom';
import { LoaderCircle, Pause, Play, X } from 'lucide-react';
import { Gen } from './Gen';
import { useRadio } from './useRadio';

/** ほかの画面を見ている間の、小さな操作盤 */
export function RadioMini() {
  const r = useRadio();
  const { pathname } = useLocation();
  if (r.phase === 'off' || pathname === '/radio') return null;
  const part = r.parts[r.index];
  return (
    <aside className="mini" aria-label="ラジオ">
      <Link to="/radio" className="mini-main">
        <Gen size={44} talking={r.phase === 'playing'} />
        <span><b>{part?.heading ?? '番組を準備しています'}</b><small>{part ? `${r.index + 1}/${r.parts.length}` : '1分ほどかかることがあります'}</small></span>
      </Link>
      <button className="icon-btn" aria-label={r.phase === 'playing' ? '一時停止' : '再生'} disabled={r.phase === 'preparing'} onClick={r.toggle}>
        {r.phase === 'preparing' ? <LoaderCircle size={22} className="spin" /> : r.phase === 'playing' ? <Pause size={22} /> : <Play size={22} />}
      </button>
      <button className="icon-btn" aria-label="ラジオを終える" onClick={r.stop}><X size={20} /></button>
    </aside>
  );
}
