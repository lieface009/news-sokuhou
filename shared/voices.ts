/** ラジオの声。どれも Gemini の音声に初めから入っているもの */
export const VOICES = [
  { id: 'Sadachbia', name: '元気', note: 'はつらつ' },
  { id: 'Achird', name: '気さく', note: '親しみやすい' },
  { id: 'Algenib', name: '渋め', note: '少しかすれた声' },
  { id: 'Puck', name: '軽快', note: 'テンポがいい' },
] as const;

export type VoiceId = (typeof VOICES)[number]['id'];
export const isVoice = (v: unknown): v is VoiceId => VOICES.some((x) => x.id === v);
