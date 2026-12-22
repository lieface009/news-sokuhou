/**
 * 合言葉の、目で見て分からない違いをそろえる（全角と半角、前後や途中の空白、囲みの引用符）。
 * 大文字と小文字は区別する
 */
export const tidyPass = (s: string) =>
  s.normalize('NFKC').replace(/[\s\u200b-\u200d\u2060\ufeff]/g, '').replace(/^(["'])(.*)\1$/, '$2');

/** GeminiのAPIキーを、合言葉の欄に貼ってしまった時に気づけるようにする */
export const looksLikeKey = (s: string) => /^(AIza|AQ\.)[\w-]{20,}/.test(s.trim());
