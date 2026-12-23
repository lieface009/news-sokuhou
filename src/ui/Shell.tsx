import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Globe, House, LibraryBig, Settings } from 'lucide-react';
import { FeedProvider } from './FeedProvider';
import { Gen } from './Gen';
import { RadioMini } from './RadioMini';
import { RadioProvider } from './RadioProvider';
import { StorySheet } from './StorySheet';

const LIBRARY = ['/favorites', '/terms', '/calendar'];

function Nav() {
  const { pathname } = useLocation();
  return (
    <nav className="nav" aria-label="メニュー">
      <NavLink to="/home"><House size={22} aria-hidden /><span>ホーム</span></NavLink>
      <NavLink to="/overseas"><Globe size={22} aria-hidden /><span>海外</span></NavLink>
      <NavLink to="/radio" className="nav-gen"><Gen size={54} /><span>ラジオ</span></NavLink>
      <NavLink to="/favorites" className={LIBRARY.includes(pathname) ? 'active' : ''} aria-current={LIBRARY.includes(pathname) ? 'page' : undefined}>
        <LibraryBig size={22} aria-hidden /><span>ライブラリ</span>
      </NavLink>
      <NavLink to="/settings"><Settings size={22} aria-hidden /><span>設定</span></NavLink>
    </nav>
  );
}

export const Shell = () => (
  <FeedProvider>
    <RadioProvider>
      <Nav />
      <main className="page"><Outlet /></main>
      <RadioMini />
      <StorySheet />
    </RadioProvider>
  </FeedProvider>
);
