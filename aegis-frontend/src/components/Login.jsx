import authBg from '../assets/banner-booking.png';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { setSessionUser, setToken } from '../api';
import { request } from '../lib/apiClient';
import Alert from './ui/Alert';
import { LoadingButton } from './ui/Spinner';
import { useToast } from './ui/Toast';

export default function Login() {
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0); // 429 countdown
  const errorToast = useRef(null);

  useEffect(() => {
    if (waitSeconds <= 0) return undefined;
    const id = setTimeout(() => setWaitSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [waitSeconds]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const { data } = await request('/auth/login', { method: 'POST', body: { email, password } });

      const u = data.user ?? data;
      const mustChangePassword = Boolean(
        u.mustChangePassword ?? u.must_change_password ?? data.mustChangePassword
      );
      const user = {
        userId: u.userId ?? u.user_id,
        name: u.name,
        role: u.role,
        hotelId: u.hotelId ?? u.hotel_id ?? null,
        mustChangePassword,
      };
      setToken(data.token);
      setSessionUser(user);

      if (errorToast.current) toast.dismiss(errorToast.current);

      if (mustChangePassword) {
        toast.info('Please change your temporary password before continuing.');
        navigate('/profile?changePassword=1', { replace: true });
        return;
      }

      toast.success(`Welcome back${user.name ? `, ${user.name}` : ''}!`);
      navigate(user.role === 'Admin' ? '/admin' : '/dashboard');
    } catch (err) {
      if (err.status === 429) {
        setWaitSeconds(err.retryAfter || 60);
        setError('Too many login attempts.');
      } else if (err.status === 401) {
        setError('Invalid email or password.');
      } else {
        setError(err.message);
      }
      if (errorToast.current) toast.dismiss(errorToast.current);
      errorToast.current = toast.error(
        err.status === 401 ? 'Login failed: invalid email or password.' : err.message
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="relative min-h-screen flex items-center justify-center bg-cover p-4"
      style={{ backgroundImage: `url(${authBg})`, backgroundPosition: 'center' }}
    >
      {/* green tint so the card stands out from the photo */}
      <div className="absolute inset-0 bg-blue-900/70" />
      <div className="relative bg-white p-8 border-t-4 border-blue-600 shadow-2xl w-full max-w-md">
        <h2 className="text-2xl font-extrabold uppercase tracking-wide mb-6 text-center text-black">Aegis</h2>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <Alert type="error">
            {error && (
              <>
                {error}
                {waitSeconds > 0 && ` Please wait ${waitSeconds} seconds before trying again.`}
              </>
            )}
          </Alert>

          <div>
            <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Email Address</label>
            <input
              id="email"
              type="email"
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={submitting}
              placeholder="Enter your email"
              className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500 disabled:bg-gray-50"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Password</label>
            <input
              id="password"
              type="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={submitting}
              placeholder="Enter your password"
              className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500 disabled:bg-gray-50"
            />
          </div>

          <LoadingButton
            type="submit"
            loading={submitting}
            loadingText="Logging in…"
            disabled={waitSeconds > 0}
            className="w-full bg-blue-600 text-white font-semibold uppercase tracking-wider h-11 hover:bg-blue-700 transition"
          >
            Login
          </LoadingButton>
        </form>

        <p className="mt-4 text-sm text-center text-gray-600">
          Need an account?{' '}
          <Link to="/register" className="text-blue-600 hover:underline">
            Register
          </Link>
        </p>
        <div className="mt-4 flex justify-center gap-4 border-t border-gray-100 pt-3 text-xs text-blue-600">
          <Link to="/hotels" className="hover:underline">Browse Hotels &amp; Rooms</Link>
        </div>
        <p className="mt-2 text-xs text-center text-gray-400">Admins: use the credentials provided by your hotel.</p>
      </div>
    </div>
  );
}
