import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request, formatPKR } from '../../lib/apiClient';
import { getSessionUser, getToken } from '../../api';
import PublicNav from './PublicNav';
import Hero from '../ui/Hero';
import ContactUs from '../ui/ContactUs';
import { AmenityIcon } from '../guest/amenityIcons';
import RoomImage from '../ui/RoomImage';

const ROOM_TYPE_ORDER = ['Single', 'Double', 'Suite'];

export default function HotelsPage() {
  const [hotels, setHotels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const token = getToken();
  const isAdmin = getSessionUser()?.role === 'Admin';

  useEffect(() => {
    let cancelled = false;

    async function loadHotelsWithRoomsAndAmenities() {
      setLoading(true);
      setError('');
      try {
        const { data } = await request('/hotels');
        const baseList = Array.isArray(data) ? data : data?.hotels ?? [];

        const enriched = await Promise.all(
          baseList.map(async (h) => {
            const id = h.hotelId ?? h.hotel_id;
            const [detailRes, roomsRes, amenitiesRes] = await Promise.allSettled([
              request(`/hotels/${id}`),
              request('/rooms', { query: { hotelId: id, limit: 100 } }),
              // GET /hotels/:id doesn't include amenities, they have their own endpoint
              request(`/hotels/${id}/amenities`, { query: { limit: 100 } }),
            ]);

            const detail =
              detailRes.status === 'fulfilled'
                ? detailRes.value.data?.hotel ?? detailRes.value.data ?? {}
                : {};
            const roomList =
              roomsRes.status === 'fulfilled'
                ? Array.isArray(roomsRes.value.data)
                  ? roomsRes.value.data
                  : roomsRes.value.data?.rooms ?? []
                : [];

            const amenityList =
              amenitiesRes.status === 'fulfilled' && Array.isArray(amenitiesRes.value.data)
                ? amenitiesRes.value.data
                : detail.amenities ?? h.amenities ?? [];

            return {
              ...h,
              ...detail,
              amenities: amenityList,
              rooms: roomList,
            };
          })
        );

        if (!cancelled) setHotels(enriched);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to load hotels.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadHotelsWithRoomsAndAmenities();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <PublicNav />

      <Hero
        title="Our Hotels"
        subtitle="See what each hotel offers and the rooms you can book. No account needed to look around."
      />

      <main className="mx-auto max-w-6xl px-4 py-8">
        {loading && <p className="text-sm text-slate-500">Loading hotels...</p>}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && hotels.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No hotels available right now.
          </div>
        )}

        <div className="space-y-8">
          {hotels.map((h) => {
            const id = h.hotelId ?? h.hotel_id;
            const cancelHours = h.cancellationWindowHours ?? h.cancellation_window_hours;
            const amenities = Array.isArray(h.amenities) ? h.amenities : [];
            const hotelRooms = Array.isArray(h.rooms) ? h.rooms : [];

            const sortedRooms = [...hotelRooms].sort((a, b) => {
              const ia = ROOM_TYPE_ORDER.indexOf(a.roomType);
              const ib = ROOM_TYPE_ORDER.indexOf(b.roomType);
              return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
            });

            return (
              <article
                key={id}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                {/* Hotel Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-xl font-bold text-slate-900">{h.name}</h2>
                      {cancelHours != null && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          {cancelHours}h cancellation window
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {[h.city, h.address].filter(Boolean).join(' · ')}
                    </p>
                    {h.description && (
                      <p className="mt-2 text-sm text-slate-600">{h.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      to={`/hotels/${id}`}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Policies &amp; Reviews →
                    </Link>
                    {!isAdmin && (
                      <Link
                        to={token ? '/dashboard' : '/login'}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Book Now
                      </Link>
                    )}
                  </div>
                </div>

                {/* All Room Categories (Single, Double, Suite) */}
                <div className="mt-5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Available Room Categories ({sortedRooms.length})
                  </h3>

                  {sortedRooms.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No active rooms listed for this hotel.</p>
                  ) : (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {sortedRooms.map((r) => {
                        const roomId = r.roomId ?? r.room_id;
                        return (
                          <div
                            key={roomId}
                            className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                          >
                            <RoomImage
                              imageUrl={r.imageUrl ?? r.image_url}
                              count={r.images?.length}
                              roomType={r.roomType}
                              alt={`${r.roomType} room ${r.roomNumber}`}
                              className="h-32 w-full"
                            />
                            <div className="flex flex-1 flex-col justify-between p-3.5">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800">
                                  {r.roomType}
                                </span>
                                <span className="text-xs font-medium text-slate-500">
                                  Room {r.roomNumber}
                                </span>
                              </div>

                              <p className="mt-2 text-base font-bold text-slate-900">
                                {formatPKR(r.pricePerHour)}{' '}
                                <span className="text-xs font-normal text-slate-500">/ hr</span>
                              </p>
                              <p className="text-xs text-slate-600">
                                Capacity: Up to {r.capacity} {r.capacity === 1 ? 'guest' : 'guests'}
                              </p>
                              {r.description && (
                                <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                                  {r.description}
                                </p>
                              )}
                              {(r.amenities ?? []).length > 0 && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Amenities">
                                  {(r.amenities ?? []).slice(0, 6).map((a, i) => (
                                    <span
                                      key={a.amenityId ?? a.amenity_id ?? i}
                                      title={a.name}
                                      aria-label={a.name}
                                      className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-blue-600 ring-1 ring-slate-200"
                                    >
                                      <AmenityIcon
                                        name={a.name}
                                        iconUrl={a.iconUrl ?? a.icon_url}
                                        className="h-4 w-4"
                                        letter
                                      />
                                    </span>
                                  ))}
                                  {(r.amenities ?? []).length > 6 && (
                                    <span className="text-xs text-slate-500">+{(r.amenities ?? []).length - 6}</span>
                                  )}
                                </div>
                              )}
                            </div>

                            <Link
                              to={`/rooms/${roomId}`}
                              className="mt-3 inline-block text-xs font-semibold text-blue-600 hover:underline"
                            >
                              View Room &amp; Availability →
                            </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* All Hotel & Room Amenities */}
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Included Room &amp; Hotel Amenities ({amenities.length})
                  </h3>

                  {amenities.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No amenities listed yet.</p>
                  ) : (
                    <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {amenities.map((a, idx) => (
                        <div
                          key={a.amenityId ?? a.amenity_id ?? idx}
                          className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-blue-600">
                            <AmenityIcon name={a.name} iconUrl={a.iconUrl ?? a.icon_url} className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="font-semibold text-slate-800">{a.name}</p>
                            {a.description && (
                              <p className="mt-0.5 text-[11px] text-slate-500">{a.description}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>
      <ContactUs />
    </div>
  );
}
