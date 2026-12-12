import { useCallback, useEffect, useState } from 'react';
import { request } from '../lib/apiClient';
import Alert from '../components/ui/Alert';
import { LoadingBlock } from '../components/ui/Spinner';
import Pagination from './Pagination';

// SCRUM-79 — Admin Reviews page (story SCRUM-24 "Admin Review Dashboard").
// API: GET /reviews?page&limit[&rating] — Admin only; the server limits it to the Admin's own hotel.
// The rating filter needs `rating` support on GET /reviews (SCRUM-71). Without it the server
// ignores the parameter, so the page says so when a filtered result contains other ratings.

const PAGE_SIZE = 10;
const RATINGS = [5, 4, 3, 2, 1];

const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined);

function normalizeReview(r) {
  return {
    reviewId: pick(r, 'reviewId', 'review_id'),
    bookingId: pick(r, 'bookingId', 'booking_id'),
    rating: Number(pick(r, 'rating') ?? 0),
    comment: pick(r, 'comment') ?? '',
    guestName: pick(r, 'guestName', 'guest_name') ?? pick(r.guest, 'name') ?? '',
    roomNumber: pick(r, 'roomNumber', 'room_number') ?? '',
    createdAt: pick(r, 'createdAt', 'created_at'),
  };
}

function Stars({ value }) {
  return (
    <span aria-label={`${value} out of 5 stars`} className="whitespace-nowrap text-base tracking-tight">
      <span className="text-amber-500">{'★'.repeat(value)}</span>
      <span className="text-gray-300">{'★'.repeat(Math.max(0, 5 - value))}</span>
    </span>
  );
}

const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

export default function AdminReviews() {
  const [rating, setRating] = useState('');
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data, meta: m } = await request('/reviews', { query: { page, limit: PAGE_SIZE, rating } });
      setReviews((data ?? []).map(normalizeReview));
      setMeta(m);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, rating]);

  useEffect(() => {
    load();
  }, [load]);

  function chooseRating(value) {
    setRating(value);
    setPage(1);
  }

  const filterIgnored = rating !== '' && reviews.some((r) => r.rating !== Number(rating));

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reviews</h1>
          <p className="text-sm text-gray-500">What guests said after their stays, newest first.</p>
        </div>
        <label className="text-xs text-gray-500">
          Rating
          <select
            value={rating}
            onChange={(e) => chooseRating(e.target.value)}
            className="mt-1 block w-40 rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none"
          >
            <option value="">All ratings</option>
            {RATINGS.map((n) => (
              <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>
            ))}
          </select>
        </label>
      </div>

      {filterIgnored && (
        <div className="mb-4">
          <Alert type="warning">
            The server doesn't support filtering by rating yet, so all ratings are shown.
          </Alert>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        {loading ? (
          <LoadingBlock message="Loading reviews…" />
        ) : loadError ? (
          <div className="p-6">
            <Alert type="error" action={<button onClick={load} className="font-medium underline">Try again</button>}>
              {loadError}
            </Alert>
          </div>
        ) : reviews.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium text-gray-800">
              {rating ? `No ${rating}-star reviews` : 'No reviews yet'}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {rating ? 'Try another rating.' : 'Guests can review a stay once you mark it completed.'}
            </p>
            {rating && (
              <button onClick={() => chooseRating('')} className="mt-4 text-sm font-medium text-blue-600 hover:underline">
                Show all ratings
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {reviews.map((r) => (
              <li key={r.reviewId ?? r.bookingId} className="p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Stars value={r.rating} />
                  <span className="font-medium text-gray-900">{r.guestName || 'Guest'}</span>
                  <span className="text-sm text-gray-500">
                    Booking #{r.bookingId}{r.roomNumber ? ` · Room ${r.roomNumber}` : ''} · {formatDate(r.createdAt)}
                  </span>
                </div>
                <p className={`mt-1 text-sm ${r.comment ? 'text-gray-700' : 'italic text-gray-400'}`}>
                  {r.comment || 'No comment left.'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Pagination meta={meta} onPage={setPage} />
    </section>
  );
}
