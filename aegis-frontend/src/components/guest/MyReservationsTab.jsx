import { useState, useEffect, useCallback } from "react";
import { request, normalizeBooking, formatPKR } from "../../lib/apiClient";
import { useToast } from "../ui/Toast";
import ReviewModal from "./ReviewModal";

export default function MyReservationsTab() {
  const toast = useToast();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingId, setCancellingId] = useState(null);
  const [reviewBooking, setReviewBooking] = useState(null);
  const [reviewedIds, setReviewedIds] = useState(() => new Set());

  const fetchMyBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await request("/bookings");
      const list = Array.isArray(data) ? data : data?.bookings ?? [];
      setBookings(list.map(normalizeBooking));
    } catch (err) {
      setError(err.message || "Failed to load reservations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMyBookings();
  }, [fetchMyBookings]);

  const handleCancel = async (bookingId) => {
    if (!window.confirm("Are you sure you want to cancel this reservation?")) return;
    setCancellingId(bookingId);

    try {
      await request(`/bookings/${bookingId}/cancel`, {
        method: "POST",
        body: { reason: "Cancelled by guest" },
      });

      setBookings((prev) =>
        prev.map((b) => (b.bookingId === bookingId ? { ...b, status: "Cancelled" } : b))
      );
      toast.success("Reservation cancelled.");
    } catch (err) {
      toast.error(err.message || "Unable to cancel booking.");
    } finally {
      setCancellingId(null);
    }
  };

  const activeBookings = bookings.filter(
    (b) => b.status === "Confirmed" || b.status === "CheckedIn"
  );
  const pastBookings = bookings.filter(
    (b) => b.status !== "Confirmed" && b.status !== "CheckedIn"
  );

  if (loading) return <p className="text-sm text-slate-500">Loading your reservations...</p>;

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <section>
        <h3 className="mb-3 text-base font-bold text-slate-800">Active Reservations</h3>
        {activeBookings.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
            You have no active reservations.
          </p>
        ) : (
          <div className="space-y-3">
            {activeBookings.map((b) => (
              <div
                key={b.bookingId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">
                      Room {b.roomNumber || b.roomId}
                      {b.roomType ? ` — ${b.roomType}` : ""}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {b.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(b.startTime).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} →{" "}
                    {new Date(b.endTime).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}
                  </p>
                  {b.totalCost > 0 && (
                    <p className="mt-1 text-xs font-semibold text-slate-700">
                      Total: {formatPKR(b.totalCost)}
                    </p>
                  )}
                </div>

                {b.status === "Confirmed" && (
                  <button
                    onClick={() => handleCancel(b.bookingId)}
                    disabled={cancellingId === b.bookingId}
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    {cancellingId === b.bookingId ? "Cancelling..." : "Cancel Booking"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-base font-bold text-slate-800">Completed &amp; Past Bookings</h3>
        {pastBookings.length === 0 ? (
          <p className="text-sm text-slate-500">No past reservations.</p>
        ) : (
          <div className="space-y-2">
            {pastBookings.map((b) => {
              const isCompleted = b.status === "Completed";
              const isReviewed = reviewedIds.has(b.bookingId) || Boolean(b.hasReview);

              return (
                <div
                  key={b.bookingId}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-800">
                        Room {b.roomNumber || b.roomId}
                        {b.roomType ? ` (${b.roomType})` : ""}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          b.status === "Cancelled"
                            ? "bg-red-100 text-red-700"
                            : isCompleted
                            ? "bg-blue-100 text-blue-700"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(b.startTime).toLocaleDateString("en-PK", {
                        timeZone: "Asia/Karachi",
                      })}
                      {b.totalCost > 0 ? ` · ${formatPKR(b.totalCost)}` : ""}
                    </p>
                  </div>

                  {isCompleted && (
                    <div>
                      {isReviewed ? (
                        <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                          Already reviewed
                        </span>
                      ) : (
                        <button
                          onClick={() => setReviewBooking(b)}
                          className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Leave a review
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ReviewModal
        booking={reviewBooking}
        onClose={() => setReviewBooking(null)}
        onSubmitted={(id) => setReviewedIds((prev) => new Set(prev).add(id))}
      />
    </div>
  );
}
