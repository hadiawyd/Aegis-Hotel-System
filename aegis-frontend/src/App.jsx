import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./components/Login";
import Register from "./components/Register";
import Profile from "./components/Profile";
import GuestDashboard from "./components/guest/GuestDashboard";
import AdminLayout from "./admin/AdminLayout";
import AdminBookings from "./admin/AdminBookings";
import AdminRooms from "./admin/AdminRooms";
import AdminAmenities from "./admin/AdminAmenities";
import AdminReviews from "./admin/AdminReviews";
import AdminHotelSettings from "./admin/AdminHotelSettings";
import { ToastProvider } from "./components/ui/Toast";
import { getSessionUser, getToken } from "./api";
import HotelsPage from "./components/public/HotelsPage";
import HotelDetailsPage from "./components/public/HotelDetailsPage";
import RoomDetailsPage from "./components/public/RoomDetailsPage";

function homeFor() {
  if (!getToken()) return "/login";
  return getSessionUser()?.role === "Admin" ? "/admin" : "/dashboard";
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to={homeFor()} replace />} />
        <Route path="/hotels" element={<HotelsPage />} />
        <Route path="/hotels/:hotelId" element={<HotelDetailsPage />} />
        <Route path="/rooms/:roomId" element={<RoomDetailsPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/dashboard" element={<GuestDashboard />} />

          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminBookings />} />
            <Route path="rooms" element={<AdminRooms />} />
            <Route path="amenities" element={<AdminAmenities />} />
            <Route path="reviews" element={<AdminReviews />} />
            <Route path="hotel" element={<AdminHotelSettings />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
