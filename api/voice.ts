import { isVoice } from '../shared/voices.js';
import { AiError, checkPass, failed, readBody, speak } from './_lib/gemini.js';

export const config = { maxDuration: 240 };

const STYLE =
  'A cheerful, warm middle-aged Japanese man hosting a morning radio show. Speaks natural standard Japanese with a smile in his voice, ' +
  'lively but relaxed, friendly like a favorite uncle. Clear articulation, natural pauses between topics, a comfortable medium pace. ' +
  'Calm and respectful when the news is sad or serious.';

export async function POST(request: Request): Promise<Response> {
  try {
    const b = await readBody(request, 8000);
    const key = await checkPass(b.pass);
    const text = typeof b.text === 'string' ? b.text.replace(/[<>]/g, '').trim() : ''; // <laugh> などの指示を原稿に混ぜない
    if (!text || text.length > 700) throw new AiError('読む文章の長さが正しくありません', 400);
    const wav = await speak(key, text, isVoice(b.voice) ? b.voice : 'Sadachbia', STYLE,
      typeof b.maxWait === 'number' ? Math.min(90, b.maxWait) : 0);
    // 1分を超える音声は大きいので、少しずつ流して送る
    let at = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (at >= wav.length) return c.close();
        c.enqueue(new Uint8Array(wav.subarray(at, (at += 65536))));
      },
    });
    return new Response(stream, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' } });
  } catch (e) {
    return failed(e);
  }
}
