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
    `border-b-2 py-1 ${active ? 'border-blue-600 text-blue-600' : 'border-transparent hover:text-blue-600'}`;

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
    <header className="border-b border-slate-200 bg-white shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="flex items-center gap-6">
          <Link to={isAdmin ? '/admin' : isGuest ? '/dashboard' : '/hotels'} className="font-heading text-2xl font-extrabold tracking-tight text-blue-600">
            Aegis
          </Link>
          <nav className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[13px] font-semibold uppercase tracking-wider text-black">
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

        <div className="ml-auto flex items-center gap-3 text-[13px] uppercase tracking-wider">
          {token ? (
            <>
              {isAdmin && (
                <Link
                  to="/admin"
                  className="bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
                >
                  Admin Portal
                </Link>
              )}
              {isGuest && user?.name && (
                <span className="font-semibold normal-case tracking-normal text-black">{user.name}</span>
              )}
              {pathname !== '/profile' && (
                <Link
                  to="/profile"
                  className="border border-slate-300 px-4 py-2 font-semibold text-black hover:border-blue-600 hover:text-blue-600"
                >
                  Profile
                </Link>
              )}
              <button
                onClick={handleLogout}
                className="border border-slate-300 px-4 py-2 font-semibold uppercase tracking-wider text-black hover:border-red-500 hover:text-red-600"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="border border-slate-300 px-4 py-2 font-semibold text-black hover:border-blue-600 hover:text-blue-600"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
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
