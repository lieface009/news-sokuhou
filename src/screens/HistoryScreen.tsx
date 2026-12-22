import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../lib/db';
import { dayKey } from '../lib/refresh';
import { clock } from '../ui/time';
import { useFeed } from '../ui/useFeed';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

export function HistoryScreen() {
  const f = useFeed();
  const logs = useLiveQuery(() => db.logs.toArray());
  const today = dayKey(f.now);
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(() => { const d = new Date(f.now); return { y: d.getFullYear(), m: d.getMonth() }; });

  const readsBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of f.reads.values()) m.set(r.day, (m.get(r.day) ?? 0) + 1);
    return m;
  }, [f.reads]);
  const logBy = useMemo(() => new Map((logs ?? []).map((l) => [l.day, l])), [logs]);

  const first = new Date(month.y, month.m, 1);
  const days = new Date(month.y, month.m + 1, 0).getDate();
  const move = (n: number) => { const d = new Date(month.y, month.m + n, 1); setMonth({ y: d.getFullYear(), m: d.getMonth() }); };

  const topics = Object.entries(logBy.get(day)?.topics ?? {}).sort((a, b) => b[1] - a[1]);
  const reads = [...f.reads.values()].filter((r) => r.day === day).sort((a, b) => b.at - a.at);
  const [, mm, dd] = day.split('-').map(Number);

  return (
    <>
      <header className="head"><div><h1>インテリジェンス・シート</h1><p>読んだ記事と、追ったトピックの記録</p></div>
        <Link className="btn small" to="/favorites">保存へ戻る</Link></header>
      <section className="cal">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="前の月"><ChevronLeft size={22} /></button>
          <h2>{month.y}年{month.m + 1}月</h2>
          <button className="icon-btn" onClick={() => move(1)} aria-label="次の月"><ChevronRight size={22} /></button>
        </div>
        <div className="cal-grid">
          {WEEK.map((w) => <span key={w} className="cal-w" aria-hidden>{w}</span>)}
          {Array.from({ length: days }, (_, i) => {
            const key = dayKey(new Date(month.y, month.m, i + 1).getTime());
            const n = readsBy.get(key) ?? 0;
            const has = logBy.has(key);
            return (
              <button key={key} style={i === 0 ? { gridColumnStart: first.getDay() + 1 } : undefined}
                className={`day l${Math.min(3, Math.ceil(n / 3))}${key === today ? ' today' : ''}`} aria-pressed={key === day}
                aria-label={`${month.m + 1}月${i + 1}日、読んだ記事${n}件`} onClick={() => setDay(key)}>
                {i + 1}{has && <i />}
              </button>
            );
          })}
        </div>
        <p className="note">色が濃い日ほど、たくさん読んだ日。点はニュースを集めた日。</p>
      </section>

      <section className="block">
        <h2>{mm}月{dd}日の記録</h2>
        {topics.length > 0 && <div className="pool wrap">{topics.map(([t, n]) => <span key={t} className="tag">{t}<b>{n}件</b></span>)}</div>}
        {reads.length > 0 && (
          <ul className="links">
            {reads.map((r) => <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer"><b>{r.title}</b><span className="card-meta"><i>{r.source}</i><i>{clock(r.at)}に読んだ</i></span></a></li>)}
          </ul>
        )}
        {!topics.length && !reads.length && <p className="empty">この日の記録はありません。</p>}
      </section>
    </>
  );
}
