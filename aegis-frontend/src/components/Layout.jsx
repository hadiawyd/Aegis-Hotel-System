import { NavLink, Outlet, Link } from "react-router-dom";

const links = [
  { to: "/", label: "Home", end: true },
  { to: "/bookings", label: "My Bookings" },
  { to: "/profile", label: "Profile" },
  { to: "/admin", label: "Admin" },
  { to: "/login", label: "Login" },
];

export default function Layout() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-xl font-bold">Aegis</Link>
          <ul className="flex gap-4">
            {links.map(({ to, label, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    isActive ? "font-semibold text-blue-600" : "text-gray-600 hover:text-gray-900"
                  }
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
