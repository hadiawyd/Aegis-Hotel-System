import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import BookingModal from "./BookingModal";
import { AmenityIcon } from "./amenityIcons";
import RoomImage from "../ui/RoomImage";
import { request, normalizeRoom, formatPKR } from "../../lib/apiClient";

// Small icon for one amenity. The full name lives on the room details page, so here it's
// only a tooltip.
function AmenityBadge({ amenity }) {
  return (
    <span
      title={amenity.name}
      aria-label={amenity.name}
      className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-600"
    >
      <AmenityIcon name={amenity.name} iconUrl={amenity.iconUrl} className="h-4 w-4" letter />
    </span>
  );
}

const MAX_AMENITY_ICONS = 6;

function getTomorrowKarachiDate() {
  const karachiTomorrowMs = Date.now() + (5 + 24) * 3600 * 1000;
  return new Date(karachiTomorrowMs).toISOString().slice(0, 10);
}

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

// Check-in is 2 PM PKT. Checking out on a later date means 12 PM that day,
// checking out on the same date is a day-use slot that ends at 8 PM.
function buildKarachiIsoRange(checkInDate, checkOutDate) {
  const checkIn = `${checkInDate}T14:00:00+05:00`;
  const checkOut =
    checkOutDate > checkInDate
      ? `${checkOutDate}T12:00:00+05:00`
      : `${checkInDate}T20:00:00+05:00`;
  return { checkIn, checkOut };
}

// remember the picked dates for the session so they survive a trip to a room page and back
const DATES_KEY = "aegis.bookingDates";

function loadSavedDates() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DATES_KEY));
    // ignore anything that's in the past or doesn't make sense
    if (saved?.checkIn >= getTomorrowKarachiDate() && saved.checkOut >= saved.checkIn) return saved;
  } catch {
    // no storage or bad json, just use the defaults
  }
  return null;
}

