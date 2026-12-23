/** ラジオのパーソナリティー（オリジナルのキャラクター） */
export const HOST = {
  name: '樽見ゲン',
  call: 'ゲンさん',
  program: 'ひと樽ラジオ',
  hello: '樽見ゲンです。',
  bye: '今日もいい具合に熟していきましょう。樽見ゲンでした。',
} as const;

export type ShowKind = 'daily' | 'ippai' | 'week';

/** 番組の種類。open は、名乗った後の一言 */
export const SHOWS: Record<ShowKind, { name: string; about: string; when: string; open: string }> = {
  daily: { name: '今日のニュース', about: '注目・海外・論文から4分ほど', when: '毎日', open: '' },
  ippai: { name: 'ゲンの一杯', about: 'お酒と発酵の話題だけで4分ほど', when: '金曜だけ', open: '「ゲンの一杯」、お酒と発酵の話をお届けします。' },
  week: { name: '週末のまとめ', about: '1週間に保存した記事を5分ほどで', when: '土日だけ', open: '「週末のまとめ」、この1週間に保存された記事を振り返ります。' },
};

/** 声にする時だけ、名前を読み間違えない書き方に直す */
export const forVoice = (text: string) => text.replaceAll('樽見', 'たるみ');
