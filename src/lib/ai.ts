import type { AiResults, AiStatus, AiTask, FeedError } from '../../shared/types';
import { db } from './db';

const KEY = 'pass';

export const getPass = async () => ((await db.kv.get(KEY))?.value ?? '') as string;
export const setPass = (pass: string) => (pass ? db.kv.put({ key: KEY, value: pass }) : db.kv.delete(KEY));

export class NoPass extends Error {}

/** サーバーが断った時。401 は合言葉違い */
export class AiFail extends Error {
  status: number;
  retryAfter?: number;
  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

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
    if (res.status === 401 && pass === undefined) {
      await setPass(''); // 覚えていた合言葉が古くなった。設定で入れ直せるようにする
      throw new AiFail('合言葉が変わったようです。設定で入れ直してください', 401);
    }
    throw new AiFail(e?.error ?? `AIが応答しませんでした（${res.status}）`, res.status, e?.retryAfter);
  }
  return res;
}

export async function askAi<T extends AiTask>(task: T, pass?: string): Promise<AiResults[T['task']]> {
  return (await post('/api/ai', task, pass)).json() as Promise<AiResults[T['task']]>;
}

/** Vercelの設定で足りない所を、直し方の言葉で返す */
export async function setupProblem(): Promise<string | null> {
  const res = await fetch('/api/ai');
  const s = (await res.json()) as AiStatus;
  if (s.key === 'missing') return 'VercelにGEMINI_API_KEYがありません。入れた後は、公開のやり直しが必要です。';
  if (s.key === 'bad') return 'GEMINI_API_KEYがGoogleに断られました。キーを作り直して入れてください。';
  if (s.pass === 'missing') return 'VercelにAPP_PASSCODEがありません。入れた後は、公開のやり直しが必要です。';
  if (s.pass === 'short') return 'APP_PASSCODEを8文字以上にしてください。変えた後は、公開のやり直しが必要です。';
  if (s.key === 'ok' && !s.text) return 'このキーでは、使いたいAIのモデルが見つかりません。';
  return null;
}

/** maxWait：上の質の声が、この秒数以内に使えるなら切り替えずに待ち時間を知らせてもらう */
export async function makeVoice(text: string, voice: string, maxWait: number): Promise<Blob> {
  return new Blob([await (await post('/api/voice', { text, voice, maxWait })).arrayBuffer()], { type: 'audio/wav' });
}
