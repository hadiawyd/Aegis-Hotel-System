import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { clearToken, getSessionUser, getToken, setSessionUser } from '../api';
import { request } from '../lib/apiClient';
import Alert from './ui/Alert';
import { LoadingBlock, LoadingButton } from './ui/Spinner';
import { useToast } from './ui/Toast';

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
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const mustChangePrompt = searchParams.get('changePassword') === '1';

  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Edit Profile state (PUT /users/me)
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editError, setEditError] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password state (PUT /users/me/password)
  const [showPasswordForm, setShowPasswordForm] = useState(mustChangePrompt);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwFieldErrors, setPwFieldErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (mustChangePrompt) setShowPasswordForm(true);
  }, [mustChangePrompt]);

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
        if (!cancelled) {
          setUser(data);
          setEditName(data.name ?? '');
          setEditPhone(data.phone ?? '');
        }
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

  async function logout() {
    try {
      await request('/auth/logout', { method: 'POST' });
    } catch {
      // clear the local session no matter what
    }
    clearToken();
    navigate('/login', { replace: true });
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setEditError('');
    setEditFieldErrors({});
    setSavingProfile(true);

    try {
      const { data } = await request('/users/me', {
        method: 'PUT',
        body: {
          name: editName.trim(),
          phone: editPhone.trim(),
        },
      });
      const updated = { ...user, ...data };
      setUser(updated);
      const session = getSessionUser();
      if (session) {
        setSessionUser({ ...session, name: updated.name });
      }
      setEditing(false);
      toast.success('Profile updated.');
    } catch (err) {
      setEditError(err.message);
      setEditFieldErrors(err.fieldErrors || {});
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwFieldErrors({});

    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      setPwFieldErrors({ confirmNewPassword: 'New passwords do not match.' });
      return;
    }

    setSavingPassword(true);
    try {
      await request('/users/me/password', {
        method: 'PUT',
        keepSession: true,
        body: {
          currentPassword,
          newPassword,
        },
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowPasswordForm(false);

      const session = getSessionUser();
      if (session?.mustChangePassword) {
        setSessionUser({ ...session, mustChangePassword: false });
      }
      if (mustChangePrompt) {
        setSearchParams({}, { replace: true });
      }
      toast.success('Password changed successfully.');
    } catch (err) {
      setPwError(err.message);
      setPwFieldErrors(err.fieldErrors || {});
    } finally {
      setSavingPassword(false);
    }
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

  const hotelId = user.hotelId ?? user.hotel_id;
  const dateOfBirth = user.dateOfBirth ?? user.date_of_birth;
  const cnicNo = user.cnicNo ?? user.cnic;

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-6">
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-lg space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-blue-600">My Profile</h2>
          <button onClick={logout} className="text-sm text-gray-500 hover:text-red-600">
            Log out
          </button>
        </div>

        {mustChangePrompt && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            <strong>Action Required:</strong> Your account requires a password change before you proceed.
          </div>
        )}

        {!editing ? (
          <div>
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
              {hotelId != null && <Row label="Hotel ID" value={hotelId} />}
              <Row label="Date of Birth" value={dateOfBirth} />
              <Row label="CNIC" value={cnicNo} />
            </dl>

            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditName(user.name ?? '');
                  setEditPhone(user.phone ?? '');
                  setEditError('');
                  setEditFieldErrors({});
                  setEditing(true);
                }}
                className="rounded-md border border-gray-300 px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setPwError('');
                  setPwFieldErrors({});
                  setShowPasswordForm((v) => !v);
                }}
                className="rounded-md border border-gray-300 px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {showPasswordForm ? 'Hide Password Form' : 'Change Password'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4 border-t border-gray-100 pt-4">
            <h3 className="text-base font-semibold text-gray-800">Edit Contact Details</h3>
            <Alert type="error">{editError}</Alert>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Full Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:border-blue-500"
              />
              {editFieldErrors.name && (
                <p className="mt-1 text-xs text-red-600">{editFieldErrors.name}</p>
              )}
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Phone Number</label>
              <input
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:border-blue-500"
              />
              {editFieldErrors.phone && (
                <p className="mt-1 text-xs text-red-600">{editFieldErrors.phone}</p>
              )}
            </div>

            <div className="flex gap-3">
              <LoadingButton
                type="submit"
                loading={savingProfile}
                loadingText="Saving…"
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Save Changes
              </LoadingButton>
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={savingProfile}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {showPasswordForm && (
          <form onSubmit={handleChangePassword} className="space-y-4 border-t border-gray-200 pt-4">
            <h3 className="text-base font-semibold text-gray-800">Change Password</h3>
            <Alert type="error">{pwError}</Alert>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:border-blue-500"
              />
              {pwFieldErrors.currentPassword && (
                <p className="mt-1 text-xs text-red-600">{pwFieldErrors.currentPassword}</p>
              )}
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-gray-400">
                At least 8 characters, with 1 uppercase letter and 1 digit.
              </p>
              {pwFieldErrors.newPassword && (
                <p className="mt-1 text-xs text-red-600">{pwFieldErrors.newPassword}</p>
              )}
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Confirm New Password</label>
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:border-blue-500"
              />
              {pwFieldErrors.confirmNewPassword && (
                <p className="mt-1 text-xs text-red-600">{pwFieldErrors.confirmNewPassword}</p>
              )}
            </div>

            <div className="flex gap-3">
              <LoadingButton
                type="submit"
                loading={savingPassword}
                loadingText="Updating…"
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Update Password
              </LoadingButton>
              {!mustChangePrompt && (
                <button
                  type="button"
                  onClick={() => setShowPasswordForm(false)}
                  disabled={savingPassword}
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}

        <Link
          to={user.role === 'Admin' ? '/admin' : '/dashboard'}
          className="block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700"
        >
          {user.role === 'Admin' ? 'Go to admin dashboard' : 'Search & book rooms'}
        </Link>
      </div>
    </div>
  );
}
