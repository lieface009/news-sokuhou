import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { FlaskConical, Scale } from 'lucide-react';
import { db, type Article, type NewsLink } from '../lib/db';
import { compareNews, relatedPapers } from '../lib/more';
import { ago } from './time';
import { useFeed } from './useFeed';

/** 記事から先へ進む所。押した時だけ探すので、無料枠を無駄に使わない */
export function MoreBlock({ article: a }: { article: Article }) {
  const f = useFeed();
  const more = useLiveQuery(() => db.more.get(a.id), [a.id]);
  const [busy, setBusy] = useState<'news' | 'papers' | null>(null);
  const run = async (what: 'news' | 'papers') => {
    setBusy(what);
    await f.attempt(() => (what === 'news' ? compareNews(a) : relatedPapers(a)));
    setBusy(null);
  };
  const news = more?.news, papers = more?.papers;
  const found = (papers ?? []).map((id) => f.articles.find((x) => x.id === id)).filter((x) => x !== undefined);
  const paper = a.kind === 'paper';

  return (
    <section className="block more">
      <h3>もっと知る</h3>
      {(!news || (!papers && !paper)) && (
        <div className="row-btns">
          {!news && <button className="btn" disabled={!!busy} onClick={() => void run('news')}><Scale size={18} aria-hidden /> {busy === 'news' ? '探しています' : paper ? '報道を探す' : '国内外でくらべる'}</button>}
          {!papers && !paper && <button className="btn" disabled={!!busy} onClick={() => void run('papers')}><FlaskConical size={18} aria-hidden /> {busy === 'papers' ? '探しています' : '関係する論文'}</button>}
        </div>
      )}

      {news && (
        <div className="versus">
          {news.compared && (
            <dl className="note3">
              <dt>どちらも伝えていること</dt><dd>{news.compared.common}</dd>
              <dt className="jp">国内が重く見ている点</dt><dd>{news.compared.home}</dd>
              <dt className="en">海外が重く見ている点</dt><dd>{news.compared.abroad}</dd>
            </dl>
          )}
          <div className="sides">
            <Side name="国内" list={news.home} now={f.now} none={a.lang === 'en' ? '探した範囲では、海外だけが報じている' : 'ほかの国内の記事は見つからなかった'} />
            <Side name="海外" list={news.abroad} now={f.now} none={a.lang === 'en' ? 'ほかの海外の記事は見つからなかった' : '探した範囲では、国内だけが報じている'} />
          </div>
          <p className="note">Googleニュースで「{more.keys.ja}」と「{more.keys.en}」を探した結果。{news.compared && '違いは、AIが見出しだけを読んでまとめました。'}</p>
        </div>
      )}

      {papers && (
        <div>
          <h4>関係する論文</h4>
          {found.length ? (
            <ul className="links">
              {found.map((p) => <li key={p.id}><button onClick={() => f.open(p.id)}><b>{p.title}</b><small>{p.source}、{ago(p.publishedAt, f.now)}{p.preprint && '、査読前'}</small></button></li>)}
            </ul>
          ) : <p className="note">この話題に近い論文は見つからなかった。</p>}
        </div>
      )}
    </section>
  );
}

function Side({ name, list, none, now }: { name: string; list: NewsLink[]; none: string; now: number }) {
  return (
    <div className="side">
      <h4>{name}</h4>
      {list.length ? (
        <ul className="links">
          {list.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer"><b>{l.title}</b><small>{l.source}、{ago(l.at, now)}</small></a></li>)}
        </ul>
      ) : <p className="note">{none}</p>}
    </div>
  );
}
