import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API_URL } from '../api';

const TODAY = new Date().toISOString().slice(0, 10);

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', cnic: '',
    phone: '', dateOfBirth: '', password: '', confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${form.firstName} ${form.lastName}`.trim(),
          email: form.email,
          password: form.password,
          phone: form.phone,
          date_of_birth: form.dateOfBirth,
          cnic: form.cnic,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          data.error === 'Validation failed'
            ? (data.details ?? []).join(', ')
            : (data.error ?? 'Registration failed')
        );
        return;
      }
      navigate('/login');
    } catch {
      setError('Cannot reach the server. Is the backend running on port 3000?');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center py-10">
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-2xl">
        <h2 className="text-2xl font-bold mb-6 text-center text-blue-600">Create an Account</h2>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded p-2">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">First Name</label>
              <input name="firstName" value={form.firstName} onChange={update} required
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Last Name</label>
              <input name="lastName" value={form.lastName} onChange={update} required
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Email Address</label>
              <input type="email" name="email" value={form.email} onChange={update} required
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">CNIC (13 Digits)</label>
              <input name="cnic" value={form.cnic} onChange={update} required
                maxLength="13" pattern="\d{13}" title="Exactly 13 digits, no dashes"
                placeholder="1234567890123"
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          {/* NEW: required by the API/schema */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Phone</label>
              <input type="tel" name="phone" value={form.phone} onChange={update} required
                placeholder="03001234567"
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Date of Birth</label>
              <input type="date" name="dateOfBirth" value={form.dateOfBirth} onChange={update} required
                max={TODAY}
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Password</label>
              <input type="password" name="password" value={form.password} onChange={update} required
                minLength="8"
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Confirm Password</label>
              <input type="password" name="confirmPassword" value={form.confirmPassword} onChange={update} required
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <button type="submit" disabled={submitting}
            className="w-full bg-blue-600 text-white font-semibold py-2 rounded-md hover:bg-blue-700 transition mt-6 disabled:opacity-60">
            {submitting ? 'Registering…' : 'Register'}
          </button>
        </form>

        <p className="mt-4 text-sm text-center text-gray-600">
          Already have an account? <Link to="/login" className="text-blue-600 hover:underline">Login</Link>
        </p>
      </div>
    </div>
  );
}
