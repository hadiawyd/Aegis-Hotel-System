import { Link } from 'react-router-dom';
import { getSessionUser, getToken } from '../../api';

export default function PublicNav() {
  const token = getToken();
  const user = getSessionUser();

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link to="/hotels" className="text-xl font-bold text-blue-600">
            Aegis
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
            <Link to="/hotels" className="hover:text-blue-600">
              Hotels
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3 text-sm">
          {token ? (
            <>
              <Link
                to={user?.role === 'Admin' ? '/admin' : '/dashboard'}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                {user?.role === 'Admin' ? 'Admin Portal' : 'Book a Room'}
              </Link>
              <Link
                to="/profile"
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Profile
              </Link>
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
