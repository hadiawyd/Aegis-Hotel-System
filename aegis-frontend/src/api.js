export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

// Set VITE_USE_MOCK=true in aegis-frontend/.env.local to use the in-browser
// mock API (src/lib/mockApi.js) while backend endpoints are still being built.
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

const TOKEN_KEY = 'aegis_token';
const USER_KEY = 'aegis_user';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

// Session user: { userId, role, hotelId, name }. Saved at login so admin
// screens know which hotel they manage without an extra request.
export const getSessionUser = () => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
};
export const setSessionUser = (user) =>
  localStorage.setItem(USER_KEY, JSON.stringify(user));
