import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { clearToken, getSessionUser, getToken, setSessionUser } from '../api';
import { request } from '../lib/apiClient';
import { LoadingBlock } from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';

const links = [
  { to: '/admin', label: 'Reservations', end: true },
  { to: '/admin/rooms', label: 'Rooms' },
  { to: '/admin/amenities', label: 'Amenities' },
  { to: '/admin/reviews', label: 'Reviews' },
  { to: '/admin/hotel', label: 'Hotel settings' },
];

/**
 * Shell for every admin screen: checks the session is an Admin with a hotel,
 * then renders the admin nav and the active tab. Child routes get the admin
 * via useOutletContext().
 */
export default function AdminLayout() {
  const navigate = useNavigate();
  const toast = useToast();
  const [admin, setAdmin] = useState(() => getSessionUser());
  const [loading, setLoading] = useState(() => !getSessionUser()?.hotelId);
  const token = getToken();
  const [hotelName, setHotelName] = useState('');

  // Show the hotel's name in the bar instead of its number. Not critical if it fails.
  useEffect(() => {
    if (!token || !admin?.hotelId) return;
    let cancelled = false;
    request(`/hotels/${admin.hotelId}`)
      .then(({ data }) => {
        if (!cancelled) setHotelName(data?.name ?? '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, admin?.hotelId]);

  // Older sessions might not have the user saved, so fetch it once.
  useEffect(() => {
    if (!token || admin?.hotelId) return;
    let cancelled = false;
    request('/users/me')
      .then(({ data }) => {
        const u = {
          userId: data.userId ?? data.user_id,
          name: data.name,
          role: data.role,
          hotelId: data.hotelId ?? data.hotel_id,
        };
        setSessionUser(u);
        if (!cancelled) setAdmin(u);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.message);
        if (err.status === 401) navigate('/login', { replace: true });
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token, admin?.hotelId, navigate, toast]);

  if (!token) return <Navigate to="/login" replace />;
  if (loading) return <LoadingBlock message="Loading your hotel…" />;

  if (admin?.role !== 'Admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-100 p-6">
        <div className="max-w-md rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-gray-900">Admins only</h1>
          <p className="mt-2 text-sm text-gray-600">This area is for hotel admins. You are signed in as a guest.</p>
          <Link to="/profile" className="mt-4 inline-block text-sm text-blue-600 hover:underline">Go to my profile</Link>
        </div>
      </div>
    );
  }

  async function logout() {
    try {
      await request('/auth/logout', { method: 'POST' });
    } catch {
      // token gets cleared locally either way
    }
    clearToken();
    toast.info('You have been logged out.');
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="text-xl font-bold text-blue-600">Aegis</span>
            <nav className="flex flex-wrap gap-1">
              {links.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `rounded-md px-3 py-1.5 text-sm font-medium ${
                      isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                    }`
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-gray-600">
              {admin.name ?? 'Admin'}{' '}
              <span className="text-gray-400">· {hotelName || `Hotel #${admin.hotelId}`}</span>
            </span>
            <Link to="/profile" className="rounded-md px-2.5 py-1 font-medium text-blue-600 hover:bg-blue-50">
              Profile
            </Link>
            <button
              onClick={logout}
              className="rounded-md px-2.5 py-1 font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              Logout
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet context={{ admin }} />
      </main>
    </div>
  );
}
