/** ラジオのパーソナリティー（オリジナルのキャラクター） */
export const HOST = {
  name: '樽見ゲン',
  call: 'ゲンさん',
  program: 'ひと樽ラジオ',
  hello: '樽見ゲンです。',
  bye: '今日もいい具合に熟していきましょう。樽見ゲンでした。',
} as const;

/** 声にする時だけ、名前を読み間違えない書き方に直す */
export const forVoice = (text: string) => text.replaceAll('樽見', 'たるみ');
