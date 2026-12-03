import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatPKR, normalizeBooking, normalizeRoom, request } from '../lib/apiClient';
import Modal from '../components/ui/Modal';
import Alert, { FieldError } from '../components/ui/Alert';
import { LoadingBlock, LoadingButton } from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';
import Pagination from './Pagination';

// SCRUM-53 — Admin Reservations tab & override controls (story "Admin Reservations Management").
// API: GET /bookings, PUT /bookings/{id}/status, POST /bookings/{id}/cancel,
//      PUT /bookings/{id}/payment, GET /rooms?hotelId (room filter)

const STATUSES = ['Confirmed', 'CheckedIn', 'Completed', 'NoShow', 'Cancelled'];
const PAYMENT_STATUSES = ['Pending', 'Paid', 'Refunded'];
const STATUS_LABEL = { Confirmed: 'Confirmed', CheckedIn: 'Checked in', Completed: 'Completed', NoShow: 'No-show', Cancelled: 'Cancelled' };
const PAGE_SIZE = 10;

const STATUS_BADGE = {
  Confirmed: 'bg-blue-50 text-blue-700',
  CheckedIn: 'bg-indigo-50 text-indigo-700',
  Completed: 'bg-green-50 text-green-700',
  NoShow: 'bg-gray-100 text-gray-600',
  Cancelled: 'bg-red-50 text-red-700',
};
const PAYMENT_BADGE = {
  Pending: 'bg-amber-50 text-amber-700',
  Paid: 'bg-green-50 text-green-700',
  Refunded: 'bg-gray-100 text-gray-600',
};

const inputCls = 'w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none';

const Badge = ({ cls, children }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>
);

