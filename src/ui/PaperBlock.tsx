import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Sparkles } from 'lucide-react';
import { askAi, getPass } from '../lib/ai';
import { db, type Article } from '../lib/db';
import { translateOnDevice, untranslated as rawOf } from '../lib/translate';
import { useAsync } from './useAsync';
import { useFeed } from './useFeed';

/** 論文の3行要約と、開いた時の概要の翻訳 */
export function PaperBlock({ article: a }: { article: Article }) {
  const f = useFeed();
  const pass = useAsync(getPass, '');
  const note = useLiveQuery(() => db.notes.get(a.id), [a.id]);
  const [busy, setBusy] = useState(false);
  const stillEnglish = !a.original || a.excerpt === a.original.excerpt;

  const { translator } = f;
  useEffect(() => {
    if (translator !== 'ready' || !stillEnglish || !a.excerpt) return;
    void translateOnDevice(rawOf(a), true).then((ja) => db.ja.put(ja)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 開いた論文が変わった時だけ訳す
  }, [a.id, translator]);

  const summarize = async () => {
    setBusy(true);
    await f.attempt(async () => {
      const raw = rawOf(a);
      const s = await askAi({ task: 'paper', title: raw.title, abstract: raw.excerpt ?? '' });
      await db.notes.put({ ...s, id: a.id, at: Date.now() });
    });
    setBusy(false);
  };

  return (
    <section className="block">
      {a.preprint && <p className="warn">これは専門家の審査（査読）を受ける前の論文です。後で内容が変わることがあります。</p>}
      {note ? (
        <>
          <h3>3行要約</h3>
          <dl className="note3">
            <dt>何をした</dt><dd>{note.did}</dd><dt>何が分かった</dt><dd>{note.found}</dd><dt>注意点</dt><dd>{note.caution}</dd>
          </dl>
          <p className="note">AIが論文の概要だけを読んで作りました。本文は読んでいません。</p>
        </>
      ) : pass ? (
        <button className="btn wide" disabled={busy || !a.excerpt} onClick={() => void summarize()}><Sparkles size={18} aria-hidden /> {busy ? '要約しています' : '3行で要約する'}</button>
      ) : <p className="note">設定で「AIの合言葉」を入れると、3行の要約を作れます。</p>}
    </section>
  );
}
