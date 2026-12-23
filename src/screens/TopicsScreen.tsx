import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { addTopic, editTopic, MAX_TOPICS, placeTopic, splitWords } from '../lib/actions';
import { db, type Priority, type Topic } from '../lib/db';
import { risingWords } from '../lib/digest';
import { matchTopic } from '../lib/rank';
import { SlotRings } from '../ui/SlotRings';
import { useFeed } from '../ui/useFeed';

const PRI: { v: Priority; label: string }[] = [{ v: 'high', label: '高' }, { v: 'normal', label: '中' }, { v: 'low', label: '低' }];

export function TopicsScreen() {
  const f = useFeed();
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const pool = f.topics.filter((t) => t.slot == null);
  const rising = useMemo(() => risingWords(f.articles, f.topics.map((t) => t.text), f.now), [f.articles, f.topics, f.now]);
  const add = async (name: string) => {
    if (await f.attempt(() => addTopic(name), `「${name.trim()}」を追加しました`)) setText('');
  };

  return (
    <>
      <header className="head">
        <Link className="icon-btn back" to="/home" aria-label="ホームへ戻る"><ArrowLeft size={22} /></Link>
        <h1>トピック</h1><p>{f.topics.length}/{MAX_TOPICS}個</p>
      </header>
      <SlotRings onEmpty={() => input.current?.focus()} />
      {pool.length > 0 && (
        <div className="pool" role="group" aria-label="円に入っていないトピック">
          {pool.map((t) => (
            <button key={t.id} className="chip" draggable onDragStart={(e) => e.dataTransfer.setData('text/topic', t.id)}
              onClick={() => {
                const free = f.slots.findIndex((x) => !x);
                if (free >= 0) void f.attempt(() => placeTopic(t.id, free));
                else f.toast('円がいっぱいです。どれかを外してください');
              }}>{t.text}</button>
          ))}
        </div>
      )}
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); void add(text); }}>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder="例：発酵、クラフトビール" aria-label="新しいトピック" />
        <button className="btn primary" disabled={!text.trim()}>追加</button>
      </form>

      {rising.length > 0 && (
        <section className="block">
          <h2>複数の配信元によく出ている言葉</h2>
          <div className="pool wrap">{rising.map((w) => <button key={w} className="chip" onClick={() => void add(w)}>{w}</button>)}</div>
        </section>
      )}

      <div className="topics">
        {f.topics.map((t) => <TopicRow key={t.id} topic={t} count={f.articles.filter((a) => matchTopic(a, t)).length} />)}
      </div>
      {f.ready && f.topics.length === 0 && <p className="empty">トピックを追加すると、円に入ります。3つまで重ねられます。</p>}
    </>
  );
}

function TopicRow({ topic, count }: { topic: Topic; count: number }) {
  const f = useFeed();
  const [text, setText] = useState(topic.text);
  const [related, setRelated] = useState(topic.related.join('、'));
  const [exclude, setExclude] = useState(topic.exclude.join('、'));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void f.attempt(() => editTopic(topic.id, { text, related: splitWords(related), exclude: splitWords(exclude) }), '保存しました');
  };
  const remove = () => {
    if (confirm(`「${topic.text}」を削除しますか？`)) void f.attempt(() => db.topics.delete(topic.id), '削除しました');
  };

  return (
    <details className={`topic${topic.slot != null ? ` c${topic.slot}` : ''}`}>
      <summary>
        <i className={topic.slot != null ? 'dot on' : 'dot'} aria-hidden />
        <b>{topic.text}</b>
        <span>{topic.slot != null ? `円${topic.slot + 1}・` : ''}{count}件</span>
        <ChevronDown size={18} aria-hidden />
      </summary>
      <form onSubmit={save}>
        <label>トピック名<input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} /></label>
        <label>関連語<input value={related} onChange={(e) => setRelated(e.target.value)} placeholder="例：TSMC、ラピダス" />
          <small>どれかが入っている記事も拾う。「、」で区切る</small></label>
        <label>除く言葉<input value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="例：セール" />
          <small>入っている記事は出さない</small></label>
        <div className="field">
          <span>優先度</span>
          <div className="seg" role="group" aria-label="優先度">
            {PRI.map((p) => <button type="button" key={p.v} aria-pressed={topic.priority === p.v}
              onClick={() => void f.attempt(() => editTopic(topic.id, { priority: p.v }))}>{p.label}</button>)}
          </div>
        </div>
        <div className="field">
          <span>入れる円</span>
          <div className="seg" role="group" aria-label="入れる円">
            {[0, 1, 2, null].map((s) => <button type="button" key={String(s)} aria-pressed={topic.slot === s}
              onClick={() => void f.attempt(() => placeTopic(topic.id, s))}>{s == null ? 'なし' : s + 1}</button>)}
          </div>
        </div>
        <div className="row-btns">
          <button className="btn primary">保存</button>
          <button type="button" className="btn danger" onClick={remove}>削除</button>
        </div>
      </form>
    </details>
  );
}
