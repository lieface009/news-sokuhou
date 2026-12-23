import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { SHELVES } from '../../shared/shelves';
import { SOURCES } from '../../shared/sources';
import { VOICES } from '../../shared/voices';
import { looksLikeKey, tidyPass } from '../../shared/pass';
import { ChevronDown, Eye, EyeOff, Volume2 } from 'lucide-react';
import { forVoice, HOST } from '../../shared/host';
import { Gen } from '../ui/Gen';
import { AiFail, askAi, getPass, makeVoice, setPass, setupProblem } from '../lib/ai';
import { eraseAll, exportData, importData } from '../lib/actions';
import { db, patchSettings, type Settings } from '../lib/db';
import { fetchFeed, shelfOn } from '../lib/refresh';
import { NEED_EACH } from '../lib/taste';
import { clock, fullTime } from '../ui/time';
import { useAsync } from '../ui/useAsync';
import { useFeed } from '../ui/useFeed';

const usage = async () => (await navigator.storage?.estimate?.())?.usage ?? null;

export function SettingsScreen() {
  const f = useFeed();
  const { settings: s, taste } = f;
  const used = useAsync(usage, null);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Settings>) => void f.attempt(() => patchSettings(p));
  const status = (id: string) => {
    const x = f.statuses.find((v) => v.id === id);
    if (!x) return null;
    return <small className={x.ok ? '' : 'bad'}>{x.ok ? `${x.count}件取得（${clock(x.at)}）` : x.error}</small>;
  };
  const google = f.statuses.filter((x) => x.id.startsWith('google:'));

  const download = () => f.attempt(async () => {
    const url = URL.createObjectURL(new Blob([await exportData()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `news-sokuhou-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10e3);
  }, 'バックアップを書き出しました');

  const restore = async (picked: File | undefined) => {
    if (file.current) file.current.value = '';
    if (picked && confirm('今のデータを、このバックアップの内容に置き換えますか？')) {
      await f.attempt(async () => importData(await picked.text()), '読み込みました');
    }
  };

  return (
    <>
      <header className="head stack"><h1>設定</h1><p>設定も記録も、この端末の中だけに保存されます</p></header>

      <AiPanel />

      <Fold title="配信元" now={<>{SOURCES.filter((x) => s.sources[x.id] !== false).length + s.custom.length}か所</>}>
        {SOURCES.map((src) => (
          <Toggle key={src.id} on={s.sources[src.id] !== false} label={src.name} sub={src.genre}
            onChange={(v) => set({ sources: { ...s.sources, [src.id]: v } })}>{status(src.id)}</Toggle>
        ))}
        {s.custom.map((c) => (
          <div className="line" key={c.id}>
            <div><b>{c.name}</b>{status(c.id)}</div>
            <button className="btn small" onClick={() => set({ custom: s.custom.filter((x) => x.id !== c.id) })}>外す</button>
          </div>
        ))}
        <CustomFeedForm />
      </Fold>

      <Fold title="海外デスクの棚" now={<>{SHELVES.filter((x) => shelfOn(x, s)).length}分野</>}>
        {SHELVES.map((sh) => (
          <Toggle key={sh.id} on={shelfOn(sh, s)} label={sh.name} onChange={(v) => set({ shelves: { ...s.shelves, [sh.id]: v } })}>
            {shelfOn(sh, s)
              ? [...sh.feeds.map((x) => ({ id: `shelf:${x.id}`, name: x.name })), ...(sh.papers ? [{ id: `paper:${sh.id}`, name: '論文' }] : [])]
                .map((x) => <span key={x.id} className="src"><small>{x.name}</small>{status(x.id)}</span>)
              : <small>{[...sh.feeds.map((x) => x.name), ...(sh.papers ? [sh.papers.from === 'epmc' ? 'Europe PMCの論文' : 'arXivの論文'] : [])].join('、')}</small>}
          </Toggle>
        ))}
        <p className="note">論文は6時間ごとに見に行きます。</p>
      </Fold>

      <Fold title="Googleニュース" now={<>{{ fill: '足りない時だけ', always: 'いつも', off: '使わない' }[s.google]}</>}>
        <Choice label="使い方" value={s.google} onChange={(google) => set({ google })}
          options={[['fill', '足りない時だけ'], ['always', 'いつも'], ['off', '使わない']]} />
        {google.map((g) => <p className="line" key={g.id}><span>{g.name}</span>{status(g.id)}</p>)}
        <p className="note">「足りない時だけ」は、上の配信元で8件見つからなかったトピックだけを検索します。Google側の都合で止まることがあります。</p>
      </Fold>

      <Fold title="更新と保管" now={<>{s.keepDays}日残す</>}>
        <Choice label="自動更新" value={s.refreshMin} onChange={(refreshMin) => set({ refreshMin })}
          options={[[15, '15分'], [30, '30分'], [60, '1時間'], [0, 'しない']]} />
        <Choice label="記事を残す期間" value={s.keepDays} onChange={(keepDays) => set({ keepDays })}
          options={[[3, '3日'], [7, '7日'], [14, '14日']]} />
        <p className="note">自動更新は、アプリを開いている間だけ動きます。保存した記事は期間を過ぎても残ります。</p>
      </Fold>

      <Fold title="好みの学習" now={<>{!s.learn ? 'オフ' : taste.ready ? '学習中' : '準備中'}</>}>
        <Toggle on={s.learn} label="好みを学習する" onChange={(learn) => set({ learn })}>
          <small>{!s.learn ? 'オフ' : taste.ready ? '学習した好みを並び順に使っています'
            : `「興味ある」はあと${Math.max(0, NEED_EACH - taste.likes)}件、「ない」はあと${Math.max(0, NEED_EACH - taste.dislikes)}件で使い始めます`}</small>
        </Toggle>
        {taste.ready && taste.topWords.length > 0 && (
          <div className="pool wrap">
            {taste.topWords.map((w) => <span key={w.word} className={`tag ${w.value > 0 ? 'up' : 'down'}`}>{w.word}<b>{w.value > 0 ? '好き' : '苦手'}</b></span>)}
          </div>
        )}
        <p className="note">端末の中だけで動きます。記事の「興味ある・ない」と、保存した記事から覚えます。</p>
        <button className="btn" disabled={f.feedback.size === 0}
          onClick={() => { if (confirm('学習した好みを消しますか？')) void f.attempt(() => db.feedback.clear(), '学習した好みを消しました'); }}>学習した好みを消す</button>
      </Fold>

      <Fold title="データ" now={<>{used == null ? '' : `約${(used / 1048576).toFixed(0)}MB`}</>}>
        {used != null && <p className="line"><span>使っている容量</span><small>約{(used / 1048576).toFixed(1)}MB</small></p>}
        <div className="row-btns">
          <button className="btn" onClick={() => void download()}>バックアップを書き出す</button>
          <button className="btn" onClick={() => file.current?.click()}>読み込む</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden aria-label="バックアップのファイル" onChange={(e) => void restore(e.target.files?.[0])} />
        <button className="btn danger wide" onClick={() => {
          if (confirm('トピック、保存した記事、用語メモ、記録をすべて消しますか？元に戻せません。')) void f.attempt(eraseAll, 'すべて消しました');
        }}>すべてのデータを消す</button>
      </Fold>
      <p className="version">NEWS速報くん V{__APP_VERSION__}（{fullTime(__BUILT_AT__)}に作成）</p>
    </>
  );
}

/** 畳める設定。今の状態は、開かなくても分かるようにする */
function Fold({ title, now, children }: { title: string; now: React.ReactNode; children: React.ReactNode }) {
  return (
    <details className="fold">
      <summary><h2>{title}</h2><span>{now}</span><ChevronDown size={20} aria-hidden /></summary>
      <div className="fold-in">{children}</div>
    </details>
  );
}

/** 一度作った試し聞きは、アプリを閉じるまで使い回す（無料枠は1分に3回まで） */
const samples = new Map<string, Blob>();

function AiPanel() {
  const f = useFeed();
  const saved = useLiveQuery(getPass);
  const problem = useAsync(setupProblem, null);
  const [text, setText] = useState('');
  const [show, setShow] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pass' | 'voice' | null>(null);

  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    setWrong(null);
    // キーを間違って貼った時は、送らずに知らせる
    if (looksLikeKey(text)) return setWrong('これはGeminiのAPIキーのようです。ここには、APP_PASSCODEに決めた合言葉を入れてください。');
    setBusy('pass');
    try {
      const pass = tidyPass(text);
      await askAi({ task: 'check' }, pass);
      await setPass(pass);
      setText('');
      f.toast('AIを使えるようになりました');
    } catch (err) {
      setWrong(!(err instanceof Error) || !/[ぁ-ん]/.test(err.message) ? 'つながりませんでした。もう一度試してください。'
        : err instanceof AiFail && err.status === 401
          ? `合言葉が違います。目のマークを押して、入れた文字を確かめてください。Vercelで合言葉を変えたのが${clock(__BUILT_AT__)}より後なら、このページは前の合言葉のままです。このページの公開をやり直すと、新しい合言葉になります。`
          : err.message);
    } finally {
      setBusy(null);
    }
  };
  const listen = async () => {
    setBusy('voice');
    await f.attempt(async () => {
      const { voice } = f.settings;
      let blob = samples.get(voice);
      if (!blob) samples.set(voice, (blob = await makeVoice(forVoice(`おはようございます。${HOST.hello}今朝も元気にいきましょう。`), voice, 90)));
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      el.onended = () => URL.revokeObjectURL(url);
      await el.play();
    });
    setBusy(null);
  };
  return (
    <section className="panel" id="ai">
      <div className="panel-gen"><Gen size={64} talking={busy === 'voice'} /><h2>ゲンさんのAI<small>ラジオ・要約・用語・国内外くらべに使います</small></h2></div>
      {problem && <p className="warn">{problem}</p>}
      {saved ? (
        <p className="line"><span>合言葉は登録済み</span><button className="btn small" onClick={() => void f.attempt(() => setPass(''), '合言葉を外しました')}>入れ直す</button></p>
      ) : (
        <form onSubmit={connect}>
          <div className="add-row">
            <div className="pass">
              <input type={show ? 'text' : 'password'} value={text} onChange={(e) => { setText(e.target.value); setWrong(null); }}
                placeholder="AIの合言葉" aria-label="AIの合言葉" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              <button type="button" className="icon-btn" aria-label={show ? '文字を隠す' : '文字を見る'} aria-pressed={show} onClick={() => setShow(!show)}>
                {show ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            <button className="btn primary" disabled={!text.trim() || !!busy}>{busy === 'pass' ? '確認中' : '登録'}</button>
          </div>
          {wrong && <p className="warn" role="alert">{wrong}</p>}
        </form>
      )}
      <Choice label="ラジオの声" value={f.settings.voice} onChange={(voice) => void f.attempt(() => patchSettings({ voice }))}
        options={VOICES.map((v) => [v.id, v.name])} />
      <button className="btn" disabled={!saved || !!busy} onClick={() => void listen()}>
        <Volume2 size={18} aria-hidden /> {busy === 'voice' ? '声を作っています' : '声を試し聞きする'}
      </button>
      <p className="note">{saved ? '新しく声を作れるのは1分に3回まで。一度聞いた声は、すぐ聞き直せます。' : '合言葉を登録すると、試し聞きを押せるようになります。'}</p>
      <p className="note">Vercelの APP_PASSCODE に決めた合言葉です。要約する論文、調べる言葉と前後の文、番組で読む記事（週末のまとめでは、1週間に保存した記事）、くらべる記事の見出しがGoogleのGeminiに送られます。無料枠では、Googleの製品改善に使われます。好みや読んだ記録は送りません。</p>
    </section>
  );
}

function CustomFeedForm() {
  const f = useFeed();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await f.attempt(async () => {
      const u = url.trim();
      if (!/^https:\/\//.test(u)) throw new Error('https:// で始まるURLを入れてください');
      if ([...f.settings.custom, ...SOURCES].some((c) => c.url === u)) throw new Error('もう登録されています');
      if (f.settings.custom.length >= 20) throw new Error('追加できるのは20個までです');
      const feed = await fetchFeed(`url=${encodeURIComponent(u)}`);
      if (!feed.items.length) throw new Error('記事が見つかりませんでした');
      const name = (feed.title || new URL(u).hostname).slice(0, 40);
      await patchSettings({ custom: [...f.settings.custom, { id: `my:${crypto.randomUUID()}`, name, url: u }] });
      setUrl('');
    }, '配信元を追加しました');
    setBusy(false);
  };
  return (
    <form className="add-row" onSubmit={submit}>
      <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="RSSのURLを追加" aria-label="RSSのURL" />
      <button className="btn" disabled={!url || busy}>{busy ? '確認中' : '追加'}</button>
    </form>
  );
}

function Toggle({ on, label, sub, onChange, children }: { on: boolean; label: string; sub?: string; onChange(v: boolean): void; children?: React.ReactNode }) {
  return (
    <label className="line">
      <div><b>{label}</b>{sub && <em>{sub}</em>}{children}</div>
      <input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}
      </div>
    </div>
  );
}
