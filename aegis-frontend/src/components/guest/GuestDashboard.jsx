import React, { useState } from "react";
import { Link } from "react-router-dom";
import RoomBookingTab from "./RoomBookingTab";
import MyReservationsTab from "./MyReservationsTab";

export default function GuestDashboard() {
  const [activeTab, setActiveTab] = useState("book");

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Guest Portal</h1>
          <Link to="/profile" className="text-xs text-blue-600 hover:underline">
            ← Back to Profile
          </Link>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab("book")}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "book"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Room Bookings
          </button>
          <button
            onClick={() => setActiveTab("reservations")}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "reservations"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            My Reservations
          </button>
        </div>
      </div>

      {activeTab === "book" ? (
        <RoomBookingTab onBookingCreated={() => setActiveTab("reservations")} />
      ) : (
        <MyReservationsTab />
      )}
    </div>
  );
}