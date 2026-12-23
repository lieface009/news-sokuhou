import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { forVoice, HOST, SHOWS, type ShowKind } from '../../shared/host';
import type { RadioPart } from '../../shared/types';
import { getPass } from '../lib/ai';
import type { Article, RadioShow } from '../lib/db';
import { DeviceVoice } from '../lib/deviceVoice';
import { heardIds, madeShow, partAudio, pickShow, plainScript, prepareRest, writeShow } from '../lib/radio';
import { fillIppai, pickIppai, pickWeek } from '../lib/shows';
import { RadioContext, type RadioState } from './useRadio';
import { useFeed } from './useFeed';

const reason = (e: unknown) => (e instanceof Error && /[ぁ-ん]/.test(e.message) ? e.message : '音声を用意できませんでした');

export function RadioProvider({ children }: { children: ReactNode }) {
  const { stories, overseas, saved, inJa, reads, settings, now, toast } = useFeed();
  const [kind, setKind] = useState<ShowKind>('daily');
  const [phase, setPhase] = useState<RadioState['phase']>('off');
  const [parts, setParts] = useState<RadioPart[]>([]);
  const [index, setIndex] = useState(0);
  const [items, setItems] = useState<RadioState['items']>([]);
  const [by, setBy] = useState<RadioState['by']>('device');

  const audio = useRef<HTMLAudioElement | null>(null);
  const device = useRef<DeviceVoice | null>(null);
  const show = useRef<RadioShow | null>(null);
  const run = useRef(0); // 新しい再生を始めたら、前の用意の結果は捨てる
  const program = useRef(0); // 番組を始める・終えるたびに変わる
  const ahead = useRef(-1); // 残りの声を用意し始めた番組
  const url = useRef('');
  const playPart = useRef<(i: number, all: RadioPart[]) => Promise<void>>(async () => {});

  const silence = useCallback(() => {
    run.current++;
    audio.current?.pause();
    if (DeviceVoice.ok) device.current?.stop();
  }, []);

  const stop = useCallback(() => {
    program.current++;
    silence();
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
    setPhase('off');
  }, [silence]);

  const onEnd = useCallback((i: number, all: RadioPart[]) => {
    if (i + 1 < all.length) void playPart.current(i + 1, all);
    else stop();
  }, [stop]);

  const speakOnDevice = useCallback((i: number, all: RadioPart[]) => {
    if (!DeviceVoice.ok) {
      toast('この端末では読み上げを使えません');
      return stop();
    }
    device.current ??= new DeviceVoice();
    device.current.load(forVoice(all[i].text));
    setBy('device');
    setPhase('playing');
    device.current.play(() => onEnd(i, all), () => {
      toast('端末の読み上げが止まりました。日本語の音声が入っているか確かめてください');
      stop();
    });
  }, [onEnd, stop, toast]);

  useEffect(() => {
    playPart.current = async (i, all) => {
      silence();
      const id = run.current;
      setIndex(i);
      const s = show.current;
      if (!s) return speakOnDevice(i, all);
      setPhase('preparing');
      let blob: Blob;
      try {
        blob = await partAudio(s, i);
      } catch (e) {
        if (id !== run.current) return;
        toast(`${reason(e)}。端末の声で続けます`);
        return speakOnDevice(i, all);
      }
      if (id !== run.current) return;
      const el = (audio.current ??= new Audio());
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      el.src = url.current;
      el.onended = () => onEnd(i, all);
      el.onpause = () => { if (!el.ended && id === run.current) setPhase('paused'); };
      el.onplay = () => { if (id === run.current) setPhase('playing'); };
      setBy('ai');
      try {
        await el.play();
      } catch {
        if (id === run.current) setPhase('paused'); // 自動で始められない時は、再生ボタンを押してもらう
      }
      // 最初の声が出たら、残りを裏で用意する
      if (id === run.current && ahead.current !== program.current) {
        const mine = (ahead.current = program.current);
        void prepareRest(s, () => mine === program.current).catch(() => {});
      }
    };
  }, [silence, speakOnDevice, onEnd, toast]);

  /** 番組で話す記事を選ぶ。ほかの番組で話した記事は後回しにする */
  const pick = useCallback(async (k: ShowKind): Promise<Article[]> => {
    if (k === 'week') return pickWeek(saved.values(), now).map(inJa);
    const heard = await heardIds(k, now);
    const skip = (x: string) => reads.has(x) || heard.has(x);
    if (k === 'ippai') {
      const p = pickIppai(stories, overseas, skip, now);
      return [...(await fillIppai(p.home, settings, now)), ...p.rest];
    }
    const list = pickShow(stories, overseas, skip, now);
    return list.length ? list : pickShow(stories, overseas, (x) => reads.has(x), now);
  }, [saved, inJa, reads, stories, overseas, settings, now]);

  const start = useCallback(async (k: ShowKind = 'daily') => {
    program.current++;
    silence();
    const id = run.current;
    const alive = () => id === run.current;
    const begin = (s: RadioShow) => {
      show.current = s;
      setItems(s.items);
      setParts(s.parts);
      void playPart.current(0, s.parts);
    };
    setKind(k);
    setParts([]);
    setItems([]);
    setIndex(0);
    setPhase('preparing');
    show.current = null;

    const pass = await getPass();
    const made = pass ? await madeShow(k, settings.voice, now) : null;
    if (!alive()) return;
    // 週末のまとめだけは、保存した記事が変わっていたら作り直す
    if (made && k !== 'week') return begin(made);
    const list = await pick(k);
    if (!alive()) return;
    if (!list.length) {
      toast(k === 'week' ? 'この1週間に保存した記事がまだありません' : k === 'ippai' ? 'お酒と発酵の記事がまだありません' : '読む記事がまだありません');
      return stop();
    }
    if (made && made.items.map((i) => i.id).join() === list.map((a) => a.id).join()) return begin(made);
    setItems(list.map((a) => ({ id: a.id, title: a.title, source: a.source })));
    if (pass) {
      try {
        const s = await writeShow(k, list, settings.voice, now);
        if (alive()) begin(s);
        return;
      } catch (e) {
        if (!alive()) return;
        toast(`${reason(e)}。端末の声で読みます`);
      }
    }
    const plain = plainScript(list, now, k);
    if (!plain.length) {
      toast('日本語で読める記事がまだありません');
      return stop();
    }
    setParts(plain);
    void playPart.current(0, plain);
  }, [silence, pick, now, settings.voice, toast, stop]);

  const toggle = useCallback(() => {
    if (phase === 'playing') {
      if (by === 'ai') audio.current?.pause();
      else {
        device.current?.pause();
        setPhase('paused');
      }
    } else if (phase === 'paused') {
      if (by === 'ai') void audio.current?.play().catch(() => toast('再生できませんでした'));
      else {
        setPhase('playing');
        device.current?.play(() => onEnd(index, parts), stop);
      }
    }
  }, [phase, by, onEnd, index, parts, stop, toast]);

  const go = useCallback((i: number) => { if (parts[i]) void playPart.current(i, parts); }, [parts]);

  // 画面を消していても、通知やイヤホンから操作できるようにする
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const m = navigator.mediaSession;
    if (phase === 'off') {
      m.metadata = null;
      return;
    }
    m.metadata = new MediaMetadata({ title: parts[index]?.heading ?? '準備しています', artist: `${HOST.name}の${HOST.program}`, album: SHOWS[kind].name, artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    m.playbackState = phase === 'playing' ? 'playing' : 'paused';
    m.setActionHandler('play', toggle);
    m.setActionHandler('pause', toggle);
    m.setActionHandler('nexttrack', index + 1 < parts.length ? () => go(index + 1) : null);
    m.setActionHandler('previoustrack', index > 0 ? () => go(index - 1) : null);
  }, [phase, kind, parts, index, toggle, go]);

  useEffect(() => () => {
    program.current++;
    silence();
  }, [silence]);

  const value = useMemo<RadioState>(
    () => ({ kind, phase, parts, index, items, by, start: (k) => void start(k), toggle, go, stop }),
    [kind, phase, parts, index, items, by, start, toggle, go, stop],
  );
  return <RadioContext.Provider value={value}>{children}</RadioContext.Provider>;
}
