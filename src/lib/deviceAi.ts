import type { Story } from './rank';

/** Chrome / Edge（パソコン版）に入っている要約AI。端末の中で動き、利用料はかからない */
interface SummarizerSession {
  summarize(text: string, opts?: { context?: string }): Promise<string>;
  destroy?(): void;
}
interface SummarizerApi {
  availability(opts: object): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(opts: object): Promise<SummarizerSession>;
}

const api = () => (globalThis as unknown as { Summarizer?: SummarizerApi }).Summarizer;

const OPTIONS = {
  type: 'key-points',
  format: 'plain-text',
  length: 'short',
  expectedInputLanguages: ['ja'],
  outputLanguage: 'ja',
};

export async function aiState(): Promise<'none' | 'needs-download' | 'ready'> {
  try {
    const a = await api()?.availability(OPTIONS);
    if (a === 'available') return 'ready';
    return a === 'downloadable' || a === 'downloading' ? 'needs-download' : 'none';
  } catch {
    return 'none';
  }
}

/** ボタンを押した時だけ呼ぶ（初回はモデルのダウンロードが始まるため） */
export async function summarizeStories(stories: Story[], onProgress: (ratio: number) => void): Promise<string[]> {
  const summarizer = await api()!.create({
    ...OPTIONS,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onProgress((e as ProgressEvent).loaded));
    },
  });
  try {
    const text = stories
      .slice(0, 12)
      .map((s) => `${s.lead.title}。${s.lead.excerpt ?? ''}`)
      .join('\n');
    const out = await summarizer.summarize(text, {
      context: '日本語のニュースの見出しと紹介文です。書かれている事実だけを短くまとめてください。',
    });
    return out.split('\n').map((l) => l.replace(/^[\s*・•-]+/, '').trim()).filter(Boolean);
  } finally {
    summarizer.destroy?.();
  }
}
