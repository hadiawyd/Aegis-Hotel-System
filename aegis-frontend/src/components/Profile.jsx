import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearToken, getToken } from '../api';
import { request } from '../lib/apiClient';
import { LoadingBlock } from './ui/Spinner';

function Row({ label, value }) {
  return (
    <div className="flex justify-between border-b border-gray-100 py-2">
      <dt className="text-gray-500">{label}</dt>
      <dd className="text-gray-800 font-medium">{value ?? '—'}</dd>
    </div>
  );
}

export default function Profile() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const { data } = await request('/users/me');
        if (!cancelled) setUser(data);
      } catch (err) {
        if (cancelled) return;
        if (err.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  function logout() {
    clearToken();
    navigate('/login', { replace: true });
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <LoadingBlock message="Loading your profile…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-lg">
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded p-2 mb-4">
            {error}
          </p>
          <button
            onClick={logout}
            className="w-full bg-blue-600 text-white font-semibold py-2 rounded-md hover:bg-blue-700 transition"
          >
            Back to login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-6">
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-lg">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-blue-600">My Profile</h2>
          <button onClick={logout} className="text-sm text-gray-500 hover:text-red-600">
            Log out
          </button>
        </div>

        <dl className="text-sm">
          <Row label="Name" value={user.name} />
          <Row label="Email" value={user.email} />
          <Row label="Phone" value={user.phone} />
          <Row
            label="Role"
            value={
              <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-blue-700">
                {user.role}
              </span>
            }
          />
          <Row label="Hotel ID" value={user.hotel_id} />
          <Row label="Date of Birth" value={user.date_of_birth} />
          <Row label="CNIC" value={user.cnic} />
        </dl>

        <Link
          to={user.role === 'Admin' ? '/admin' : '/dashboard'}
          className="mt-6 block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700"
        >
          {user.role === 'Admin' ? 'Go to admin dashboard' : 'Search & book rooms'}
        </Link>
      </div>
    </div>
  );
}
