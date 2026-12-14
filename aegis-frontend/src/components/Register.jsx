import authBg from '../assets/banner-hotels.png';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { request } from '../lib/apiClient';
import Alert from './ui/Alert';
import { LoadingButton } from './ui/Spinner';
import { useToast } from './ui/Toast';

const TODAY = new Date().toISOString().slice(0, 10);

export default function Register() {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    cnicNo: '',
    phone: '',
    dateOfBirth: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const update = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: 'Passwords do not match.' });
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await request('/auth/register', {
        method: 'POST',
        body: {
          name: `${form.firstName} ${form.lastName}`.trim(),
          email: form.email,
          password: form.password,
          phone: form.phone,
          dateOfBirth: form.dateOfBirth,
          cnicNo: form.cnicNo,
        },
      });
      toast.success('Account created! You can log in now.');
      navigate('/login');
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.fieldErrors || {});
      toast.error(`Registration failed: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="relative min-h-screen flex items-center justify-center bg-cover py-10 px-4"
      style={{ backgroundImage: `url(${authBg})`, backgroundPosition: 'center 30%' }}
    >
      {/* green tint so the card stands out from the photo */}
      <div className="absolute inset-0 bg-blue-900/70" />
      <div className="relative bg-white p-8 border-t-4 border-blue-600 shadow-2xl w-full max-w-2xl">
        <h2 className="text-2xl font-extrabold uppercase tracking-wide mb-6 text-center text-black">Create an Account</h2>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <Alert type="error">{error}</Alert>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">First Name</label>
              <input
                name="firstName"
                value={form.firstName}
                onChange={update}
                required
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Last Name</label>
              <input
                name="lastName"
                value={form.lastName}
                onChange={update}
                required
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Email Address</label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={update}
                required
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">CNIC (13 Digits)</label>
              <input
                name="cnicNo"
                value={form.cnicNo}
                onChange={update}
                required
                maxLength="13"
                pattern="\d{13}"
                title="Exactly 13 digits, no dashes"
                placeholder="1234567890123"
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-gray-400">13 digits without dashes.</p>
              {(fieldErrors.cnicNo || fieldErrors.cnic) && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.cnicNo || fieldErrors.cnic}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Phone</label>
              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={update}
                required
                placeholder="03001234567"
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              {fieldErrors.phone && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Date of Birth</label>
              <input
                type="date"
                name="dateOfBirth"
                value={form.dateOfBirth}
                onChange={update}
                required
                max={TODAY}
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-gray-400">You must be at least 18 years old.</p>
              {(fieldErrors.dateOfBirth || fieldErrors.date_of_birth) && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.dateOfBirth || fieldErrors.date_of_birth}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Password</label>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={update}
                required
                minLength="8"
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-gray-400">
                Min 8 characters, at least 1 uppercase letter and 1 digit.
              </p>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">Confirm Password</label>
              <input
                type="password"
                name="confirmPassword"
                value={form.confirmPassword}
                onChange={update}
                required
                className="w-full h-11 border border-gray-300 px-3 focus:outline-none focus:border-blue-500"
              />
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.confirmPassword}</p>
              )}
            </div>
          </div>

          <LoadingButton
            type="submit"
            loading={submitting}
            loadingText="Creating account…"
            className="w-full bg-blue-600 text-white font-semibold uppercase tracking-wider h-11 hover:bg-blue-700 transition mt-6"
          >
            Register
          </LoadingButton>
        </form>

        <p className="mt-4 text-sm text-center text-gray-600">
          Already have an account? <Link to="/login" className="text-blue-600 hover:underline">Login</Link>
        </p>
        <div className="mt-4 flex justify-center gap-4 border-t border-gray-100 pt-3 text-xs text-blue-600">
          <Link to="/hotels" className="hover:underline">Browse Hotels &amp; Rooms</Link>
        </div>
      </div>
    </div>
  );
}
