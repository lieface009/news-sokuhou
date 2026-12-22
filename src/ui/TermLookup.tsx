import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { getPass } from '../lib/ai';
import type { Term } from '../lib/db';
import { addOwnTerm, lookUp, pieces, termId } from '../lib/terms';
import { useAsync } from './useAsync';
import { useFeed } from './useFeed';

/** 見出しと本文の言葉を押すと、意味を調べて用語集にためる */
export function TermLookup({ text, from }: { text: string; from: Term['from'] }) {
  const f = useFeed();
  const pass = useAsync(getPass, '');
  const [on, setOn] = useState(false);
  const [span, setSpan] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const list = useMemo(() => (on ? pieces(text) : []), [on, text]);
  const word = span ? list.slice(span[0], span[1] + 1).map((p) => p.text).join('').trim() : '';
  const term = f.terms.find((t) => t.id === (shown ?? termId(word)));

  // すぐ隣の言葉を続けて押したら、つなげて1つの言葉にする
  const tap = (i: number) => {
    setShown(null);
    setSpan((s) => (s && i === s[1] + 1 ? [s[0], i] : s && i > s[1] && i <= s[1] + 2 && !list[i - 1].word && list[i - 1].text.length <= 3 && !/[。、.,]/.test(list[i - 1].text) ? [s[0], i] : [i, i]));
  };
  const look = async () => {
    setBusy(true);
    await f.attempt(async () => {
      const t = pass ? await lookUp(word, text.slice(0, 600), from) : await addOwnTerm(word, '', from);
      setShown(t.id);
    }, pass ? undefined : '用語メモに入れました');
    setBusy(false);
  };

  if (!on) return <button className="btn" onClick={() => setOn(true)}><BookOpen size={18} aria-hidden /> 言葉を調べる</button>;
  return (
    <section className="lookup" aria-label="言葉を調べる">
      <p className="note">知りたい言葉を押す。続けて隣を押すと、つながる。</p>
      <p className="tap-text">
        {list.map((p, i) => (p.word
          ? <button key={i} aria-pressed={!!span && i >= span[0] && i <= span[1]} onClick={() => tap(i)}>{p.text}</button>
          : <span key={i}>{p.text}</span>))}
      </p>
      {word && !term && (
        <button className="btn primary wide" disabled={busy} onClick={() => void look()}>
          {busy ? '調べています' : pass ? `「${word}」を調べる` : `「${word}」を用語メモに入れる`}
        </button>
      )}
      {term && <TermCard term={term} />}
    </section>
  );
}

export function TermCard({ term: t }: { term: Term }) {
  return (
    <div className="term">
      <h3>{t.word}{t.reading && <small>{t.reading}</small>}</h3>
      {t.short && <p><b>{t.short}</b></p>}
      {t.detail && <p>{t.detail}</p>}
      {t.memo && <p className="memo">{t.memo}</p>}
      {t.byAi && <p className="note">AIの説明</p>}
    </div>
  );
}
