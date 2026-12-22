import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_SETTINGS, db, getSettings, type Article, type Ja } from '../lib/db';
import { morningStories, recordVisit, type Visit } from '../lib/morning';
import { buildStories } from '../lib/rank';
import { refresh, shelfOn, type SourceStatus } from '../lib/refresh';
import { SHELVES } from '../../shared/shelves';
import { inJapanese, openTranslator, translateOnDevice, translatorState, type TranslatorState } from '../lib/translate';
import { trainTaste } from '../lib/taste';
import { FeedContext, type FeedState } from './useFeed';

const byId = <T extends { id: string }>(rows: T[] | undefined) => new Map((rows ?? []).map((r) => [r.id, r]));

export function FeedProvider({ children }: { children: ReactNode }) {
  const topics = useLiveQuery(() => db.topics.toArray().then((t) => t.sort((a, b) => a.createdAt - b.createdAt)));
  const rawArticles = useLiveQuery(() => db.articles.toArray());
  const jaRows = useLiveQuery(() => db.ja.toArray());
  const terms = useLiveQuery(() => db.terms.orderBy('at').reverse().toArray());
  const savedRows = useLiveQuery(() => db.saved.toArray());
  const readRows = useLiveQuery(() => db.reads.toArray());
  const feedbackRows = useLiveQuery(() => db.feedback.toArray());
  const settings = useLiveQuery(() => getSettings());
  const statuses = useLiveQuery(() => db.kv.get('status').then((r) => (r?.value ?? []) as SourceStatus[]));
  const lastFetch = useLiveQuery(() => db.kv.get('lastFetch').then((r) => (r?.value ?? null) as number | null));

  const visit = useLiveQuery(() => db.kv.get('visit').then((r) => (r?.value ?? null) as Visit | null));

  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  const [, setParams] = useSearchParams();

  const ja = useMemo(() => byId(jaRows), [jaRows]);
  const inJa = useCallback((a: Article) => inJapanese(a, ja.get(a.id)), [ja]);
  const articles = useMemo(() => rawArticles?.map(inJa), [rawArticles, inJa]);

  const ready = !!(topics && articles && jaRows && terms && savedRows && readRows && feedbackRows && settings && statuses) && lastFetch !== undefined;

  const toast = useCallback((text: string) => setMessage({ text, key: Date.now() }), []);
  // 記事の詳細を開いていても、その上に出す
  const toastBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = toastBox.current;
    if (box?.matches?.(':popover-open')) box.hidePopover();
    if (!message) return;
    box?.showPopover?.();
    const t = setTimeout(() => setMessage(null), 3200);
    return () => clearTimeout(t);
  }, [message]);

  const attempt = useCallback(async (job: () => Promise<unknown>, done?: string) => {
    try {
      await job();
      if (done) toast(done);
      return true;
    } catch (e) {
      const text = e instanceof Error && /[ぁ-んァ-ン一-龥]/.test(e.message) ? e.message : '保存できませんでした。端末の空き容量を確かめてください';
      toast(text);
      return false;
    }
  }, [toast]);

  const load = useCallback(async (quiet: boolean, again = false) => {
    setLoading(true);
    try {
      const r = await refresh(again);
      const failed = r.statuses.filter((s) => !s.ok).length;
      if (r.statuses.length === 0) {
        if (!quiet) toast('配信元がすべてオフです。設定で選んでください');
      } else if (failed === r.statuses.length) {
        if (!quiet) toast(navigator.onLine ? 'どの配信元にもつながりませんでした' : 'オフラインです。取得済みの記事を表示します');
      } else if (!quiet) {
        toast(r.added ? `新しい記事が${r.added}件` : '新しい記事はありません');
      }
    } catch {
      if (!quiet) toast('更新できませんでした。端末の空き容量を確かめてください');
    } finally {
      setNow(Date.now());
      setLoading(false);
    }
  }, [toast]);

  // 開いた時・戻ってきた時・時間がたった時に、古くなっていたら取りに行く
  const lastTry = useRef(0);
  const interval = settings?.refreshMin ?? null;
  useEffect(() => {
    if (!ready || interval === null) return;
    const check = () => {
      const t = Date.now();
      setNow(t);
      if (document.visibilityState !== 'visible') return;
      void recordVisit(t).catch(() => {}); // 記録できなくても、記事の表示は続ける
      const first = lastTry.current === 0 && lastFetch === null;
      const stale = interval > 0 && t - Math.max(lastFetch ?? 0, lastTry.current) > interval * 60e3;
      if (!first && !stale) return;
      lastTry.current = t;
      void load(true);
    };
    const start = setTimeout(check, 0);
    const timer = setInterval(check, 60e3);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ready, interval, lastFetch, load]);

  // スロットの中身や棚が変わったら、その分を取りに行く
  const shelves = useMemo(() => new Set(settings ? SHELVES.filter((s) => shelfOn(s, settings)).map((s) => s.id) : []), [settings]);
  const slotKey = topics && settings
    ? [...topics.filter((t) => t.slot != null).map((t) => `${t.id}:${t.text}`), ...shelves].sort().join('|') : undefined;
  const prevSlots = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (slotKey === undefined) return;
    const before = prevSlots.current;
    prevSlots.current = slotKey;
    if (before === undefined) return;
    const had = new Set(before.split('|'));
    if (!slotKey.split('|').some((k) => k && !had.has(k))) return;
    const t = setTimeout(() => void load(true, true), 700);
    return () => clearTimeout(t);
  }, [slotKey, load]);

  const learn = settings?.learn ?? true;
  const taste = useMemo(() => trainTaste(learn ? (feedbackRows ?? []) : []), [feedbackRows, learn]);
  const slots = useMemo(() => [0, 1, 2].map((i) => topics?.find((t) => t.slot === i) ?? null), [topics]);
  const stories = useMemo(
    () => {
      const on = slots.filter((t) => t !== null);
      // スロットが空の時は国内の記事だけ。論文は海外デスクで見せる
      return buildStories((articles ?? []).filter((a) => a.kind !== 'paper' && (on.length > 0 || a.lang !== 'en')), on, taste, now);
    },
    [articles, slots, taste, now],
  );

  const reads = useMemo(() => byId(readRows), [readRows]);
  const morning = useMemo(() => morningStories(stories, visit ?? null, (id) => reads.has(id), now), [stories, visit, reads, now]);

  const overseas = useMemo(
    () => (articles ?? []).filter((a) => a.lang === 'en' && a.shelves?.some((s) => shelves.has(s) || s === 'search')),
    [articles, shelves],
  );

  // 端末内の翻訳が使えるなら、新しい記事から順に、裏で少しずつ日本語にする
  const [translator, setTranslator] = useState<TranslatorState>('none');
  useEffect(() => { void translatorState().then(setTranslator); }, []);
  const translating = useRef(false);
  useEffect(() => {
    if (translator !== 'ready' || translating.current) return;
    const todo = overseas.filter((a) => !ja.has(a.id))
      .sort((a, b) => (b.publishedAt ?? b.fetchedAt) - (a.publishedAt ?? a.fetchedAt)).slice(0, 8);
    if (!todo.length) return;
    translating.current = true;
    void (async () => {
      const done: Ja[] = [];
      try {
        for (const a of todo) done.push(await translateOnDevice(a, false));
      } catch {
        setTranslator('none'); // 途中で使えなくなったら、原文のまま見せる
      } finally {
        translating.current = false;
        if (done.length) await db.ja.bulkPut(done).catch(() => {});
      }
    })();
  }, [translator, overseas, ja]);
  const startTranslator = useCallback(async (onProgress: (ratio: number) => void) => {
    await openTranslator('en-ja', onProgress);
    setTranslator('ready');
  }, []);

  const open = useCallback((id: string) => setParams((p) => {
    const next = new URLSearchParams(p);
    next.set('story', id);
    return next;
  }, { state: { fromApp: true } }), [setParams]);

  const value: FeedState = {
    ready, topics: topics ?? [], slots, articles: articles ?? [], overseas, terms: terms ?? [], translator, startTranslator, inJa,
    saved: useMemo(() => byId(savedRows), [savedRows]),
    reads,
    feedback: useMemo(() => byId(feedbackRows), [feedbackRows]),
    settings: settings ?? DEFAULT_SETTINGS, statuses: statuses ?? [], lastFetch: lastFetch ?? null,
    taste, stories, morning, now, loading, refreshNow: () => load(false), toast, attempt, open,
  };

  return (
    <FeedContext.Provider value={value}>
      {children}
      <div ref={toastBox} popover="manual" className="toast-area" role="status" aria-live="polite">
        {message && <div className="toast" key={message.key}>{message.text}</div>}
      </div>
    </FeedContext.Provider>
  );
}
