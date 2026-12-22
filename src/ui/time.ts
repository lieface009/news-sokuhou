const hm = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit' });
const full = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const md = new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric' });

export const dayOnly = (t: number) => new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }).format(t);
export const clock = (t: number) => hm.format(t);
export const fullTime = (t: number | null) => (t == null ? '公開時刻は不明' : full.format(t));

export function ago(t: number | null, now: number): string {
  if (t == null) return '時刻不明';
  const m = Math.floor((now - t) / 60e3);
  if (m < 1) return 'たった今';
  if (m < 60) return `${m}分前`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}時間前`;
  return m < 7 * 1440 ? `${Math.floor(m / 1440)}日前` : md.format(t);
}
