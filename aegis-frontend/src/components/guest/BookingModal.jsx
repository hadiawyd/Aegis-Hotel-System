import React, { useState } from "react";
import { API_URL, getToken } from "../../api";

const USE_MOCK = false;

export default function BookingModal({ room, checkIn, checkOut, onClose, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!room) return null;

  const roomId = room.roomId ?? room.room_id;
  const roomNumber = room.roomNumber ?? room.room_number;
  const roomType = room.roomType ?? room.room_type;
  const finalPrice = room.calculated_price ?? room.pricePerHour ?? room.base_price ?? 0;
  
  const handleConfirmBooking = async () => {
    setLoading(true);
    setError("");

    if (USE_MOCK) {
      setTimeout(() => {
        if (roomId === 101 && checkIn.includes("2026-12-05")) {
          setError("Room is already booked for this time slot.");
          setLoading(false);
          return;
        }

        const mockCreated = {
          bookingId: Math.floor(Math.random() * 900) + 100,
          roomId,
          roomNumber,
          roomType,
          startTime: checkIn,
          endTime: checkOut,
          totalCost: finalPrice,
          status: "confirmed",
        };
        setLoading(false);
        onSuccess(mockCreated);
        onClose();
      }, 300);
      return;
    }

    try {
      const token = getToken();
      const headers = {"Content-Type": "application/json"};
      if (token) headers["x-access-token"] = token;
      const response = await fetch(`${API_URL}/api/bookings`, { method: "POST", headers,
        body: JSON.stringify({
          roomId,
          startTime: checkIn,
          endTime: checkOut,
        }),
      });

      const data = await response.json();
      const message = 
        data?.error?.message ||
        (Array.isArray(data?.error?.details) && data.error.details[0]?.issue) ||
        data?.error ||
        "Failed to confirm Reservation.";

      if (response.status === 409) {
        setError(message);
        setLoading(false);
        return;
      }

      if (!response.ok) {
        throw new Error(message);
      }

      onSuccess(data.data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-bold text-slate-800">Review & Submit Reservation</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">✕</button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <strong>Booking Conflict:</strong> {error}
          </div>
        )}

        <div className="space-y-2 text-sm text-slate-600">
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Room Type:</span>
            <span>{roomType} (Room {roomNumber})</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Rate Package:</span>
            <span className="text-blue-700">{room.package_name || "Best Available Rate"}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Check-In (2:00 PM):</span>
            <span>{new Date(checkIn).toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-700">Check-Out (12:00 PM):</span>
            <span>{new Date(checkOut).toLocaleString()}</span>
          </div>
          <div className="flex justify-between border-t pt-2 text-base font-bold text-slate-900">
            <span>Total Cost:</span>
            <span>PKR {Number(finalPrice).toLocaleString()}</span>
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
            disabled={loading}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Confirming..." : "Confirm Booking"}
          </button>
        </div>
      </div>
    </div>
  );
}
