import type { Story } from '../lib/rank';

/** 選んだ範囲。'cross' は2つ以上のスロットが重なる所 */
export type Focus = number | 'cross' | null;

export const inFocus = (s: Story, f: Focus) =>
  f === null || (f === 'cross' ? s.hits.length > 1 : s.hits.some((h) => h.slot === f));
