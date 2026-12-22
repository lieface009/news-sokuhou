import { NavLink, Outlet } from 'react-router-dom';
import { BookOpen, Bookmark, Globe, Hash, Home, Settings } from 'lucide-react';
import { FeedProvider } from './FeedProvider';
import { RadioBar } from './RadioBar';
import { RadioProvider } from './RadioProvider';
import { StorySheet } from './StorySheet';

const NAV = [
  { to: '/home', icon: Home, label: 'ホーム' },
  { to: '/overseas', icon: Globe, label: '海外' },
  { to: '/terms', icon: BookOpen, label: '用語' },
  { to: '/keywords', icon: Hash, label: 'トピック' },
  { to: '/favorites', icon: Bookmark, label: '保存' },
  { to: '/settings', icon: Settings, label: '設定' },
];

export const Shell = () => (
  <FeedProvider>
    <RadioProvider>
    <nav className="nav" aria-label="メニュー">
      {NAV.map(({ to, icon: Icon, label }) => (
        <NavLink key={to} to={to}>
          <Icon size={21} aria-hidden />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
    <main className="page">
      <Outlet />
    </main>
    <RadioBar />
    <StorySheet />
    </RadioProvider>
  </FeedProvider>
);
