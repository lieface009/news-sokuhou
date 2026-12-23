import { useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Bookmark, ChevronDown, ExternalLink, Share2, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { markRead, setInterest, toggleSaved } from '../lib/actions';
import type { Article } from '../lib/db';
import { untranslated } from '../lib/translate';
import { keySentences } from '../lib/digest';
import { buildStories, type Hit, type Story } from '../lib/rank';
import { trainTaste } from '../lib/taste';
import { PaperBlock } from './PaperBlock';
import { MoreBlock } from './MoreBlock';
import { TermLookup } from './TermLookup';
import { Thumb } from './Thumb';
import { ago, dayOnly, fullTime } from './time';
import { useFeed } from './useFeed';

const WHERE: Record<Hit['where'], string> = {
  title: '見出しに入っている', body: '紹介文に入っている', related: '関連語が入っている', search: 'Googleニュースの検索で見つかった',
};

const NO_TASTE = trainTaste([]);

export function StorySheet() {
  const [params, setParams] = useSearchParams();
  const id = params.get('story');
  const { stories, articles, saved, now, ready, inJa } = useFeed();
  const navigate = useNavigate();
  const location = useLocation();

  const story = useMemo(() => {
    if (!id) return null;
    const found = stories.find((s) => s.members.some((m) => m.id === id));
    if (found) return found;
    // スロットの外の記事や、保存だけ残っている記事
    const one = articles.find((a) => a.id === id) ?? (saved.has(id) ? inJa(saved.get(id)!.article) : undefined);
    return one ? buildStories([one], [], NO_TASTE, now)[0] : null;
  }, [id, stories, articles, saved, now, inJa]);

  const close = () => {
    if ((location.state as { fromApp?: boolean } | null)?.fromApp) return navigate(-1);
    const next = new URLSearchParams(params);
    next.delete('story');
    setParams(next, { replace: true });
  };

  const ref = useRef<HTMLDialogElement>(null);
  const show = !!id && ready;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (show && !d.open) d.showModal();
    if (!show && d.open) d.close();
  }, [show]);
  useEffect(() => {
    ref.current?.scrollTo(0, 0);
  }, [id]);

  return (
    <dialog ref={ref} className="sheet" aria-label="記事の詳細"
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {show && (
        <div className="sheet-in">
          <button className="icon-btn sheet-x" onClick={close} aria-label="閉じる"><X size={22} /></button>
          {story ? <Detail key={id} story={story} opened={story.members.find((m) => m.id === id) ?? story.lead} /> : (
            <p className="empty">この記事はもう残っていません。保存した記事だけが、期間を過ぎても残ります。</p>
          )}
        </div>
      )}
    </dialog>
  );
}

