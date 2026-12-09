import React, { useState, useEffect } from "react";
import BookingModal from "./BookingModal";
import { MOCK_ROOMS } from "./mockBookingData";
import { API_URL } from "../../api";

const USE_MOCK = false;

export default function RoomBookingTab({ onBookingCreated }) {
  const [checkInDate, setCheckInDate] = useState("2026-12-05");
  const [staySlot, setStaySlot] = useState("1-night");
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [banner, setBanner] = useState("");

  const getIsoRange = () => {
    const start = new Date(`${checkInDate}T14:00:00.000Z`);
    const end = new Date(start);

    if (staySlot === "day-use") {
      end.setUTCHours(20, 0, 0, 0);
    } else if (staySlot === "2-nights") {
      end.setUTCDate(end.getUTCDate() + 2);
      end.setUTCHours(12, 0, 0, 0);
    } else {
      end.setUTCDate(end.getUTCDate() + 1);
      end.setUTCHours(12, 0, 0, 0);
    }

    return {
      checkIn: start.toISOString().replace(".000Z", "Z"),
      checkOut: end.toISOString().replace(".000Z", "Z"),
    };
  };

  const fetchAvailableRooms = async () => {
    setLoading(true);
    const { checkIn, checkOut } = getIsoRange();

    if (USE_MOCK) {
      setTimeout(() => {
        setRooms(MOCK_ROOMS);
        setLoading(false);
      }, 200);
      return;
    }

    try {
      const res = await fetch(
        `${API_URL}/rooms?startTime=${encodeURIComponent(checkIn)}&endTime=${encodeURIComponent(checkOut)}&limit=100`
      );
      const data = await res.json();
      setRooms(data.data || []);
    } catch (err) {
      console.error("Failed to fetch rooms:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAvailableRooms();
  }, [checkInDate, staySlot]);

  const { checkIn, checkOut } = getIsoRange();
  const durationHours = Math.max(
    1,
    Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 3600000)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Check-In Date (From 2:00 PM)
          </label>
          <input
            type="date"
            value={checkInDate}
            onChange={(e) => setCheckInDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Stay Duration / Time Slot
          </label>
          <select
            value={staySlot}
            onChange={(e) => setStaySlot(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
          >
            <option value="1-night">1 Night (Check-In 2:00 PM – Check-Out 12:00 PM)</option>
            <option value="2-nights">2 Nights (Check-In 2:00 PM – Check-Out 12:00 PM)</option>
            <option value="day-use">Day Use Slot (2:00 PM – 8:00 PM)</option>
          </select>
        </div>

        <button
          onClick={fetchAvailableRooms}
          className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"
        >
          Find a Room
        </button>
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {banner}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading available rooms...</p>
      ) : rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
          No rooms available for the selected dates.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => {
            const roomId = room.roomId ?? room.room_id;
            const roomNumber = room.roomNumber ?? room.room_number;
            const roomType = room.roomType ?? room.room_type;
            const hourlyRate = Number(room.pricePerHour ?? room.base_price ?? 0);
            const estimatedSubtotal = hourlyRate * durationHours;

            return (
            <div
              key={roomId}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                    Room {roomNumber}
                  </span>
                  <span className="text-xs font-medium uppercase text-emerald-600">
                    Available
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-slate-800">{roomType}</h3>
                <p className="mt-0.5 text-xs font-medium text-blue-600">
                  {room.description || "Best Available Rate"}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Capacity: Up to {room.capacity} guests
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t pt-4">
                <div>
                  <span className="text-lg font-bold text-slate-900">
                    PKR {estimatedSubtotal.toLocaleString()}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Est. room subtotal ({durationHours} hrs @ PKR {hourlyRate.toLocaleString()}/hr)
                  </span>
                </div>
                <button
                  onClick={() =>
                    setSelectedRoom({
                      ...room,
                      roomId,
                      roomNumber,
                      roomType,
                      calculated_price: estimatedSubtotal,
                    })
                  }
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Book Now
                </button>
              </div>
            </div>
          );
        })}
      </div>
    )}

      <BookingModal
        room={selectedRoom}
        checkIn={checkIn}
        checkOut={checkOut}
        onClose={() => setSelectedRoom(null)}
        onSuccess={(newBooking) => {
          setBanner(`Reservation confirmed for ${selectedRoom.roomType} (Room ${selectedRoom.roomNumber})!`);
          if (onBookingCreated) onBookingCreated(newBooking);
        }}
      />
    </div>
  );
}
