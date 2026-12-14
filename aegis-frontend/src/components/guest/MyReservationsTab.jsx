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
  const [statusFilter, setStatusFilter] = useState("All");
  const [loadedAt, setLoadedAt] = useState(0); // ms timestamp of the last load, for the window check
  // hotelId -> cancellationWindowHours, so Cancel can be disabled inside the window
  const [windows, setWindows] = useState({});

  const fetchMyBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await request("/bookings");
      const list = Array.isArray(data) ? data : data?.bookings ?? [];
      setBookings(list.map(normalizeBooking));
      setLoadedAt(Date.now());
    } catch (err) {
      setError(err.message || "Failed to load reservations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMyBookings();
  }, [fetchMyBookings]);

  // Look up each hotel's cancellation window once, for the hotels behind the guest's confirmed bookings.
  useEffect(() => {
    const ids = [...new Set(bookings.filter((b) => b.status === "Confirmed").map((b) => b.hotelId))]
      .filter((id) => id && windows[id] === undefined);
    if (ids.length === 0) return;
    let cancelled = false;
    Promise.all(
      ids.map((id) =>
        request(`/hotels/${id}`)
          .then(({ data }) => [id, Number(data?.cancellationWindowHours ?? data?.cancellation_window_hours)])
          .catch(() => [id, null])
      )
    ).then((pairs) => {
      if (cancelled) return;
      setWindows((prev) => ({ ...prev, ...Object.fromEntries(pairs.filter(([, h]) => Number.isFinite(h))) }));
    });
    return () => {
      cancelled = true;
    };
  }, [bookings, windows]);

  // Guests can only cancel while at least the hotel's window is left before the start time.
  // If we don't know the window we let the click through and the server decides.
  const insideWindow = (b) => {
    const hours = windows[b.hotelId];
    if (!Number.isFinite(hours)) return false;
    return new Date(b.startTime).getTime() - loadedAt < hours * 3600 * 1000;
  };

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

  const visibleBookings =
    statusFilter === "All" ? bookings : bookings.filter((b) => b.status === statusFilter);
  const activeBookings = visibleBookings.filter(
    (b) => b.status === "Confirmed" || b.status === "CheckedIn"
  );
  const pastBookings = visibleBookings.filter(
    (b) => b.status !== "Confirmed" && b.status !== "CheckedIn"
  );

  // Confirmed tab only shows active ones, Completed and Cancelled only show past ones
  const showActive = statusFilter === "All" || statusFilter === "Confirmed";
  const showPast = statusFilter !== "Confirmed";

  if (loading) return <p className="text-sm text-slate-500">Loading your reservations...</p>;

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by status">
        {["All", "Confirmed", "Completed", "Cancelled"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            aria-pressed={statusFilter === s}
            className={`rounded-full border px-3.5 py-1 text-xs font-semibold ${
              statusFilter === s
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {showActive && (
      <section>
        <h3 className="mb-3 text-base font-bold text-slate-800">Active Reservations</h3>
        {activeBookings.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
            {statusFilter === "All"
              ? "You have no active reservations."
              : `No ${statusFilter.toLowerCase()} reservations in this section.`}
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
                  {b.hotelName && <p className="mt-0.5 text-xs font-medium text-slate-600">{b.hotelName}</p>}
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
                  <div className="text-right">
                    <button
                      onClick={() => handleCancel(b.bookingId)}
                      disabled={cancellingId === b.bookingId || insideWindow(b)}
                      className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {cancellingId === b.bookingId ? "Cancelling..." : "Cancel Booking"}
                    </button>
                    {insideWindow(b) && (
                      <p className="mt-1 max-w-[16rem] text-xs text-slate-500">
                        Online cancellation closes {windows[b.hotelId]} hours before the start time.
                        Please contact the hotel.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {showPast && (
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
                      <span className="text-base font-bold text-slate-800">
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
                    {b.hotelName && <p className="mt-0.5 text-xs font-medium text-slate-600">{b.hotelName}</p>}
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
      )}

      <ReviewModal
        booking={reviewBooking}
        onClose={() => setReviewBooking(null)}
        onSubmitted={(id) => setReviewedIds((prev) => new Set(prev).add(id))}
      />
    </div>
  );
}
