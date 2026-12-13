import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request, normalizeRoom, formatPKR } from '../../lib/apiClient';
import PublicNav from './PublicNav';

export default function HotelDetailsPage() {
  const { hotelId } = useParams();
  const [hotel, setHotel] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [reviewsData, setReviewsData] = useState({ averageRating: null, totalReviews: 0, reviews: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([
      request(`/hotels/${hotelId}`),
      request(`/hotels/${hotelId}/reviews`).catch(() => ({ data: [] })),
      request('/rooms', { query: { hotelId, limit: 50 } }).catch(() => ({ data: [] })),
    ])
      .then(([hotelRes, reviewsRes, roomsRes]) => {
        if (cancelled) return;
        setHotel(hotelRes.data);

        const rawRev = reviewsRes.data;
        const revList = Array.isArray(rawRev) ? rawRev : rawRev?.reviews ?? [];
        const avg =
          rawRev?.averageRating ??
          rawRev?.average_rating ??
          (revList.length
            ? (revList.reduce((s, r) => s + Number(r.rating || 0), 0) / revList.length).toFixed(1)
            : null);
        setReviewsData({
          averageRating: avg,
          totalReviews: rawRev?.totalReviews ?? rawRev?.total_reviews ?? revList.length,
          reviews: revList,
        });

        const roomList = Array.isArray(roomsRes.data) ? roomsRes.data : roomsRes.data?.rooms ?? [];
        setRooms(roomList.map(normalizeRoom));
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to load hotel details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hotelId]);

  const amenities = hotel?.amenities ?? [];
  const cancelWindow = hotel?.cancellationWindowHours ?? hotel?.cancellation_window_hours;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <PublicNav />

      <main className="mx-auto max-w-6xl px-4 py-8 space-y-8">
        <Link to="/hotels" className="inline-block text-sm text-blue-600 hover:underline">
          ← Back to Hotels
        </Link>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading hotel details...</p>
        ) : (
          hotel && (
            <>
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900">{hotel.name}</h1>
                    <p className="mt-1 text-sm text-slate-500">
                      {[hotel.address, hotel.city].filter(Boolean).join(', ')}
                      {hotel.phone ? ` · ${hotel.phone}` : ''}
                    </p>
                  </div>
                  <Link
                    to="/dashboard"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Book a Room
                  </Link>
                </div>

                {hotel.description && (
                  <p className="mt-4 text-sm text-slate-700">{hotel.description}</p>
                )}

                <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Cancellation Window
                    </h3>
                    <p className="mt-1 text-sm text-slate-800">
                      {hotel.cancellationPolicy ??
                        hotel.cancellation_policy ??
                        (cancelWindow != null
                          ? `Free cancellation up to ${cancelWindow} hours before check-in.`
                          : 'Standard cancellation policy applies.')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Policies
                    </h3>
                    <p className="mt-1 text-sm text-slate-800">
                      {hotel.policies ?? 'Valid ID required at check-in. Cash payment accepted at front desk.'}
                    </p>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Amenities</h2>
                {amenities.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No amenities listed.</p>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {amenities.map((a, idx) => {
                      const iconUrl = a.iconUrl ?? a.icon_url;
                      return (
                        <div
                          key={a.amenityId ?? a.amenity_id ?? idx}
                          className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
                        >
                          {iconUrl ? (
                            <img
                              src={iconUrl}
                              alt={a.name}
                              className="h-6 w-6 shrink-0 rounded object-contain"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                              ✓
                            </span>
                          )}
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{a.name}</p>
                            {a.description && (
                              <p className="text-xs text-slate-500">{a.description}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {rooms.length > 0 && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-slate-900">Rooms</h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {rooms.map((r) => (
                      <div
                        key={r.roomId}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-blue-700">
                              Room {r.roomNumber}
                            </span>
                            <span className="text-xs text-slate-500">Capacity: {r.capacity}</span>
                          </div>
                          <h3 className="mt-1 font-bold text-slate-800">{r.roomType}</h3>
                          <p className="mt-1 text-xs text-slate-600">{r.description}</p>
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t pt-3">
                          <span className="text-sm font-bold text-slate-900">
                            {formatPKR(r.pricePerHour)}/hr
                          </span>
                          <Link
                            to={`/rooms/${r.roomId}`}
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            View Room Details →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">Public Reviews</h2>
                  {reviewsData.averageRating !== null && (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-700">
                      ★ {reviewsData.averageRating} ({reviewsData.totalReviews}{' '}
                      {reviewsData.totalReviews === 1 ? 'review' : 'reviews'})
                    </span>
                  )}
                </div>

                {reviewsData.reviews.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No reviews yet.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {reviewsData.reviews.map((rev, idx) => (
                      <div
                        key={rev.reviewId ?? rev.review_id ?? idx}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-slate-800">
                            {rev.guestName ?? rev.guest_name ?? 'Guest'}
                          </span>
                          <span className="text-xs font-bold text-amber-600">
                            {'★'.repeat(Number(rev.rating || 0))} ({rev.rating}/5)
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700">{rev.comment}</p>
                        {(rev.createdAt ?? rev.created_at) && (
                          <p className="mt-1 text-[11px] text-slate-400">
                            {new Date(rev.createdAt ?? rev.created_at).toLocaleDateString('en-PK')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )
        )}
      </main>
    </div>
  );
}
