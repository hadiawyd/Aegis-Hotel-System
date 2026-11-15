import { Link } from 'react-router-dom';

export default function Register() {
  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center py-10">
      
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-2xl">
        <h2 className="text-2xl font-bold mb-6 text-center text-blue-600">Create an Account</h2>
        
        <form className="space-y-4">
          
          {/* Top Row: First & Last Name */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">First Name</label>
              <input type="text" className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Last Name</label>
              <input type="text" className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          {/* Middle Row: Email & CNIC */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Email Address</label>
              <input type="email" className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">CNIC (13 Digits)</label>
              <input 
                type="text" 
                maxLength="13" 
                pattern="\d{13}" 
                title="Please enter exactly 13 digits without dashes"
                className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" 
                placeholder="1234567890123"
                required
              />
            </div>
          </div>

          {/* Bottom Row: Passwords */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Password</label>
              <input type="password" className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Confirm Password</label>
              <input type="password" className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <button 
            type="submit" 
            className="w-full bg-blue-600 text-white font-semibold py-2 rounded-md hover:bg-blue-700 transition mt-6"
          >
            Register
          </button>
        </form>
        
        <p className="mt-4 text-sm text-center text-gray-600">
          Already have an account? <Link to="/login" className="text-blue-600 hover:underline">Login</Link>
        </p>
      </div>
    </div>
  );
}