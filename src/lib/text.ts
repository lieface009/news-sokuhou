/** 全角・半角、大文字・小文字の違いをなくす */
export const norm = (s: string) => s.normalize('NFKC').toLowerCase();

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

const STOP = new Set(
  ('こと もの ため よう これ それ あれ どれ ここ そこ さん たち する した して いる ある なる なっ れる られ せる から まで より ' +
    'など だけ ほど とも でも では には とは へは から ので のに けど しかし また さらに という として について による により ' +
    'できる でき ない なく まし ます です でし だっ たい られる 発表 公開 開始 記事 ニュース 続き 読む 今回 可能 最新 対応 登場 ' +
    'in of on to at by is as an or it be we the and for with from that this are was has have its new not you your will can').split(' '),
);

/** 文章を意味のありそうな単語に分ける */
export function tokenize(raw: string): string[] {
  const s = norm(raw);
  const out: string[] = [];
  const push = (w: string) => {
    if (w.length < 2 || STOP.has(w)) return;
    if (/^[\u3041-\u309f]+$/.test(w) && w.length < 4) return; // 短いひらがなは助詞などが多い
    if (/^[\d.,:%]+$/.test(w)) return;
    out.push(w);
  };
  if (segmenter) {
    for (const seg of segmenter.segment(s)) if (seg.isWordLike) push(seg.segment);
  } else {
    for (const run of s.match(/[a-z0-9]+|[\u30a0-\u30ffー]+|[\u4e00-\u9fff々]+/g) ?? []) {
      if (/^[\u4e00-\u9fff々]+$/.test(run) && run.length > 2) {
        for (let i = 0; i < run.length - 1; i++) push(run.slice(i, i + 2));
      } else push(run);
    }
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 言葉が文章に入っているか。空白で区切った言葉は全部入っている時だけ当たり。
 * 英数字は単語として見る（「AI」が「said」や「AIR」に当たらないように）
 */
export function includesWord(normText: string, word: string): boolean {
  const parts = norm(word).split(/\s+/).filter(Boolean);
  return (
    parts.length > 0 &&
    parts.every((p) => {
      const left = /^[a-z0-9]/.test(p) ? '(?<![a-z0-9])' : '';
      const right = /[a-z0-9]$/.test(p) ? '(?![a-z0-9])' : '';
      return left || right ? new RegExp(left + escapeRe(p) + right).test(normText) : normText.includes(p);
    })
  );
}

export type Vec = Map<string, number>;

/** 珍しい単語ほど重い、長さ1の単語ベクトルにする（TF-IDF） */
export function vectorize(docs: string[][]): Vec[] {
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  return docs.map((d) => {
    const v: Vec = new Map();
    for (const w of d) v.set(w, (v.get(w) ?? 0) + 1);
    let len = 0;
    for (const [w, tf] of v) {
      const x = (1 + Math.log(tf)) * Math.log(1 + docs.length / df.get(w)!);
      v.set(w, x);
      len += x * x;
    }
    len = Math.sqrt(len) || 1;
    for (const [w, x] of v) v.set(w, x / len);
    return v;
  });
}

export function cosine(a: Vec, b: Vec): number {
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [w, x] of s) dot += x * (l.get(w) ?? 0);
  return dot;
}