function formatSlot(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const day = s.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const t = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${t(s)}–${t(e)}`;
}

// Which override controls a booking offers (Test Plan 1.3 transition tables).
function actionsFor(b) {
  const started = new Date(b.startTime) <= new Date();
  const list = [];
  if (b.status === 'Confirmed') {
    list.push({ key: 'CheckedIn', label: 'Check in' });
    list.push({
      key: 'NoShow',
      label: 'No-show',
      disabled: !started,
      hint: started ? undefined : 'Available once the start time has passed',
    });
    list.push({ key: 'cancel', label: 'Cancel', danger: true });
  }
  if (b.status === 'CheckedIn') list.push({ key: 'Completed', label: 'Complete' });
  if (b.paymentStatus === 'Pending' && ['Confirmed', 'CheckedIn', 'Completed'].includes(b.status)) {
    list.push({ key: 'pay', label: 'Record payment' });
  }
  if (b.paymentStatus === 'Paid') list.push({ key: 'refund', label: 'Record refund' });
  return list;
}

const STATUS_CONFIRM = {
  CheckedIn: { title: 'Check in guest', text: 'Mark this guest as checked in at the front desk?', button: 'Check in' },
  Completed: { title: 'Complete stay', text: 'Mark this stay as completed (checked out)? The guest can then leave a review.', button: 'Complete' },
  NoShow: { title: 'Mark as no-show', text: 'The guest did not arrive. Mark this booking as a no-show? This cannot be undone.', button: 'Mark no-show' },
};

// yyyy-mm-dd (local) -> ISO string with offset
const dayStartIso = (d, addDays = 0) => {
  const dt = new Date(`${d}T00:00:00`);
  dt.setDate(dt.getDate() + addDays);
  return dt.toISOString();
};

export default function AdminBookings() {
  const { admin } = useOutletContext();
  const toast = useToast();

  const [filters, setFilters] = useState({ status: '', paymentStatus: '', roomId: '', from: '', to: '' });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState([]);
  const [meta, setMeta] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Dialog state: { type: 'status'|'cancel'|'payment', booking, status?, paymentStatus? }
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [dialogErrors, setDialogErrors] = useState({});

  // Room list for the filter dropdown (best effort; failure is not fatal).
  useEffect(() => {
    request('/rooms', { query: { hotelId: admin.hotelId, limit: 100 } })
      .then(({ data }) => setRooms((data ?? []).map(normalizeRoom)))
      .catch(() => setRooms([]));
  }, [admin.hotelId]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data, meta: m } = await request('/bookings', {
        query: {
          status: applied.status,
          paymentStatus: applied.paymentStatus,
          roomId: applied.roomId,
          from: applied.from ? dayStartIso(applied.from) : undefined,
          // "to" is exclusive in the API; add a day so the chosen date is included.
          to: applied.to ? dayStartIso(applied.to, 1) : undefined,
          page,
          limit: PAGE_SIZE,
        },
      });
      setBookings((data ?? []).map(normalizeBooking));
      setMeta(m);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [applied, page]);

  useEffect(() => {
    load();
  }, [load]);

  function applyFilters(e) {
    e.preventDefault();
    if (filters.from && filters.to && filters.to < filters.from) {
      toast.error('"To" date must be on or after the "From" date.');
      return;
    }
    setPage(1);
    setApplied(filters);
  }

  function clearFilters() {
    const empty = { status: '', paymentStatus: '', roomId: '', from: '', to: '' };
    setFilters(empty);
    setApplied(empty);
    setPage(1);
  }

  function openAction(booking, key) {
    setDialogErrors({});
    if (key === 'cancel') {
      setReason('');
      setDialog({ type: 'cancel', booking });
    } else if (key === 'pay' || key === 'refund') {
      setAmount('');
      setNote('');
      setDialog({ type: 'payment', booking, paymentStatus: key === 'pay' ? 'Paid' : 'Refunded' });
    } else {
      setDialog({ type: 'status', booking, status: key });
    }
  }

  // Put the updated booking into the table without refetching everything.
  // Responses may be partial (cancel returns only id + statuses), so only the
  // status fields are taken from them; everything else stays as it was.
  function replaceRow(updated, fallback) {
    const n = updated && (updated.bookingId ?? updated.booking_id) != null ? normalizeBooking(updated) : null;
    setBookings((list) =>
      list.map((b) =>
        b.bookingId !== fallback.bookingId
          ? b
          : { ...b, status: n?.status ?? fallback.status, paymentStatus: n?.paymentStatus ?? fallback.paymentStatus }
      )
    );
  }

  async function submitDialog(e) {
    e?.preventDefault();
    const { type, booking } = dialog;
    const errors = {};

    if (type === 'cancel') {
      if (!reason.trim()) errors.reason = 'A reason is required when an Admin cancels a booking.';
      else if (reason.length > 255) errors.reason = 'At most 255 characters.';
    }
    if (type === 'payment') {
      const n = Number(amount);
      if (amount === '' || Number.isNaN(n)) errors.amount = 'Enter the cash amount.';
      else if (Math.abs(n - booking.totalCost) > 0.001)
        errors.amount = `Amount must equal the booking total (${formatPKR(booking.totalCost)}).`;
      if (note.length > 255) errors.note = 'At most 255 characters.';
    }
    setDialogErrors(errors);
    if (Object.keys(errors).length) return;

    setBusy(true);
    try {
      let res;
      if (type === 'status') {
        res = await request(`/bookings/${booking.bookingId}/status`, { method: 'PUT', body: { status: dialog.status } });
        replaceRow(res.data, { ...booking, status: dialog.status });
        toast.success(`Booking #${booking.bookingId} is now ${STATUS_LABEL[dialog.status].toLowerCase()}.`);
      } else if (type === 'cancel') {
        res = await request(`/bookings/${booking.bookingId}/cancel`, { method: 'POST', body: { reason: reason.trim() } });
        replaceRow(res.data, { ...booking, status: 'Cancelled' });
        toast.success(`Booking #${booking.bookingId} cancelled. The slot is free again.`);
      } else {
        const body = { paymentStatus: dialog.paymentStatus, amount: Number(amount), ...(note.trim() && { note: note.trim() }) };
        res = await request(`/bookings/${booking.bookingId}/payment`, { method: 'PUT', body });
        replaceRow(res.data, { ...booking, paymentStatus: dialog.paymentStatus });
        toast.success(
          dialog.paymentStatus === 'Paid'
            ? `Cash payment recorded for booking #${booking.bookingId}.`
            : `Refund recorded for booking #${booking.bookingId}.`
        );
      }
      for (const w of res.warnings ?? []) toast.warning(typeof w === 'string' ? w : w.message ?? String(w));
      setDialog(null);
      // A filtered list may no longer include the row; refresh quietly.
      if (applied.status || applied.paymentStatus) load();
    } catch (err) {
      if (Object.keys(err.fieldErrors).length) setDialogErrors(err.fieldErrors);
      else setDialogErrors({ _form: err.message });
      toast.error(err.message);
      // Conflicts mean our copy is stale (e.g. someone else changed it).
      if (err.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  const hasFilters = Object.values(applied).some(Boolean);

  return (
    <section>
      <div className="mb-4">
        <h1 className="text-2xl font-bold">Reservations</h1>
        <p className="text-sm text-gray-500">All bookings for your hotel. Check guests in and out, handle no-shows, cancel, and record cash payments.</p>
      </div>

      {/* Filters */}
      <form onSubmit={applyFilters} className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6">
        <label className="text-xs text-gray-500">Status
          <select className={`${inputCls} mt-1`} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">Payment
          <select className={`${inputCls} mt-1`} value={filters.paymentStatus} onChange={(e) => setFilters({ ...filters, paymentStatus: e.target.value })}>
            <option value="">All</option>
            {PAYMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">Room
          <select className={`${inputCls} mt-1`} value={filters.roomId} onChange={(e) => setFilters({ ...filters, roomId: e.target.value })}>
            <option value="">All</option>
            {rooms.map((r) => <option key={r.roomId} value={r.roomId}>{r.roomNumber} {r.roomType}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">From
          <input type="date" className={`${inputCls} mt-1`} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </label>
        <label className="text-xs text-gray-500">To
          <input type="date" className={`${inputCls} mt-1`} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </label>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
          <button type="submit" className="flex-1 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">Apply</button>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">Clear</button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        {loading ? (
          <LoadingBlock message="Loading reservations…" />
        ) : loadError ? (
          <div className="p-6">
            <Alert type="error" action={<button onClick={load} className="font-medium underline">Try again</button>}>{loadError}</Alert>
          </div>
        ) : bookings.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium text-gray-800">No bookings {hasFilters ? 'match these filters' : 'yet'}</p>
            <p className="mt-1 text-sm text-gray-500">
              {hasFilters ? 'Try different filters.' : 'Bookings made by guests for your hotel will appear here.'}
            </p>
            {hasFilters && <button onClick={clearFilters} className="mt-4 text-sm font-medium text-blue-600 hover:underline">Clear filters</button>}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Guest</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Date &amp; time</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {bookings.map((b) => (
                    <tr key={b.bookingId} className="align-top hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium">#{b.bookingId}</td>
                      <td className="px-4 py-3">
                        <div>{b.guest.name || `Guest ${b.guest.guestId ?? ''}`}</div>
                        <div className="text-xs text-gray-500">{b.guest.phone}</div>
                      </td>
                      <td className="px-4 py-3">{b.roomNumber} <span className="text-gray-500">{b.roomType}</span></td>
                      <td className="whitespace-nowrap px-4 py-3">{formatSlot(b.startTime, b.endTime)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatPKR(b.totalCost)}</td>
                      <td className="px-4 py-3"><Badge cls={STATUS_BADGE[b.status]}>{STATUS_LABEL[b.status] ?? b.status}</Badge></td>
                      <td className="px-4 py-3"><Badge cls={PAYMENT_BADGE[b.paymentStatus]}>{b.paymentStatus}</Badge></td>
                      <td className="px-4 py-3"><RowActions booking={b} onAction={openAction} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile / tablet cards */}
            <ul className="divide-y divide-gray-100 lg:hidden">
              {bookings.map((b) => (
                <li key={b.bookingId} className="space-y-2 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">#{b.bookingId}</span>
                    <span className="font-medium">{formatPKR(b.totalCost)}</span>
                  </div>
                  <p className="text-sm">{b.guest.name} <span className="text-gray-500">{b.guest.phone}</span></p>
                  <p className="text-sm text-gray-600">{b.roomNumber} {b.roomType} · {formatSlot(b.startTime, b.endTime)}</p>
                  <div className="flex gap-2">
                    <Badge cls={STATUS_BADGE[b.status]}>{STATUS_LABEL[b.status] ?? b.status}</Badge>
                    <Badge cls={PAYMENT_BADGE[b.paymentStatus]}>{b.paymentStatus}</Badge>
                  </div>
                  <RowActions booking={b} onAction={openAction} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Pagination meta={meta} onPage={setPage} />

      {/* Status change confirmation */}
      <Modal
        open={dialog?.type === 'status'}
        busy={busy}
        maxWidth="max-w-md"
        title={dialog?.type === 'status' ? `${STATUS_CONFIRM[dialog.status].title} · #${dialog.booking.bookingId}` : ''}
        onClose={() => setDialog(null)}
        footer={
          <>
            <button onClick={() => setDialog(null)} disabled={busy} className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">Back</button>
            <LoadingButton onClick={submitDialog} loading={busy} loadingText="Updating…"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              {dialog?.type === 'status' ? STATUS_CONFIRM[dialog.status].button : ''}
            </LoadingButton>
          </>
        }
      >
        {dialog?.type === 'status' && (
          <div className="space-y-3 text-sm">
            <BookingSummary b={dialog.booking} />
            <p className="text-gray-600">{STATUS_CONFIRM[dialog.status].text}</p>
            <Alert type="error">{dialogErrors._form}</Alert>
          </div>
        )}
      </Modal>

      {/* Cancel with reason */}
      <Modal
        open={dialog?.type === 'cancel'}
        busy={busy}
        maxWidth="max-w-md"
        title={dialog?.type === 'cancel' ? `Cancel booking #${dialog.booking.bookingId}` : ''}
        onClose={() => setDialog(null)}
        footer={
          <>
            <button onClick={() => setDialog(null)} disabled={busy} className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">Keep booking</button>
            <LoadingButton type="submit" form="cancel-form" loading={busy} loadingText="Cancelling…"
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              Cancel booking
            </LoadingButton>
          </>
        }
      >
        {dialog?.type === 'cancel' && (
          <form id="cancel-form" onSubmit={submitDialog} noValidate className="space-y-3 text-sm">
            <BookingSummary b={dialog.booking} />
            <div>
              <label htmlFor="reason" className="mb-1 block text-gray-600">Reason (required)</label>
              <textarea id="reason" rows={3} maxLength={255} value={reason}
                onChange={(e) => { setReason(e.target.value); setDialogErrors({}); }}
                placeholder="Why is this booking being cancelled?" className={inputCls} aria-invalid={!!dialogErrors.reason} />
              <div className="flex justify-between">
                <FieldError>{dialogErrors.reason}</FieldError>
                <span className="ml-auto mt-1 text-xs text-gray-400">{reason.length} / 255</span>
              </div>
            </div>
            <p className="text-gray-500">
              The slot is released for other guests.
              {dialog.booking.paymentStatus === 'Paid' && ' This booking is already paid, so record the refund afterwards.'}
            </p>
            <Alert type="error">{dialogErrors._form}</Alert>
          </form>
        )}
      </Modal>

      {/* Record payment / refund */}
      <Modal
        open={dialog?.type === 'payment'}
        busy={busy}
        maxWidth="max-w-md"
        title={dialog?.type === 'payment' ? `${dialog.paymentStatus === 'Paid' ? 'Record payment' : 'Record refund'} · #${dialog.booking.bookingId}` : ''}
        onClose={() => setDialog(null)}
        footer={
          <>
            <button onClick={() => setDialog(null)} disabled={busy} className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">Cancel</button>
            <LoadingButton type="submit" form="payment-form" loading={busy} loadingText="Saving…"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              {dialog?.paymentStatus === 'Paid' ? 'Record payment' : 'Record refund'}
            </LoadingButton>
          </>
        }
      >
        {dialog?.type === 'payment' && (
          <form id="payment-form" onSubmit={submitDialog} noValidate className="space-y-3 text-sm">
            <BookingSummary b={dialog.booking} />
            <p className="text-gray-600">
              {dialog.paymentStatus === 'Paid' ? 'Cash received at the hotel.' : 'Cash returned to the guest.'} Booking total:{' '}
              <span className="font-semibold">{formatPKR(dialog.booking.totalCost)}</span>
            </p>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="amount" className="text-gray-600">Amount (PKR)</label>
                <button type="button" onClick={() => setAmount(dialog.booking.totalCost.toFixed(2))} className="text-xs text-blue-600 hover:underline">
                  Use booking total
                </button>
              </div>
              <input id="amount" type="number" step="0.01" min="0" value={amount}
                onChange={(e) => { setAmount(e.target.value); setDialogErrors({}); }}
                placeholder={dialog.booking.totalCost.toFixed(2)} className={inputCls} aria-invalid={!!dialogErrors.amount} />
              <FieldError>{dialogErrors.amount}</FieldError>
            </div>
            <div>
              <label htmlFor="note" className="mb-1 block text-gray-600">Note (optional)</label>
              <input id="note" maxLength={255} value={note} onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. receipt number" className={inputCls} />
              <FieldError>{dialogErrors.note}</FieldError>
            </div>
            <Alert type="error">{dialogErrors._form}</Alert>
          </form>
        )}
      </Modal>
    </section>
  );
}

function RowActions({ booking, onAction }) {
  const actions = actionsFor(booking);
  if (actions.length === 0) return <span className="text-xs text-gray-400">No actions</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.map((a) => (
        <button
          key={a.key}
          disabled={a.disabled}
          title={a.hint}
          onClick={() => onAction(booking, a.key)}
          className={`whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
            a.danger ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-gray-300 text-gray-700 hover:bg-gray-100'
          }`}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}

function BookingSummary({ b }) {
  return (
    <div className="rounded-md bg-gray-50 p-3 text-gray-700">
      <p className="font-medium">{b.guest.name} <span className="font-normal text-gray-500">{b.guest.phone}</span></p>
      <p>{b.roomNumber} {b.roomType} · {formatSlot(b.startTime, b.endTime)}</p>
      <p>{formatPKR(b.totalCost)} · {STATUS_LABEL[b.status]} · Payment {b.paymentStatus}</p>
    </div>
  );
}
