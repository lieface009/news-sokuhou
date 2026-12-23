import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { forVoice, HOST } from '../../shared/host';
import type { RadioPart } from '../../shared/types';
import { getPass } from '../lib/ai';
import type { RadioShow } from '../lib/db';
import { DeviceVoice } from '../lib/deviceVoice';
import { partAudio, pickShow, plainScript, prepareRest, prepareShow } from '../lib/radio';
import { RadioContext, type RadioState } from './useRadio';
import { useFeed } from './useFeed';

const reason = (e: unknown) => (e instanceof Error && /[ぁ-ん]/.test(e.message) ? e.message : '音声を用意できませんでした');

export function RadioProvider({ children }: { children: ReactNode }) {
  const { stories, overseas, reads, settings, now, toast } = useFeed();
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

  const start = useCallback(async () => {
    program.current++;
    silence();
    const id = run.current;
    const list = pickShow(stories, overseas, (x) => reads.has(x), now);
    const credits = list.map((a) => ({ id: a.id, title: a.title, source: a.source }));
    if (!list.length) return toast('読む記事がまだありません');
    setParts([]);
    setItems(credits);
    setIndex(0);
    setPhase('preparing');
    show.current = null;
    if (await getPass()) {
      try {
        const s = await prepareShow(list, settings.voice, now);
        if (id !== run.current) return;
        show.current = s;
        setItems(s.items);
        setParts(s.parts);
        return void playPart.current(0, s.parts);
      } catch (e) {
        if (id !== run.current) return;
        toast(`${reason(e)}。端末の声で読みます`);
      }
    }
    if (id !== run.current) return;
    const plain = plainScript(list, now);
    if (!plain.length) {
      toast('日本語で読める記事がまだありません');
      return stop();
    }
    setParts(plain);
    void playPart.current(0, plain);
  }, [silence, stories, overseas, reads, now, settings.voice, toast, stop]);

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
    m.metadata = new MediaMetadata({ title: parts[index]?.heading ?? '準備しています', artist: `${HOST.name}の${HOST.program}`, artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    m.playbackState = phase === 'playing' ? 'playing' : 'paused';
    m.setActionHandler('play', toggle);
    m.setActionHandler('pause', toggle);
    m.setActionHandler('nexttrack', index + 1 < parts.length ? () => go(index + 1) : null);
    m.setActionHandler('previoustrack', index > 0 ? () => go(index - 1) : null);
  }, [phase, parts, index, toggle, go]);

  useEffect(() => () => {
    program.current++;
    silence();
  }, [silence]);

  const value = useMemo<RadioState>(
    () => ({ phase, parts, index, items, by, start: () => void start(), toggle, go, stop }),
    [phase, parts, index, items, by, start, toggle, go, stop],
  );
  return <RadioContext.Provider value={value}>{children}</RadioContext.Provider>;
}
