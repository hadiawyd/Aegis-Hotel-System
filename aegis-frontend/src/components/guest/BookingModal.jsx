import { useEffect, useState } from "react";
import { request, formatPKR } from "../../lib/apiClient";

export default function BookingModal({ room, checkIn, checkOut, onClose, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState("");

  // One Idempotency-Key per modal open so a double-click can't book twice
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const roomId = room?.roomId ?? room?.room_id;
  const roomNumber = room?.roomNumber ?? room?.room_number;
  const roomType = room?.roomType ?? room?.room_type;
  const fallbackRoomCharge = Number(room?.calculated_price ?? room?.pricePerHour ?? 0);

  useEffect(() => {
    if (!roomId || !checkIn || !checkOut) return;
    let cancelled = false;
    setQuoteLoading(true);
    setQuote(null);
    setError("");

    request("/bookings/quote", {
      method: "POST",
      body: {
        roomId,
        startTime: checkIn,
        endTime: checkOut,
      },
    })
      .then(({ data }) => {
        if (!cancelled) setQuote(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Unable to fetch price quote.");
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, checkIn, checkOut]);

  if (!room) return null;

  const roomCharge = Number(
    quote?.roomCharge ?? quote?.room_charge ?? quote?.subtotal ?? fallbackRoomCharge
  );
  const serviceCharge = Number(
    quote?.serviceCharge ?? quote?.service_charge ?? 0
  );
  const taxAmount = Number(
    quote?.tax ?? quote?.taxAmount ?? quote?.tax_amount ?? 0
  );
  const totalCost = Number(
    quote?.totalCost ?? quote?.total_cost ?? quote?.total ?? roomCharge + serviceCharge + taxAmount
  );

  const handleConfirmBooking = async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await request("/bookings", {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKey,
        },
        body: {
          roomId,
          startTime: checkIn,
          endTime: checkOut,
        },
      });

      onSuccess(data);
      onClose();
    } catch (err) {
      // Someone else grabbed the slot between the search and the confirm click (409 ROOM_UNAVAILABLE).
      setError(
        err.code === "ROOM_UNAVAILABLE"
          ? "Room is no longer available for the selected time range. Please choose another time."
          : err.message || "Failed to confirm reservation."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-bold text-slate-800">Review &amp; Confirm Reservation</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <strong>Notice:</strong> {error}
          </div>
        )}

        <div className="space-y-2 text-sm text-slate-600">
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Room:</span>
            <span>
              {roomType} (Room {roomNumber})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Check-In (PKT):</span>
            <span>{new Date(checkIn).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Check-Out (PKT):</span>
            <span>{new Date(checkOut).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}</span>
          </div>

          <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
            {quoteLoading ? (
              <p className="text-xs text-slate-500">Calculating exact quote breakdown...</p>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>Room Charge</span>
                  <span className="font-medium text-slate-800">{formatPKR(roomCharge)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Service Charge</span>
                  <span className="font-medium text-slate-800">{formatPKR(serviceCharge)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax</span>
                  <span className="font-medium text-slate-800">{formatPKR(taxAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Total</span>
                  <span>{formatPKR(totalCost)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={loading}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirmBooking}
            disabled={loading || quoteLoading}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Confirming..." : "Confirm Booking"}
          </button>
        </div>
      </div>
    </div>
  );
}
