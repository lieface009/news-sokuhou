import { NavLink, Outlet } from 'react-router-dom';
import { Bookmark, CalendarDays, Hash, Home, Settings } from 'lucide-react';
import { FeedProvider } from './FeedProvider';
import { StorySheet } from './StorySheet';

const NAV = [
  { to: '/home', icon: Home, label: 'ホーム' },
  { to: '/keywords', icon: Hash, label: 'トピック' },
  { to: '/favorites', icon: Bookmark, label: '保存' },
  { to: '/calendar', icon: CalendarDays, label: '記録' },
  { to: '/settings', icon: Settings, label: '設定' },
];

export const Shell = () => (
  <FeedProvider>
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
    <StorySheet />
  </FeedProvider>
);
