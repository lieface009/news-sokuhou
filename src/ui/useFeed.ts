import { createContext, useContext } from 'react';
import type { Article, Feedback, Read, Saved, Settings, Topic } from '../lib/db';
import type { Story } from '../lib/rank';
import type { SourceStatus } from '../lib/refresh';
import type { Taste } from '../lib/taste';

export interface FeedState {
  ready: boolean;
  topics: Topic[];
  slots: (Topic | null)[];
  articles: Article[];
  saved: Map<string, Saved>;
  reads: Map<string, Read>;
  feedback: Map<string, Feedback>;
  settings: Settings;
  statuses: SourceStatus[];
  lastFetch: number | null;
  taste: Taste;
  stories: Story[];
  /** 朝だけ入る。前の日から増えた、まだ読んでいない話題 */
  morning: Story[];
  now: number;
  loading: boolean;
  refreshNow(): Promise<void>;
  toast(message: string): void;
  /** 失敗した時に、画面に理由を出す */
  attempt(job: () => Promise<unknown>, done?: string): Promise<boolean>;
  open(articleId: string): void;
}

export const FeedContext = createContext<FeedState | null>(null);

export function useFeed(): FeedState {
  const v = useContext(FeedContext);
  if (!v) throw new Error('FeedProvider の中で使ってください');
  return v;
}
