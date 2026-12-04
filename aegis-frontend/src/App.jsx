import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';
import Profile from './components/Profile';
<<<<<<< HEAD
import GuestDashboard from './components/guest/GuestDashboard';
import { getToken } from './api';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={<Navigate to={getToken() ? '/profile' : '/login'} replace />}
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/dashboard" element={<GuestDashboard />} />
      </Routes>
    </BrowserRouter>
=======
import AdminLayout from './admin/AdminLayout';
import AdminBookings from './admin/AdminBookings';
import AdminRooms from './admin/AdminRooms';
import { ToastProvider } from './components/ui/Toast';
import { getSessionUser, getToken } from './api';

function homeFor() {
  if (!getToken()) return '/login';
  return getSessionUser()?.role === 'Admin' ? '/admin' : '/profile';
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          {/* Admins go to the dashboard, guests to their profile, everyone else to login */}
          <Route path="/" element={<Navigate to={homeFor()} replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/profile" element={<Profile />} />

          {/* Admin dashboard (SCRUM-51, SCRUM-53) */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminBookings />} />
            <Route path="rooms" element={<AdminRooms />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
>>>>>>> origin/develop
  );
}
