import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { clearToken, getSessionUser, getToken, setSessionUser } from "../../api";
import { request } from "../../lib/apiClient";
import { useToast } from "../ui/Toast";
import RoomBookingTab from "./RoomBookingTab";
import MyReservationsTab from "./MyReservationsTab";

export default function GuestDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("book");
  const [user, setUser] = useState(() => getSessionUser());
  const token = getToken();

  useEffect(() => {
    if (!token || user?.name) return;
    let cancelled = false;
    request("/users/me")
      .then(({ data }) => {
        const u = {
          userId: data.userId ?? data.user_id,
          name: data.name,
          role: data.role,
          hotelId: data.hotelId ?? data.hotel_id,
        };
        setSessionUser(u);
        if (!cancelled) setUser(u);
      })
      .catch((err) => {
        if (!cancelled && err.status === 401) {
          navigate("/login", { replace: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, user?.name, navigate]);

  if (!token) return <Navigate to="/login" replace />;

  async function handleLogout() {
    try {
      await request("/auth/logout", { method: "POST" });
    } catch {
      // token gets cleared locally either way
    }
    clearToken();
    toast.info("You have been logged out.");
    navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to="/dashboard" className="text-xl font-bold text-blue-600">
              Aegis
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
              <Link to="/hotels" className="hover:text-blue-600">
                Hotels
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-4 text-sm">
            <span className="font-medium text-slate-700">
              {user?.name ?? "Guest"}
            </span>
            <Link
              to="/profile"
              className="rounded-md px-2.5 py-1 font-medium text-blue-600 hover:bg-blue-50"
            >
              Profile
            </Link>
            <button
              onClick={handleLogout}
              className="rounded-md px-2.5 py-1 font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Guest Portal</h1>
            <p className="text-xs text-slate-500">
              Search available rooms, view instant PKR quotes, and manage your reservations.
            </p>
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
      </main>
    </div>
  );
}
