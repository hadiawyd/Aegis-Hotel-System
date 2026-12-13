import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatPKR, request } from '../lib/apiClient';
import Alert, { FieldError } from '../components/ui/Alert';
import { LoadingBlock, LoadingButton } from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';
import { changedFields, normalizeHotel, toForm, validateHotelForm } from './hotelForm';

// SCRUM-78 - Admin Hotel Settings page (story SCRUM-21 "Hotel Policies").
// API: GET /hotels/{hotelId}, PUT /hotels/{hotelId} (Admin, own hotel only).

const inputCls = 'w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none';

/** Same formula as the server (room + service, then tax on both), for the preview line. */
function examplePrice(service, tax) {
  const room = 3 * 1500;
  const s = Math.round(room * service) / 100;
  const t = Math.round((room + s) * tax) / 100;
  return room + s + t;
}

export default function AdminHotelSettings() {
  const { admin } = useOutletContext();
  const toast = useToast();

  const [hotel, setHotel] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await request(`/hotels/${admin.hotelId}`);
      const h = normalizeHotel(data);
      setHotel(h);
      setForm(toForm(h));
      setErrors({});
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [admin.hotelId]);

  useEffect(() => {
    load();
  }, [load]);

  const update = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined, _form: undefined }));
  };

  async function save(e) {
    e.preventDefault();
    const found = validateHotelForm(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = changedFields(form, hotel);
    if (Object.keys(body).length === 0) {
      toast.info('No changes to save.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await request(`/hotels/${admin.hotelId}`, { method: 'PUT', body });
      const h = data ? normalizeHotel(data) : { ...hotel, ...body };
      setHotel(h);
      setForm(toForm(h));
      toast.success('Hotel settings saved.');
    } catch (err) {
      if (Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setErrors({ _form: err.message });
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingBlock message="Loading hotel settings…" />;
  if (loadError) {
    return (
      <Alert type="error" action={<button onClick={load} className="font-medium underline">Try again</button>}>
        {loadError}
      </Alert>
    );
  }

  const dirty = Object.keys(changedFields(form, hotel)).length > 0;
  const svc = Number(form.serviceChargePercent);
  const tax = Number(form.taxPercent);
  const previewOk = !errors.serviceChargePercent && !errors.taxPercent && Number.isFinite(svc) && Number.isFinite(tax);

  return (
    <section className="max-w-3xl">
      <div className="mb-4">
        <h1 className="text-2xl font-bold">Hotel settings</h1>
        <p className="text-sm text-gray-500">
          Details guests see, and the rules applied to new bookings at {hotel.name || 'your hotel'}.
        </p>
      </div>

      <form onSubmit={save} noValidate className="space-y-6">
        <Alert type="error">{errors._form}</Alert>

        <fieldset className="space-y-4 rounded-lg border border-gray-200 bg-white p-5">
          <legend className="px-1 text-sm font-semibold text-gray-700">Hotel details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="mb-1 block text-sm text-gray-600">Hotel name</label>
              <input id="name" name="name" value={form.name} onChange={update} maxLength={150}
                className={inputCls} aria-invalid={!!errors.name} />
              <FieldError>{errors.name}</FieldError>
            </div>
            <div>
              <label htmlFor="location" className="mb-1 block text-sm text-gray-600">Location</label>
              <input id="location" value={hotel.location} readOnly disabled className={`${inputCls} bg-gray-50 text-gray-500`} />
              <p className="mt-1 text-xs text-gray-400">Set when the hotel was created.</p>
            </div>
            <div>
              <label htmlFor="contactNumber" className="mb-1 block text-sm text-gray-600">Contact number</label>
              <input id="contactNumber" name="contactNumber" value={form.contactNumber} onChange={update} maxLength={20}
                placeholder="02135660000" className={inputCls} aria-invalid={!!errors.contactNumber} />
              <FieldError>{errors.contactNumber}</FieldError>
            </div>
          </div>
          <div>
            <label htmlFor="description" className="mb-1 block text-sm text-gray-600">Description</label>
            <textarea id="description" name="description" rows={3} value={form.description} onChange={update}
              className={inputCls} />
            <FieldError>{errors.description}</FieldError>
          </div>
          <div>
            <label htmlFor="policies" className="mb-1 block text-sm text-gray-600">Policies shown to guests</label>
            <textarea id="policies" name="policies" rows={3} value={form.policies} onChange={update}
              placeholder="Check-in from 2 PM. No smoking in rooms." className={inputCls} />
            <FieldError>{errors.policies}</FieldError>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-lg border border-gray-200 bg-white p-5">
          <legend className="px-1 text-sm font-semibold text-gray-700">Booking rules</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="cancellationWindowHours" className="mb-1 block text-sm text-gray-600">Cancellation window (hours)</label>
              <input id="cancellationWindowHours" name="cancellationWindowHours" type="number" min="0" max="168" step="1"
                value={form.cancellationWindowHours} onChange={update} className={inputCls}
                aria-invalid={!!errors.cancellationWindowHours} />
              <FieldError>{errors.cancellationWindowHours}</FieldError>
            </div>
            <div>
              <label htmlFor="serviceChargePercent" className="mb-1 block text-sm text-gray-600">Service charge (%)</label>
              <input id="serviceChargePercent" name="serviceChargePercent" type="number" min="0" max="100" step="0.01"
                value={form.serviceChargePercent} onChange={update} className={inputCls}
                aria-invalid={!!errors.serviceChargePercent} />
              <FieldError>{errors.serviceChargePercent}</FieldError>
            </div>
            <div>
              <label htmlFor="taxPercent" className="mb-1 block text-sm text-gray-600">Tax (%)</label>
              <input id="taxPercent" name="taxPercent" type="number" min="0" max="100" step="0.01"
                value={form.taxPercent} onChange={update} className={inputCls} aria-invalid={!!errors.taxPercent} />
              <FieldError>{errors.taxPercent}</FieldError>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Guests can cancel up to {Number(form.cancellationWindowHours) || 0} hours before check-in. Tax is charged on
            the room charge plus the service charge.
            {previewOk && <> Example: 3 h at PKR 1,500/h comes to <strong>{formatPKR(examplePrice(svc, tax))}</strong>.</>}
          </p>
          <Alert type="info">
            Changes apply to new bookings and quotes only. Existing bookings keep the total they were booked at.
          </Alert>
        </fieldset>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setForm(toForm(hotel)); setErrors({}); }} disabled={!dirty || saving}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
            Discard changes
          </button>
          <LoadingButton type="submit" loading={saving} loadingText="Saving…" disabled={!dirty}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            Save settings
          </LoadingButton>
        </div>
      </form>
    </section>
  );
}
