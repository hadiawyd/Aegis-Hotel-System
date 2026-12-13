import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clearToken, getSessionUser, getToken } from '../../api';
import { request } from '../../lib/apiClient';
import { useToast } from '../ui/Toast';

// One top bar for every guest and public page, so the links stay put when you move around.
export default function PublicNav() {
  const token = getToken();
  const user = getSessionUser();
  const isAdmin = user?.role === 'Admin';
  const isGuest = token && !isAdmin;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const onReservations = pathname === '/dashboard' && search.includes('tab=reservations');
  const onBooking = pathname === '/dashboard' && !onReservations;
  const onHotels = pathname.startsWith('/hotels');

  const linkCls = (active) =>
    active ? 'text-blue-600' : 'hover:text-blue-600';

  async function handleLogout() {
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
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link to={isAdmin ? '/admin' : isGuest ? '/dashboard' : '/hotels'} className="text-xl font-bold text-blue-600">
            Aegis
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
            {!isAdmin && (
              <Link to="/hotels" className={linkCls(onHotels)}>
                Hotels
              </Link>
            )}
            {isGuest && (
              <>
                <Link to="/dashboard" className={linkCls(onBooking)}>
                  Book a Room
                </Link>
                <Link to="/dashboard?tab=reservations" className={linkCls(onReservations)}>
                  My Reservations
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3 text-sm">
          {token ? (
            <>
              {isAdmin && (
                <Link
                  to="/admin"
                  className="rounded-lg bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
                >
                  Admin Portal
                </Link>
              )}
              {isGuest && user?.name && (
                <span className="font-medium text-slate-700">{user.name}</span>
              )}
              <Link
                to="/profile"
                className="rounded-md px-2.5 py-1 font-medium text-blue-600 hover:bg-blue-50"
              >
                Profile
              </Link>
              <button
                onClick={handleLogout}
                className="rounded-md px-2.5 py-1 font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
