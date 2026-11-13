import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Redirects the empty root URL to the login page automatically */}
        <Route path="/" element={<Navigate to="/login" />} />
        
        {/* Your Sprint 1 UI Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Routes>
    </BrowserRouter>
  );
}