import { createHash, timingSafeEqual } from 'node:crypto';
import { tidyPass } from '../../shared/pass.js';
import type { AiStatus } from '../../shared/types.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

/** 画面にそのまま出してよい言葉だけを入れる */
export class AiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const digest = (s: string) => createHash('sha256').update(tidyPass(s)).digest();

/** 合言葉の確認。URLを知った他人に無料枠を使われないため */
export async function checkPass(given: unknown): Promise<string> {
  const key = process.env.GEMINI_API_KEY?.trim(), pass = tidyPass(process.env.APP_PASSCODE ?? '');
  if (!key || !pass) throw new AiError('AIの設定がまだです。VercelにGEMINI_API_KEYとAPP_PASSCODEを入れて、公開し直してください', 503);
  if (pass.length < 8) throw new AiError('APP_PASSCODEは8文字以上にしてください', 503);
  if (typeof given !== 'string' || !timingSafeEqual(digest(given), digest(pass))) {
    await new Promise((r) => setTimeout(r, 1200)); // 当てずっぽうで試しにくくする
    throw new AiError('合言葉が違います', 401);
  }
  return key;
}

interface Interaction {
  steps?: { type?: string; content?: { type?: string; text?: string; data?: string; mime_type?: string }[] }[];
}

/** 混んでいる・上限・モデルがない時は、次のモデルで試す */
async function call(key: string, models: string[], body: object, timeoutMs: number): Promise<Interaction> {
  let last = 0;
  for (const model of models) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ model, store: false, ...body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      last = 504;
      continue;
    }
    if (res.ok) return (await res.json()) as Interaction;
    last = res.status;
    console.error('[gemini]', model, res.status, (await res.text()).slice(0, 500));
    if (![404, 429, 500, 503].includes(res.status)) break;
  }
  if (last === 429) throw new AiError('Geminiの無料枠の上限に来ました。時間をおいて試してください', 429);
  if (last === 401 || last === 403) throw new AiError('GeminiのAPIキーが使えません。Vercelの設定を確かめてください', 502);
  throw new AiError(last === 504 ? 'AIの返事が時間内に届きませんでした' : `AIが応答しませんでした（${last}）`, 502);
}

const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000';

/** 設定ができているかだけを答える。キーや合言葉の中身は返さない。モデルの一覧を見るだけなので無料枠は減らない */
export async function setupStatus(): Promise<AiStatus> {
  const key = process.env.GEMINI_API_KEY?.trim(), pass = tidyPass(process.env.APP_PASSCODE ?? '');
  const status: AiStatus = { key: key ? 'unknown' : 'missing', pass: !pass ? 'missing' : pass.length < 8 ? 'short' : 'ok', text: false, voice: false };
  if (!key) return status;
  try {
    const res = await fetch(MODELS_URL, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10e3) });
    if (!res.ok) {
      if ([400, 401, 403].includes(res.status)) status.key = 'bad';
      return status;
    }
    const names = new Set(((await res.json()) as { models?: { name?: string }[] }).models?.map((m) => m.name?.replace('models/', '')));
    return { ...status, key: 'ok', text: TEXT_MODELS.some((m) => names.has(m)), voice: VOICE_MODELS.some((m) => names.has(m)) };
  } catch {
    return status;
  }
}

const outputs = (r: Interaction) => (r.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []);

const TEXT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const VOICE_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];

export async function askJson(key: string, system: string, input: string, schema: object): Promise<unknown> {
  const r = await call(key, TEXT_MODELS, {
    system_instruction: system, input,
    generation_config: { thinking_level: 'low' },
    response_format: { type: 'text', mime_type: 'application/json', schema },
  }, 50e3);
  const text = outputs(r).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError('AIの返事を読めませんでした。もう一度試してください', 502);
  }
}

export async function speak(key: string, text: string, voice: string, style: string): Promise<Buffer> {
  const r = await call(key, VOICE_MODELS, {
    input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice }] },
  }, 110e3);
  const audio = outputs(r).filter((c) => c.type === 'audio').at(-1)?.data;
  const wav = Buffer.from(audio ?? '', 'base64');
  if (wav.length < 1000 || wav.subarray(0, 4).toString('latin1') !== 'RIFF') throw new AiError('音声を作れませんでした', 502);
  return wav;
}

export async function readBody(request: Request, max: number): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.length > max) throw new AiError('送る文章が長すぎます', 413);
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* 下で断る */ }
  throw new AiError('送られた内容を読めませんでした', 400);
}

export function failed(e: unknown): Response {
  if (!(e instanceof AiError)) console.error('[ai]', e);
  const [message, status] = e instanceof AiError ? [e.message, e.status] : ['AIの処理で失敗しました', 500];
  return Response.json({ error: message }, { status, headers: { 'cache-control': 'no-store' } });
}
