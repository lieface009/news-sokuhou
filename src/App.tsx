import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './ui/Shell';
import { HomeScreen } from './screens/HomeScreen';
import { TopicsScreen } from './screens/TopicsScreen';
import { SavedScreen } from './screens/SavedScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { SettingsScreen } from './screens/SettingsScreen';

export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Shell />}>
        <Route path="/home" element={<HomeScreen />} />
        <Route path="/keywords" element={<TopicsScreen />} />
        <Route path="/favorites" element={<SavedScreen />} />
        <Route path="/calendar" element={<HistoryScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Route>
    </Routes>
  </BrowserRouter>
);
