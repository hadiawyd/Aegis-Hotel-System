// Shared helpers for component tests.
import { render } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../components/ui/Toast';
import { ApiError } from '../lib/apiClient';

/** The seeded Admin of Hotel A (database/seed.sql, user 7). */
export const ADMIN = { userId: 7, name: 'Admin Hotel A', role: 'Admin', hotelId: 1 };

/**
 * Renders an admin child page the way AdminLayout does: inside the router and the
 * toast provider, with { admin } available from useOutletContext().
 */
export function renderAdminPage(page, { admin = ADMIN } = {}) {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ admin }} />}>
            <Route path="/" element={page} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

/** Builds the error that lib/apiClient throws for a non-2xx response. */
export function apiError(status, code, message, fieldErrors = {}) {
  return new ApiError({ status, code, message, fieldErrors });
}

/** A successful request() result: { data, meta, warnings }. */
export const ok = (data, { meta = null, warnings = [] } = {}) => ({ data, meta, warnings });
