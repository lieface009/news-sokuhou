import { useEffect, useState } from 'react';

/** 最初に1回だけ非同期の値を調べる */
export function useAsync<T>(load: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    let alive = true;
    load().then((v) => { if (alive) setValue(v); }, () => {});
    return () => { alive = false; };
  }, [load]);
  return value;
}
