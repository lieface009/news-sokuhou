/** 樽見ゲン。樽のふたを背にした、銀髪と整えたひげの語り手（このアプリのための絵） */
export function Gen({ size = 72, talking = false }: { size?: number; talking?: boolean }) {
  return (
    <svg className={`gen${talking ? ' talking' : ''}`} width={size} height={size} viewBox="0 0 240 240" aria-hidden>
      <defs>
      <clipPath id="gen-face"><path d="M77 92c-2 28 2 48 12 64 9 16 19 26 31 26s22-10 31-26c10-16 14-36 12-64-2-25-18-38-43-38S79 67 77 92z" /></clipPath>
      <clipPath id="gen-lid"><circle cx="120" cy="120" r="108" /></clipPath>
      <linearGradient id="gen-hair" x1="0" y1="0" x2="1" y2=".9"><stop offset="0" stopColor="#eef0f4" /><stop offset="1" stopColor="#9aa0ae" /></linearGradient>
      </defs>
      {/* ウイスキー樽のふた */}
      <circle cx="120" cy="120" r="119" fill="#d0913f" />
      <circle cx="120" cy="120" r="109" fill="#5a3319" />
      <g clipPath="url(#gen-lid)">
      <path d="M12 0h34v240H12zM84 0h36v240H84zM158 0h32v240h-32z" fill="#663c20" />
      <path d="M46 0v240M84 0v240M120 0v240M158 0v240M190 0v240" stroke="#40230f" strokeWidth="2" />
      <g transform="translate(2.4 -13) scale(.98)">
      {/* ヘッドホンのバンド（髪の後ろ） */}
      <path d="M70 116C54-4 186-4 170 116" stroke="#10131a" strokeWidth="9" fill="none" />
      {/* 紺のジャケットと、襟を開けた白いシャツ */}
      <path d="M-8 280c0-54 24-70 54-79l44-14h60l44 14c30 9 54 25 54 79z" fill="#232c40" />
      <path d="M96 162h48v28l-24 44-24-44z" fill="#d9a176" />
      <path d="M96 170c14 16 34 16 48 0v14c-12 12-36 12-48 0z" fill="#b67c54" />
      <path d="M93 180l-13 14 26 72h28l26-72-13-14-27 54z" fill="#fbfaf6" />
      <path d="M93 180l-13 14 13 26 16-10zM147 180l13 14-13 26-16-10z" fill="#ffffff" />
      <path d="M93 220l16-10-3-6M147 220l-16-10 3-6" stroke="#cfd2da" strokeWidth="2" fill="none" />
      <path d="M79 190l-25 13 1 21 14 2-7 9 44 42 9-7zM161 190l25 13-1 21-14 2 7 9-44 42-9-7z" fill="#465679" />
      <path d="M55 224l14 2-7 9M185 224l-14 2 7 9" stroke="#1a2131" strokeWidth="2.4" fill="none" />
      <path d="M187 247l16-7 5 9-20 5z" fill="#f2b04c" />
      <path d="M77 92c-2 28 2 48 12 64 9 16 19 26 31 26s22-10 31-26c10-16 14-36 12-64-2-25-18-38-43-38S79 67 77 92z" fill="#efbf96" />
      {/* 頬の影と、短く整えたひげ */}
      <g clipPath="url(#gen-face)">
      <path d="M75 124c4 13 10 21 18 27-3 5-7 7-11 7-4-10-6-20-7-34zM165 124c-4 13-10 21-18 27 3 5 7 7 11 7 4-10 6-20 7-34z" fill="#d99e72" opacity=".55" />
      <path d="M70 100v90h100v-90l-10 22c-3 15-7 27-14 34-3 4-7 6-12 7-4-3-24-3-28 0-5-1-9-3-12-7-7-7-11-19-14-34z" fill="#767c8a" />
      </g>
      <path d="M100 147c5-9 15-12 20-8 5-4 15-1 20 8-7-3-13-4-20-3-7-1-13 0-20 3z" fill="#767c8a" />
      {/* 後ろへ流した銀髪 */}
      <path d="M72 112c-9-32-4-62 24-75 24-11 56-5 67 17 8 15 8 38 4 58l-6-2c1-16-2-27-9-36-18 4-34 1-48-8-14 8-24 22-26 44z" fill="url(#gen-hair)" />
      <path d="M104 66c-2-12 6-22 22-26M112 70c2-12 14-21 34-20M124 73c6-9 18-13 33-10M94 60c-9 6-15 17-17 30" stroke="#8a90a0" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      <path d="M103 66c-9 8-10 17-5 25" stroke="#d5d9e1" strokeWidth="3.6" strokeLinecap="round" fill="none" />
      {/* 眉・目・鼻 */}
      <path d="M84 104c7-8 17-9 27-3l-1 5c-9-4-17-4-25 1zM156 104c-7-8-17-9-27-3l1 5c9-4 17-4 25 1z" fill="#454a56" />
      <path d="M89 117c6-5 15-4 20 1-6 3-15 3-20-1zM151 117c-6-5-15-4-20 1 6 3 15 3 20-1z" fill="#fff" />
      <path d="M95.500 114.500h9c0 4-1.500 6-4.500 6s-4.500-2-4.500-6zM135.500 114.500h9c0 4-1.500 6-4.500 6s-4.500-2-4.500-6z" fill="#2e1f19" />
      <path d="M85 118c6-7 17-8 25 0M155 118c-6-7-17-8-25 0" stroke="#2e1f19" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M121 112c2 9 6 14 4 19-3 3-8 3-11 0" stroke="#c0855c" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      <g className="gen-open">
      <path d="M103 150c10 3 24 3 35-1 0 13-7 19-17 19s-17-6-18-18z" fill="#6d2326" />
      <path d="M105 151c10 2 21 2 31-1l-1 6c-9 2-20 2-29 0z" fill="#fff" />
      </g>
      <path className="gen-shut" d="M104 151c11 6 25 5 35-4" stroke="#6d3a30" strokeWidth="3.6" strokeLinecap="round" fill="none" />
      {/* ヘッドホンとマイク */}
      <rect x="54" y="94" width="23" height="46" rx="10" fill="#10131a" /><rect x="163" y="94" width="23" height="46" rx="10" fill="#10131a" />
      <path d="M60 106v22M180 106v22" stroke="#f2b04c" strokeWidth="4.500" strokeLinecap="round" />
      <path d="M66 139c1 22 10 33 27 34" stroke="#10131a" strokeWidth="4" fill="none" /><circle cx="96" cy="173" r="6" fill="#10131a" />
      </g>
      </g>
    </svg>
  );
}
