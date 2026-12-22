import { useState } from 'react';
import { Search } from 'lucide-react';
import { getPass } from '../lib/ai';
import { db, type Term } from '../lib/db';
import { addOwnTerm, lookUp } from '../lib/terms';
import { norm } from '../lib/text';
import { TermCard } from '../ui/TermLookup';
import { useAsync } from '../ui/useAsync';
import { useFeed } from '../ui/useFeed';

export function TermsScreen() {
  const f = useFeed();
  const pass = useAsync(getPass, '');
  const [word, setWord] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = f.terms.filter((t) => words.every((w) => norm(`${t.word} ${t.reading} ${t.short} ${t.detail} ${t.memo}`).includes(w)));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (await f.attempt(() => (pass ? lookUp(word, '', null) : addOwnTerm(word, '', null)), '用語メモに入れました')) setWord('');
    setBusy(false);
  };
  return (
    <>
      <header className="head"><div><h1>用語メモ</h1><p>{f.terms.length}語</p></div></header>
      <form className="add-row" onSubmit={add}>
        <input value={word} onChange={(e) => setWord(e.target.value)} maxLength={60} placeholder="調べたい言葉" aria-label="調べたい言葉" />
        <button className="btn primary" disabled={!word.trim() || busy}>{busy ? '調べ中' : pass ? '調べる' : '追加'}</button>
      </form>
      {!pass && <p className="note">設定で「AIの合言葉」を入れると、意味を自動で調べます。今は言葉と自分のメモを残せます。</p>}
      {f.terms.length > 5 && (
        <div className="tools"><label className="search"><Search size={17} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="用語メモを検索" aria-label="用語メモを検索" /></label></div>
      )}
      <div className="terms">{list.map((t) => <Row key={t.id} term={t} canAsk={!!pass} />)}</div>
      {f.ready && !list.length && <p className="empty">{f.terms.length ? 'この言葉は見つかりません。' : '記事を開いて「言葉を調べる」を押すと、ここにたまります。'}</p>}
    </>
  );
}

function Row({ term: t, canAsk }: { term: Term; canAsk: boolean }) {
  const f = useFeed();
  const [memo, setMemo] = useState(t.memo);
  return (
    <details className="topic">
      <summary><b>{t.word}</b><span>{t.short || t.memo || '説明なし'}</span></summary>
      <form onSubmit={(e) => { e.preventDefault(); void f.attempt(() => db.terms.update(t.id, { memo: memo.trim() }), '保存しました'); }}>
        <TermCard term={{ ...t, memo: '' }} />
        {t.from && <a href={t.from.url} target="_blank" rel="noopener noreferrer">出てきた記事：{t.from.title}</a>}
        <label>自分のメモ<input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={300} /></label>
        <div className="row-btns">
          <button className="btn primary">保存</button>
          {!t.byAi && canAsk && <button type="button" className="btn" onClick={() => void f.attempt(() => lookUp(t.word, '', t.from))}>意味を調べる</button>}
          <button type="button" className="btn danger" onClick={() => { if (confirm(`「${t.word}」を削除しますか？`)) void f.attempt(() => db.terms.delete(t.id), '削除しました'); }}>削除</button>
        </div>
      </form>
    </details>
  );
}
