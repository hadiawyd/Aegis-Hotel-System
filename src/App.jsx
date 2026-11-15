import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';

// Temporary placeholder components
const HomePlaceholder = () => (
  <div className="flex h-full items-center justify-center py-20">
    <h2 className="text-3xl font-bold text-gray-700">Dashboard / Home Screen</h2>
  </div>
);

const LoginPlaceholder = () => (
  <div className="flex h-full items-center justify-center py-20">
    <h2 className="text-3xl font-bold text-blue-600">Login Form Will Go Here</h2>
  </div>
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePlaceholder />} />
          <Route path="login" element={<LoginPlaceholder />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}