function Detail({ story, opened: a }: { story: Story; opened: Article }) {
  const { saved, feedback, settings, taste, now, attempt, toast } = useFeed();
  const kept = story.members.find((m) => saved.has(m.id));
  const mine = feedback.get(a.id);
  const label = mine && mine.weight === 2 ? mine.label : null; // 自分で押した答えだけを表示する
  const points = useMemo(() => keySentences(story.members), [story]);
  const others = story.members.filter((m) => m.id !== a.id);
  const s = story.score;
  const paper = a.kind === 'paper';

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: a.title, url: a.url });
      else {
        await navigator.clipboard.writeText(`${a.title}\n${a.url}`);
        toast('見出しとリンクをコピーしました');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('共有できませんでした');
    }
  };
  const interest = (v: 0 | 1) => attempt(() => setInterest(a, label === v ? null : v),
    label === v ? '答えを取り消しました' : v ? '似た記事を上に出します' : '似た記事を下げます');

  return (
    <>
      <Thumb className="sheet-pic" src={a.image} />
      <div className={`sheet-body${a.image ? '' : ' no-pic'}`}>
        {story.hits.length > 0 && <p className="hits">{story.hits.map((h) => <span key={h.topic.id} className={`hit c${h.slot}`}>{h.topic.text}</span>)}</p>}
        <h2>{a.title}</h2>
        <p className="meta"><span>{a.source}</span><time>{paper && a.publishedAt ? dayOnly(a.publishedAt) : fullTime(a.publishedAt)}</time></p>
        {a.authors && <p className="note">{a.authors}</p>}

        <div className="acts">
          <button aria-pressed={!!kept} onClick={() => attempt(() => toggleSaved(untranslated(kept ?? a)), kept ? '保存を取り消しました' : '保存しました')}>
            <Bookmark size={22} fill={kept ? 'currentColor' : 'none'} aria-hidden />{kept ? '保存済み' : '保存'}
          </button>
          <button onClick={share}><Share2 size={22} aria-hidden />共有</button>
          {settings.learn && (
            <>
              <button aria-pressed={label === 1} onClick={() => interest(1)}><ThumbsUp size={22} aria-hidden />興味ある</button>
              <button aria-pressed={label === 0} onClick={() => interest(0)}><ThumbsDown size={22} aria-hidden />興味ない</button>
            </>
          )}
        </div>

        {paper && <PaperBlock article={a} />}
        {a.excerpt
          ? <p className="sheet-text">{a.excerpt}</p>
          : <p className="note">この記事は見出しだけが配信されています。内容は配信元で読めます。</p>}
        {a.original && (
          <details className="orig"><summary>原文を見る</summary><p lang="en"><b>{a.original.title}</b></p>{a.original.excerpt && <p lang="en">{a.original.excerpt}</p>}</details>
        )}
        <TermLookup text={`${a.title}\n${a.excerpt ?? ''}`} from={{ title: a.title, url: a.url }} />

        {points.length > 0 && (
          <section className="block">
            <h3>各社の紹介文から要点</h3>
            <ul className="points">{points.map((p) => <li key={p.text}>{p.text}<small>{p.source}</small></li>)}</ul>
          </section>
        )}
        {others.length > 0 && (
          <section className="block">
            <h3>同じ話題の記事</h3>
            <ul className="links">
              {others.map((m) => (
                <li key={m.id}>
                  <a href={m.url} target="_blank" rel="noopener noreferrer" onClick={() => void attempt(() => markRead(m))}>
                    <b>{m.title}</b><small>{m.source}、{ago(m.publishedAt, now)}</small>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <MoreBlock article={a} />

        {story.hits.length > 0 && (
          <details className="why">
            <summary>注目度 {s.total}点の内訳<ChevronDown size={18} aria-hidden /></summary>
            <dl className="bars">
              <Bar name="一致" v={s.match} max={45} why={story.hits.map((h) => `${h.topic.text}：${WHERE[h.where]}`).join('、')} />
              <Bar name="新しさ" v={s.fresh} max={25} why={ago(story.at, now)} />
              <Bar name="重なり" v={s.cross} max={20} why={story.hits.length > 1 ? `${story.hits.length}つのトピックに当てはまる` : '1つのトピックだけ'} />
              <Bar name="広がり" v={s.buzz} max={10} why={`${story.outlets.length}社が掲載`} />
              {taste.ready && (
                <div className="bar"><dt>好み</dt><dd><b>{s.taste > 0 ? `+${s.taste}` : s.taste}</b>
                  <span>{s.tasteWhy.length ? `「${s.tasteWhy.join('」「')}」から判断` : 'まだ手がかりがない'}</span></dd></div>
              )}
            </dl>
          </details>
        )}
      </div>
      <div className="sheet-cta">
        <a className="btn primary" href={a.url} target="_blank" rel="noopener noreferrer" onClick={() => void attempt(() => markRead(a))}>
          {paper ? '論文のページを開く' : `${a.source}で読む`} <ExternalLink size={18} aria-hidden />
        </a>
      </div>
    </>
  );
}

function Bar({ name, v, max, why }: { name: string; v: number; max: number; why: string }) {
  return (
    <div className="bar">
      <dt>{name}</dt>
      <dd>
        <b>{v}<small>/{max}</small></b>
        <i style={{ '--w': `${(v / max) * 100}%` } as React.CSSProperties} />
        <span>{why}</span>
      </dd>
    </div>
  );
}
