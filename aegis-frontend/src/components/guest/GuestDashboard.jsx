import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { getSessionUser, getToken, setSessionUser } from "../../api";
import { request } from "../../lib/apiClient";
import PublicNav from "../public/PublicNav";
import RoomBookingTab from "./RoomBookingTab";
import MyReservationsTab from "./MyReservationsTab";

export default function GuestDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // the top nav switches tabs through the URL (?tab=reservations)
  const activeTab = searchParams.get("tab") === "reservations" ? "reservations" : "book";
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
  // admins manage bookings from the admin portal, they don't book rooms
  if (user?.role === "Admin") return <Navigate to="/admin" replace />;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <PublicNav />

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Guest Portal</h1>
            <p className="text-xs text-slate-500">
              Search available rooms, view instant PKR quotes, and manage your reservations.
            </p>
          </div>

        </div>

        {activeTab === "book" ? (
          <RoomBookingTab onBookingCreated={() => setSearchParams({ tab: "reservations" })} />
        ) : (
          <MyReservationsTab />
        )}
      </main>
    </div>
  );
}
