/** 3つのトピックの重なり。当てはまった円だけ色が付く */
export function Venn({ on, center }: { on: number[]; center?: number }) {
  const at = [[60, 40], [40, 74], [80, 74]];
  return (
    <svg className="venn" viewBox="0 0 120 114" aria-hidden>
      {at.map(([x, y], i) => <circle key={i} className={`c${i}${on.includes(i) ? ' on' : ''}`} cx={x} cy={y} r="36" />)}
      {center !== undefined && <text x="60" y="70" textAnchor="middle">{center}</text>}
    </svg>
  );
}
