import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getSessionUser, getToken } from '../../api';
import { request, formatPKR } from '../../lib/apiClient';
import PublicNav from './PublicNav';
import ContactUs from '../ui/ContactUs';
import { AmenityIcon } from '../guest/amenityIcons';
import RoomGallery from '../ui/RoomGallery';

function getTomorrowKarachiDate() {
  const karachiTomorrowMs = Date.now() + (5 + 24) * 3600 * 1000;
  return new Date(karachiTomorrowMs).toISOString().slice(0, 10);
}

export default function RoomDetailsPage() {
  const { roomId } = useParams();
  const [room, setRoom] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => getTomorrowKarachiDate());
  const [bookedSlots, setBookedSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    request(`/rooms/${roomId}`)
      .then(({ data }) => {
        if (!cancelled) setRoom(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to load room details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !selectedDate) return;
    let cancelled = false;
    setSlotsLoading(true);

    request(`/rooms/${roomId}/availability`, {
      query: {
        date: selectedDate,
        startTime: `${selectedDate}T00:00:00+05:00`,
        endTime: `${selectedDate}T23:59:00+05:00`,
      },
    })
      .then(({ data }) => {
        if (!cancelled) {
          const slots = data?.bookedSlots ?? data?.booked_slots ?? (Array.isArray(data) ? data : []);
          setBookedSlots(slots);
        }
      })
      .catch(() => {
        if (!cancelled) setBookedSlots([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, selectedDate]);

  const roomNumber = room?.roomNumber ?? room?.room_number;
  const roomType = room?.roomType ?? room?.room_type;
  const pricePerHour = Number(room?.pricePerHour ?? room?.price_per_hour ?? 0);
  const hotelId = room?.hotelId ?? room?.hotel_id;
  const amenities = room?.amenities ?? room?.hotel?.amenities ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <PublicNav />

      <main className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div className="flex items-center gap-4 text-sm">
          <Link to="/hotels" className="text-blue-600 hover:underline">
            ← All Hotels
          </Link>
          {hotelId && (
            <Link to={`/hotels/${hotelId}`} className="text-blue-600 hover:underline">
              View Hotel &amp; Reviews
            </Link>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading room details...</p>
        ) : (
          room && (
            <>
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <RoomGallery
                  images={room.images ?? (room.imageUrl ? [room.imageUrl] : [])}
                  roomType={roomType}
                  alt={`${roomType} room ${roomNumber}`}
                />
                <div className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                      Room {roomNumber}
                    </span>
                    <h1 className="mt-2 text-2xl font-bold text-slate-900">{roomType} Room</h1>
                    <p className="mt-1 text-sm text-slate-500">
                      Capacity: Up to {room.capacity} {room.capacity === 1 ? 'guest' : 'guests'}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-2xl font-bold text-slate-900">{formatPKR(pricePerHour)}/hr</p>
                    {getSessionUser()?.role !== 'Admin' && (
                      <Link
                        to={getToken() ? `/dashboard?room=${roomId}` : '/login'}
                        className="mt-3 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                      >
                        {getToken() ? 'Book Now' : 'Log in to Book'}
                      </Link>
                    )}
                  </div>
                </div>

                <p className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-700">
                  {room.description || 'No additional description provided.'}
                </p>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Hotel Amenities</h2>
                {amenities.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No amenities listed.</p>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {amenities.map((a, idx) => {
                      const iconUrl = a.iconUrl ?? a.icon_url;
                      return (
                        <div
                          key={a.amenityId ?? a.amenity_id ?? idx}
                          className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-blue-600">
                            <AmenityIcon name={a.name} iconUrl={iconUrl} className="h-5 w-5" />
                          </span>
                          <div>
                            <p className="text-sm font-medium text-slate-800">{a.name}</p>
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

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Booked Slots (PKT)</h2>
                    <p className="text-xs text-slate-500">
                      Reserved intervals for the selected date.
                    </p>
                  </div>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800"
                  />
                </div>

                {slotsLoading ? (
                  <p className="mt-4 text-sm text-slate-500">Checking availability...</p>
                ) : bookedSlots.length === 0 ? (
                  <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                    No booked slots on {selectedDate}.
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {bookedSlots.map((slot, idx) => {
                      const s = slot.startTime ?? slot.start_time;
                      const e = slot.endTime ?? slot.end_time;
                      return (
                        <li
                          key={idx}
                          className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"
                        >
                          <span className="font-medium">Booked</span>
                          <span>
                            {new Date(s).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} →{' '}
                            {new Date(e).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )
        )}
      </main>
      <ContactUs />
    </div>
  );
}
