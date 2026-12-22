import { useState } from 'react';

const SPOT = [[50, 38], [41, 60], [59, 60]];

/**
 * 記事の絵。配信元の画像があれば使い、無ければ
 * 「どのスロットに当たったか」を円の重なりで描く（無関係な写真は出さない）
 */
export function Signal({ image, slots, seed }: { image: string | null; slots: number[]; seed: string }) {
  const [broken, setBroken] = useState(false);
  if (image && !broken) {
    return <img className="signal" src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  }
  let n = 7;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <svg className="signal" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="100" height="100" className="signal-bg" />
      {[0, 1, 2].map((i) => {
        const on = slots.includes(i);
        const r = 17 + ((n >>> (i * 5)) % 9);
        return (
          <g key={i} className={`c${i}`}>
            <circle cx={SPOT[i][0]} cy={SPOT[i][1]} r={r} className={on ? 'on' : 'off'} />
            <circle cx={SPOT[i][0]} cy={SPOT[i][1]} r={r + 7} className="off" />
          </g>
        );
      })}
    </svg>
  );
}
