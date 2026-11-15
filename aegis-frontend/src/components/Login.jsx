import { Link } from 'react-router-dom';

export default function Login() {
  return (
    // The light gray background covering the whole screen
    <div className="min-h-screen bg-gray-100 flex items-center justify-center">
      
      {/* The white card in the center */}
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200 w-full max-w-md">
        
        <h2 className="text-2xl font-bold mb-6 text-center text-blue-600">Login to Aegis</h2>
        
        <form className="space-y-4">
          {/* Email Input */}
          <div>
            <label className="block text-sm text-gray-600 mb-1">Email Address</label>
            <input 
              type="email" 
              className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500"
              placeholder="Enter your email"
            />
          </div>

          {/* Password Input */}
          <div>
            <label className="block text-sm text-gray-600 mb-1">Password</label>
            <input 
              type="password" 
              className="w-full border border-gray-300 rounded-md p-2 focus:outline-none focus:border-blue-500"
              placeholder="Enter your password"
            />
          </div>

          {/* Solid Blue Submit Button */}
          <button 
            type="submit" 
            className="w-full bg-blue-600 text-white font-semibold py-2 rounded-md hover:bg-blue-700 transition"
          >
            Login
          </button>
        </form>

        <p className="mt-4 text-sm text-center text-gray-600">
          Need an account? <Link to="/register" className="text-blue-600 hover:underline">Register</Link>
        </p>
      </div>
    </div>
  );
}