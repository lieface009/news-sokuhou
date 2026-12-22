import { createContext, useContext } from 'react';
import type { RadioPart } from '../../shared/types';

export interface RadioState {
  phase: 'off' | 'preparing' | 'playing' | 'paused';
  parts: RadioPart[];
  index: number;
  items: { id: string; title: string; source: string }[];
  /** AIの声か、端末の読み上げか */
  by: 'ai' | 'device';
  start(): void;
  toggle(): void;
  go(index: number): void;
  stop(): void;
}

export const RadioContext = createContext<RadioState | null>(null);

export function useRadio(): RadioState {
  const v = useContext(RadioContext);
  if (!v) throw new Error('RadioProvider の中で使ってください');
  return v;
}
