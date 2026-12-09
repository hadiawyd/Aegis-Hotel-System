import React, { useState, useEffect } from "react";
import { MOCK_MY_BOOKINGS } from "./mockBookingData";
import { API_URL, getToken } from "../../api";

const USE_MOCK = false; // Flip to false once Rida's backend routes are live

export default function MyReservationsTab() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  const authHeaders = () => {
    const token = getToken();
    return token ? { "x-access-token": token } : {};
  };

  const fetchMyBookings = async () => {
    setLoading(true);
    if (USE_MOCK) {
      setBookings(MOCK_MY_BOOKINGS);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/bookings`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      setBookings(data.data || []);
    } catch (err) {
      console.error("Failed to load reservations:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyBookings();
  }, []);

  const handleCancel = async (bookingId) => {
    if (!window.confirm("Are you sure you want to cancel this reservation?")) return;
    setCancellingId(bookingId);

    if (USE_MOCK) {
      setBookings((prev) =>
        prev.map((b) => (b.bookingId ?? b.booking_id) === bookingId ? { ...b, status: "cancelled" } : b)
      );
      setCancellingId(null);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json",
                    ...authHeaders(),
        },
        body: JSON.stringify({ reason: "Cancelled by guest"}),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data?.error?.message || data?.error || "Unable to cancel booking.");
        return;
      }

      setBookings((prev) =>
        prev.map((b) => (b.bookingId ?? b.booking_id) === bookingId ? { ...b, status: "cancelled" } : b)
      );
    } catch (err) {
      alert("Network error cancelling reservation.");
    } finally {
      setCancellingId(null);
    }
  };

  const activeBookings = bookings.filter((b) => (b.status || "").toLowerCase() === "confirmed");
  const pastBookings = bookings.filter((b) => (b.status || "").toLowerCase() !== "confirmed");

  if (loading) return <p className="text-sm text-slate-500">Loading your reservations...</p>;

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-3 text-base font-bold text-slate-800">Active Reservations</h3>
        {activeBookings.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
            You have no active reservations.
          </p>
        ) : (
          <div className="space-y-3">
            {activeBookings.map((b) => {
              const id = b.bookingId ?? b.booking_id;
              const roomNum = b.roomNumber ?? b.room_number ?? b.roomId ?? b.room_id;
              const roomType = b.roomType ?? b.room_type ?? "";
              const startVal = b.startTime ?? b.check_in_time;
              const endVal = b.endTime ?? b.check_out_time;
              
              return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">
                      Room {roomNum}{roomType ? ` — ${roomType}` : ""}    
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {b.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(startVal).toLocaleString()} →{" "}
                    {new Date(endVal).toLocaleString()}
                  </p>
                </div>

                <button
                  onClick={() => handleCancel(id)}
                  disabled={cancellingId === id}
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  {cancellingId === id ? "Cancelling..." : "Cancel Booking"}
                </button>
              </div>
            );
          })}
        </div>
      )}
      </section>

      <section>
        <h3 className="mb-3 text-base font-bold text-slate-800">Past & Cancelled Bookings</h3>
        {pastBookings.length === 0 ? (
          <p className="text-sm text-slate-500">No past reservations.</p>
        ) : (
          <div className="space-y-2">
            {pastBookings.map((b) => {
              const id = b.bookingId ?? b.booking_id;
              const roomNum = b.roomNumber ?? b.room_number ?? b.roomId ?? b.room_id;
              const roomType = b.roomType ?? b.room_type ?? "";
              const startVal = b.startTime ?? b.check_in_time;
              const normalizedStatus = (b.status || "").toLowerCase();
              
              return (
              <div
                key={id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
              >
                <div>
                  <span className="font-medium text-slate-700">
                    Room {roomNum}{roomType ? ` (${roomType})` : ""}
                  </span>
                  <p className="text-xs text-slate-500">
                    {new Date(startVal).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    normalizedStatus === "cancelled"
                      ? "bg-red-100 text-red-700"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {b.status}
                </span>
              </div>
            );
          })}
        </div>
        )}
      </section>
    </div>
  );
}