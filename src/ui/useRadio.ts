import { createContext, useContext } from 'react';
import type { ShowKind } from '../../shared/host';
import type { RadioPart } from '../../shared/types';

export interface RadioState {
  kind: ShowKind;
  phase: 'off' | 'preparing' | 'playing' | 'paused';
  parts: RadioPart[];
  index: number;
  items: { id: string; title: string; source: string }[];
  /** AIの声か、端末の読み上げか */
  by: 'ai' | 'device';
  start(kind?: ShowKind): void;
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
