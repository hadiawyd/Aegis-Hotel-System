import { Outlet, Link } from 'react-router-dom';
import { useState } from 'react';

export default function Layout() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <div className="flex flex-col min-h-screen">
      {/* Sticky Navigation Bar */}
      <nav className="sticky top-0 z-50 bg-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <Link to="/" className="text-2xl font-bold text-blue-600">Aegis</Link>
            
            {/* Desktop Menu */}
            <div className="hidden md:flex space-x-8">
              <Link to="/" className="text-gray-600 hover:text-blue-600 font-medium">Home</Link>
              <Link to="/login" className="text-gray-600 hover:text-blue-600 font-medium">Login</Link>
            </div>

            {/* Mobile Menu Hamburger Button */}
            <div className="md:hidden">
              <button 
                onClick={() => setIsMenuOpen(!isMenuOpen)} 
                className="text-gray-600 focus:outline-none p-2"
              >
                {/* Simple Hamburger Icon */}
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" 
                        d={isMenuOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {isMenuOpen && (
          <div className="md:hidden bg-white border-t">
            <div className="px-2 pt-2 pb-3 space-y-1">
              <Link to="/" className="block px-3 py-2 text-gray-600 hover:bg-gray-50 rounded-md">Home</Link>
              <Link to="/login" className="block px-3 py-2 text-gray-600 hover:bg-gray-50 rounded-md">Login</Link>
            </div>
          </div>
        )}
      </nav>

      {/* Main Content Area (Dynamic based on route) */}
      <main className="flex-grow bg-slate-50">
        <Outlet />
      </main>

      {/* Global Footer */}
      <footer className="bg-gray-900 text-white py-6 text-center text-sm">
        <p>&copy; {new Date().getFullYear()} Aegis Hotel Management System. Team H.A.R.B.</p>
      </footer>
    </div>
  );
}