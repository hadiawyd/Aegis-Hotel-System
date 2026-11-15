import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';
import Profile from './components/Profile';
import { getToken } from './api';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Logged-in users go straight to their profile, everyone else to login */}
        <Route
          path="/"
          element={<Navigate to={getToken() ? '/profile' : '/login'} replace />}
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/profile" element={<Profile />} />
      </Routes>
    </BrowserRouter>
  );
}
