import { Link } from "react-router-dom";
import PlaceholderPage from "../components/PlaceholderPage";

export default function Home() {
  return (
    <PlaceholderPage title="Home / Search" description="Search and browse available rooms.">
      <div className="mt-6">
        <p className="mb-2 text-sm text-gray-500">Sample results (placeholder):</p>
        <ul className="flex gap-3">
          {[1, 2, 3].map((id) => (
            <li key={id}>
              <Link
                to={`/rooms/${id}`}
                className="block rounded border bg-white px-4 py-2 hover:bg-gray-100"
              >
                Room {id}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </PlaceholderPage>
  );
}
