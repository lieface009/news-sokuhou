import { useState } from 'react';

/** 配信元の画像。読み込めない時は何も出さず、文字に場所をゆずる */
export function Thumb({ src, className }: { src: string | null; className: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}
