import type { AiResults, AiTask, FeedError } from '../../shared/types';
import { db } from './db';

const KEY = 'pass';

export const getPass = async () => ((await db.kv.get(KEY))?.value ?? '') as string;
export const setPass = (pass: string) => (pass ? db.kv.put({ key: KEY, value: pass }) : db.kv.delete(KEY));

export class NoPass extends Error {}

async function post(path: string, body: object, pass?: string): Promise<Response> {
  const p = pass ?? (await getPass());
  if (!p) throw new NoPass('先に設定の「AIの合言葉」を入れてください');
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', body: JSON.stringify({ ...body, pass: p }), signal: AbortSignal.timeout(230e3) });
  } catch {
    throw new Error(navigator.onLine === false ? 'オフラインでは使えません' : 'AIにつながりませんでした');
  }
  if (!res.ok) {
    const e = (await res.json().catch(() => null)) as FeedError | null;
    throw new Error(e?.error ?? `AIが応答しませんでした（${res.status}）`);
  }
  return res;
}

export async function askAi<T extends AiTask>(task: T, pass?: string): Promise<AiResults[T['task']]> {
  return (await post('/api/ai', task, pass)).json() as Promise<AiResults[T['task']]>;
}

export async function makeVoice(text: string, voice: string): Promise<Blob> {
  return new Blob([await (await post('/api/voice', { text, voice })).arrayBuffer()], { type: 'audio/wav' });
}
