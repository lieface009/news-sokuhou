import { NavLink } from 'react-router-dom';

/** 保存・用語・記録をまとめた「ライブラリ」の見出し */
export const LibraryTabs = () => (
  <header className="head stack">
    <h1>ライブラリ</h1>
    <nav className="tabs" aria-label="ライブラリの中身">
      <NavLink to="/favorites">保存</NavLink><NavLink to="/terms">用語</NavLink><NavLink to="/calendar">記録</NavLink>
    </nav>
  </header>
);
