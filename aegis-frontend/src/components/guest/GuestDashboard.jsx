import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { getSessionUser, getToken, setSessionUser } from "../../api";
import { request } from "../../lib/apiClient";
import PublicNav from "../public/PublicNav";
import Hero from "../ui/Hero";
import ContactUs from "../ui/ContactUs";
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

      <Hero
        image={activeTab === "book" ? "booking" : "reservations"}
        overlap={activeTab === "book"}
        title={activeTab === "book" ? "Find your room" : "My reservations"}
        subtitle={
          activeTab === "book"
            ? "Pick your dates, see the price in PKR, and book."
            : "Everything you've booked, with cancellations and reviews."
        }
      />

      <main
        className={`relative z-10 mx-auto max-w-6xl px-4 pb-8 ${activeTab === "book" ? "-mt-16" : "pt-8"}`}
      >
        {activeTab === "book" ? (
          <RoomBookingTab onBookingCreated={() => setSearchParams({ tab: "reservations" })} />
        ) : (
          <MyReservationsTab />
        )}
      </main>
      <ContactUs />
    </div>
  );
}