export default function RoomBookingTab({ onBookingCreated }) {
  const [saved] = useState(loadSavedDates);
  const [checkInDate, setCheckInDate] = useState(() => saved?.checkIn ?? getTomorrowKarachiDate());
  const [checkOutDate, setCheckOutDate] = useState(() =>
    saved?.checkOut ?? addDaysToDateStr(getTomorrowKarachiDate(), 1)
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(DATES_KEY, JSON.stringify({ checkIn: checkInDate, checkOut: checkOutDate }));
    } catch {
      // storage is off, nothing to do
    }
  }, [checkInDate, checkOutDate]);

  // Server-side filters and sorting (Task 3)
  const [roomType, setRoomType] = useState("All");
  const [location, setLocation] = useState("All");
  const [locations, setLocations] = useState([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minCapacity, setMinCapacity] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [order, setOrder] = useState("asc");
  const [page, setPage] = useState(1);

  const [rooms, setRooms] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [banner, setBanner] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const { checkIn, checkOut } = buildKarachiIsoRange(checkInDate, checkOutDate);

  const fetchAvailableRooms = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data, meta: responseMeta } = await request("/rooms", {
        query: {
          startTime: checkIn,
          endTime: checkOut,
          roomType: roomType !== "All" ? roomType : undefined,
          location: location !== "All" ? location : undefined,
          minPrice: minPrice || undefined,
          maxPrice: maxPrice || undefined,
          minCapacity: minCapacity || undefined,
          sortBy: sortBy || undefined,
          order: sortBy ? order : undefined,
          page,
          limit: 9,
        },
      });

      const list = Array.isArray(data) ? data : data?.rooms ?? [];
      setRooms(list.map(normalizeRoom));
      setMeta(responseMeta);
    } catch (err) {
      setRooms([]);
      setMeta(null);
      setError(err.message || "Failed to load available rooms.");
    } finally {
      setLoading(false);
    }
  }, [checkIn, checkOut, roomType, location, minPrice, maxPrice, minCapacity, sortBy, order, page]);

  useEffect(() => {
    fetchAvailableRooms();
  }, [fetchAvailableRooms]);

  // Coming from a room details page (?room=ID): open the booking for that room straight away.
  const wantedRoomId = searchParams.get("room");
  useEffect(() => {
    if (!wantedRoomId) return;
    let cancelled = false;
    request(`/rooms/${wantedRoomId}`)
      .then(({ data }) => {
        if (!cancelled) setSelectedRoom(normalizeRoom(data));
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't open that room for booking. Pick one from the list.");
      });
    return () => {
      cancelled = true;
    };
  }, [wantedRoomId]);

  const closeModal = () => {
    setSelectedRoom(null);
    if (searchParams.has("room")) {
      const next = new URLSearchParams(searchParams);
      next.delete("room");
      setSearchParams(next, { replace: true });
    }
  };

  // The cities for the location filter come from the hotels themselves.
  useEffect(() => {
    let cancelled = false;
    request("/hotels", { query: { limit: 100 } })
      .then(({ data }) => {
        if (cancelled) return;
        const cities = (Array.isArray(data) ? data : [])
          .map((h) => h.location)
          .filter(Boolean);
        setLocations([...new Set(cities)].sort());
      })
      .catch(() => {}); // filter just stays empty if hotels won't load
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFilterReset = () => {
    setRoomType("All");
    setLocation("All");
    setMinPrice("");
    setMaxPrice("");
    setMinCapacity("");
    setSortBy("");
    setOrder("asc");
    setPage(1);
  };

  const durationHours = Math.max(
    1,
    Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 3600000)
  );

  const currentPage = Number(meta?.page ?? page);
  const totalPages = Number(meta?.totalPages ?? meta?.total_pages ?? 1);
  const totalItems = meta?.totalItems ?? meta?.total;

  return (
    <div className="space-y-6">
      <div className="space-y-4 border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label
              htmlFor="check-in-date"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-black"
            >
              Check-In Date (2:00 PM PKT)
            </label>
            <input
              id="check-in-date"
              type="date"
              value={checkInDate}
              onChange={(e) => {
                const next = e.target.value;
                setCheckInDate(next);
                // keep check-out from landing before the new check-in
                if (next && checkOutDate < next) setCheckOutDate(next);
                setPage(1);
              }}
              className="h-11 border border-slate-300 px-3 text-sm text-black focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="check-out-date"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-black"
            >
              Check-Out Date (12:00 PM PKT)
            </label>
            <input
              id="check-out-date"
              type="date"
              value={checkOutDate}
              min={checkInDate}
              onChange={(e) => {
                setCheckOutDate(e.target.value);
                setPage(1);
              }}
              className="h-11 border border-slate-300 px-3 text-sm text-black focus:border-blue-500 focus:outline-none"
            />
            {checkOutDate <= checkInDate && (
              <p className="mt-1 text-[11px] text-slate-500">
                Same day as check-in = day use, 2:00 PM to 8:00 PM.
              </p>
            )}
          </div>

          <button
            onClick={fetchAvailableRooms}
            className="h-11 bg-blue-600 px-6 text-sm font-semibold uppercase tracking-wider text-white hover:bg-blue-700"
          >
            Check Availability
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          aria-expanded={showOptions}
          className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-black hover:text-blue-600"
        >
          Show options <span aria-hidden="true">{showOptions ? "▴" : "▾"}</span>
        </button>

        {showOptions && (
        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
          <div>
            <label htmlFor="room-location" className="mb-1 block text-xs font-semibold text-slate-500">Location</label>
            <select
              id="room-location"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            >
              <option value="All">All</option>
              {locations.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Room Type</label>
            <select
              value={roomType}
              onChange={(e) => {
                setRoomType(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            >
              <option value="All">All</option>
              <option value="Single">Single</option>
              <option value="Double">Double</option>
              <option value="Suite">Suite</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Min PKR / hr</label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 1000"
              value={minPrice}
              onChange={(e) => {
                setMinPrice(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Max PKR / hr</label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 5000"
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Min Capacity</label>
            <input
              type="number"
              min="1"
              placeholder="e.g. 2"
              value={minCapacity}
              onChange={(e) => {
                setMinCapacity(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            >
              <option value="">Default</option>
              <option value="price">Price</option>
              <option value="capacity">Capacity</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Order</label>
            <div className="flex gap-2">
              <select
                value={order}
                disabled={!sortBy}
                onChange={(e) => {
                  setOrder(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="asc">Asc</option>
                <option value="desc">Desc</option>
              </select>
              <button
                type="button"
                onClick={handleFilterReset}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
        )}
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {banner}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <strong>Error loading rooms:</strong> {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading available rooms...</p>
      ) : !error && rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          No rooms available for the selected dates and filters.
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => {
              const estimatedRoomCharge = room.pricePerHour * durationHours;

              return (
                <div
                  key={room.roomId}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
                >
                  <RoomImage
                    imageUrl={room.imageUrl}
                    count={room.images?.length}
                    roomType={room.roomType}
                    alt={`${room.roomType} room ${room.roomNumber}`}
                    className="h-44 w-full"
                  />
                  <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                        Room {room.roomNumber}
                      </span>
                      <Link
                        to={`/rooms/${room.roomId}`}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Room Details →
                      </Link>
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-slate-800">{room.roomType}</h3>
                    {(room.hotelName || room.hotelLocation) && (
                      <p className="mt-0.5 text-sm font-medium text-slate-700">
                        {room.hotelName}
                        {room.hotelName && room.hotelLocation ? " · " : ""}
                        {room.hotelLocation}
                      </p>
                    )}
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                      {room.description || "Standard room amenities included."}
                    </p>
                    {(room.amenities ?? []).length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Amenities">
                        {room.amenities.slice(0, MAX_AMENITY_ICONS).map((a) => (
                          <AmenityBadge key={a.name} amenity={a} />
                        ))}
                        {room.amenities.length > MAX_AMENITY_ICONS && (
                          <span className="text-xs text-slate-500">
                            +{room.amenities.length - MAX_AMENITY_ICONS}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="mt-2 text-sm text-slate-500">
                      Capacity: Up to {room.capacity} {room.capacity === 1 ? "guest" : "guests"}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t pt-4">
                    <div>
                      <span className="text-lg font-bold text-slate-900">
                        {formatPKR(estimatedRoomCharge)}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        Room charge ({durationHours} hrs @ {formatPKR(room.pricePerHour)}/hr + fees)
                      </span>
                    </div>
                    <button
                      onClick={() =>
                        setSelectedRoom({
                          ...room,
                          calculated_price: estimatedRoomCharge,
                        })
                      }
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    >
                      Book Now
                    </button>
                  </div>
                  </div>
                </div>
              );
            })}
          </div>

          {meta && totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <span className="text-slate-600">
                Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
                {totalItems !== undefined ? ` (${totalItems} rooms)` : ""}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <BookingModal
        room={selectedRoom}
        checkIn={checkIn}
        checkOut={checkOut}
        onClose={closeModal}
        onSuccess={(newBooking) => {
          setBanner(
            `Reservation confirmed for ${selectedRoom.roomType} (Room ${selectedRoom.roomNumber})!`
          );
          if (onBookingCreated) onBookingCreated(newBooking);
        }}
      />
    </div>
  );
}
