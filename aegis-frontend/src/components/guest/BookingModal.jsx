import React, { useState } from "react";
import { API_URL, getToken } from "../../api";

const USE_MOCK = false;

export default function BookingModal({ room, checkIn, checkOut, onClose, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!room) return null;

  const finalPrice = room.calculated_price ?? room.base_price;

  const handleConfirmBooking = async () => {
    setLoading(true);
    setError("");

    if (USE_MOCK) {
      setTimeout(() => {
        if (room.room_id === 101 && checkIn.includes("2026-12-05")) {
          setError("Room is already booked for this time slot.");
          setLoading(false);
          return;
        }

        const mockCreated = {
          booking_id: Math.floor(Math.random() * 900) + 100,
          room_id: room.room_id,
          room_number: room.room_number,
          room_type: room.room_type,
          check_in_time: checkIn,
          check_out_time: checkOut,
          total_price: finalPrice,
          status: "confirmed",
        };
        setLoading(false);
        onSuccess(mockCreated);
        onClose();
      }, 300);
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/bookings`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          room_id: room.room_id,
          check_in_time: checkIn,
          check_out_time: checkOut,
        }),
      });

      const data = await response.json();

      if (response.status === 409) {
        setError(data.error || "Room is already booked for this time slot.");
        setLoading(false);
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || "Failed to confirm reservation.");
      }

      onSuccess(data.booking);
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
            <span>{room.room_type} (Room {room.room_number})</span>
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
