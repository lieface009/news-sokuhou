/** 樽見ゲン。樽のふたを背にした、ねじり鉢巻とヘッドホンのおじさん（このアプリのための絵） */
export function Gen({ size = 72, talking = false }: { size?: number; talking?: boolean }) {
  return (
    <svg className={`gen${talking ? ' talking' : ''}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <clipPath id="gen-lid"><circle cx="60" cy="60" r="53" /></clipPath>
      </defs>
      {/* 樽のふた */}
      <circle cx="60" cy="60" r="59" fill="#6a4320" />
      <circle cx="60" cy="60" r="53" fill="#d9983f" />
      <g clipPath="url(#gen-lid)">
        <path d="M7 0h15v120H7zM43 0h17v120H43zM79 0h15v120H79z" fill="#cc8a33" />
        <path d="M22 0v120M43 0v120M60 0v120M79 0v120M94 0v120" stroke="#a96c25" strokeWidth="1.4" />
        {/* 半纏 */}
        <path d="M16 124c2-23 17-32 34-34h20c17 2 32 11 34 34z" fill="#27447c" />
        <path d="M48 90l12 20 12-20 5 1-13 33h-8L43 91z" fill="#f3ead9" />
        <path d="M43 91l5-1 12 20-3 14h-6zM77 91l-5-1-12 20 3 14h6z" fill="#16294f" />
        <path d="M51 78h18v14c-4 7-14 7-18 0z" fill="#dba274" />
      </g>
      {/* 顔 */}
      <ellipse cx="60" cy="60" rx="25" ry="27" fill="#f2be91" />
      <path d="M35 52c-2-22 12-31 25-31s27 9 25 31c-3-6-5-8-8-9H43c-3 1-5 3-8 9z" fill="#4a4a55" />
      <path d="M35 56c0 8 1 13 3 17l3-3-2-15zM85 56c0 8-1 13-3 17l-3-3 2-15z" fill="#6c6c78" />
      {/* ねじり鉢巻 */}
      <path d="M34 45c8-6 44-6 52 0l-1 7c-9-5-41-5-50 0z" fill="#fbf7ee" />
      <path d="M41 42l5 7M51 40l4 7M62 40l3 7M73 41l2 7" stroke="#d8cdb6" strokeWidth="2" strokeLinecap="round" />
      <path d="M82 43l11-7 1 8-9 3zM84 48l11 4-6 6-7-6z" fill="#fbf7ee" />
      {/* 眉と目と頬 */}
      <path d="M42 57c3-4 9-4 12-1M66 56c3-3 9-3 12 1" stroke="#3b3b45" strokeWidth="3.6" strokeLinecap="round" fill="none" />
      <path d="M44 65c2-3 7-3 9 0M67 65c2-3 7-3 9 0" stroke="#33262a" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="43" cy="72" r="4.6" fill="#ec8f74" opacity=".65" />
      <circle cx="77" cy="72" r="4.6" fill="#ec8f74" opacity=".65" />
      <path d="M56 69c1 5 7 5 8 0" stroke="#d1935f" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {/* 口 */}
      <path className="gen-open" d="M50 77c6 3 14 3 20 0 0 9-5 13-10 13s-10-4-10-13z" fill="#7c2b2b" />
      <path className="gen-shut" d="M50 78c6 6 14 6 20 0" stroke="#7c2b2b" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      {/* ヘッドホンとマイク */}
      <path d="M33 60C30 24 90 24 87 60" stroke="#23262f" strokeWidth="5" fill="none" />
      <rect x="27" y="54" width="11" height="20" rx="5.5" fill="#e9574f" />
      <rect x="82" y="54" width="11" height="20" rx="5.5" fill="#e9574f" />
      <path d="M33 73c1 11 7 15 14 15" stroke="#23262f" strokeWidth="2.6" fill="none" />
      <circle cx="49" cy="88" r="3.4" fill="#23262f" />
    </svg>
  );
}
