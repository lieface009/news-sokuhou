import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './ui/Shell';
import { HomeScreen } from './screens/HomeScreen';
import { OverseasScreen } from './screens/OverseasScreen';
import { RadioScreen } from './screens/RadioScreen';
import { TermsScreen } from './screens/TermsScreen';
import { TopicsScreen } from './screens/TopicsScreen';
import { SavedScreen } from './screens/SavedScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { SettingsScreen } from './screens/SettingsScreen';

export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Shell />}>
        <Route path="/home" element={<HomeScreen />} />
        <Route path="/overseas" element={<OverseasScreen />} />
        <Route path="/radio" element={<RadioScreen />} />
        <Route path="/terms" element={<TermsScreen />} />
        <Route path="/keywords" element={<TopicsScreen />} />
        <Route path="/favorites" element={<SavedScreen />} />
        <Route path="/calendar" element={<HistoryScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Route>
    </Routes>
  </BrowserRouter>
);
