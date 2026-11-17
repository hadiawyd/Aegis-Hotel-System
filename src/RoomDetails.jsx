import { Link, useParams } from "react-router-dom";
import PlaceholderPage from "../components/PlaceholderPage";

export default function RoomDetails() {
  const { roomId } = useParams();
  return (
    <PlaceholderPage title={`Room Details (#${roomId})`} description="Photos, amenities, price, availability.">
      <Link
        to="/bookings"
        className="mt-6 inline-block rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
      >
        Book this room
      </Link>
    </PlaceholderPage>
  );
}
