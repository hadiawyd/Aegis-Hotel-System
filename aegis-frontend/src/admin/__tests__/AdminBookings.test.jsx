// SCRUM-80 — component tests for the Admin Bookings console (AdminBookings.jsx).
// Every override action, plus each 409 the API can return for it.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminBookings from '../AdminBookings';
import { request } from '../../lib/apiClient';
import { apiError, ok, renderAdminPage } from '../../test/helpers';

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const HOUR = 3600 * 1000;
const at = (hoursFromNow) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

const booking = (overrides) => ({
  hotelId: 1,
  roomId: 405,
  roomNumber: '101A',
  roomType: 'Double',
  currency: 'PKR',
  guest: { guestId: 102, name: 'Bilal Ahmed', phone: '03211234567' },
  ...overrides,
});

// One booking per starting state the console offers actions for.
const UPCOMING = booking({ bookingId: 5042, status: 'Confirmed', paymentStatus: 'Pending', totalCost: 5481, startTime: at(48), endTime: at(51) });
const STARTED = booking({ bookingId: 5035, status: 'Confirmed', paymentStatus: 'Pending', totalCost: 2436, startTime: at(-1), endTime: at(1) });
const IN_HOUSE = booking({ bookingId: 5038, status: 'CheckedIn', paymentStatus: 'Paid', totalCost: 3654, startTime: at(-1), endTime: at(2) });

let rows;

function mockApi(overrides = {}) {
  request.mockImplementation(async (path, opts = {}) => {
    const key = `${opts.method ?? 'GET'} ${path}`;
    if (overrides[key]) return overrides[key](opts);
    if (key === 'GET /rooms') return ok([{ roomId: 405, roomNumber: '101A', roomType: 'Double' }]);
    if (key === 'GET /bookings') {
      return ok(rows, { meta: { page: 1, limit: 10, totalItems: rows.length, totalPages: 1, isMore: false } });
    }
    throw new Error(`Unexpected request: ${key}`);
  });
}

/** The desktop table row for a booking (the mobile cards repeat the same buttons). */
async function row(bookingId) {
  const table = await screen.findByRole('table');
  return within(table).getByText(`#${bookingId}`).closest('tr');
}

const dialog = () => screen.getByRole('dialog');

beforeEach(() => {
  rows = [UPCOMING, STARTED, IN_HOUSE];
  mockApi();
});

describe('AdminBookings — loading', () => {
  it('lists the hotel bookings with status and payment badges', async () => {
    renderAdminPage(<AdminBookings />);
    const r = await row(5042);
    expect(within(r).getByText('Bilal Ahmed')).toBeInTheDocument();
    expect(within(r).getByText('Confirmed')).toBeInTheDocument();
    expect(within(r).getByText('Pending')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/bookings', expect.objectContaining({ query: expect.objectContaining({ page: 1, limit: 10 }) }));
  });

  it('shows the error and a retry button when the list fails to load', async () => {
    request.mockImplementation(async (path) => {
      if (path === '/bookings') throw apiError(503, 'SERVICE_UNAVAILABLE', 'Service unavailable. Please try again in a moment.');
      return ok([]);
    });
    renderAdminPage(<AdminBookings />);
    expect(await screen.findByText('Service unavailable. Please try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('AdminBookings — status changes', () => {
  it('checks a guest in', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5042/status': async ({ body }) => ok({ ...UPCOMING, status: body.status }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Check in' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Check in' }));

    expect(request).toHaveBeenCalledWith('/bookings/5042/status', { method: 'PUT', body: { status: 'CheckedIn' } });
    expect(await screen.findByText('Booking #5042 is now checked in.')).toBeInTheDocument();
    expect(within(await row(5042)).getByText('Checked in')).toBeInTheDocument();
  });

  it('completes a checked-in stay', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5038/status': async () => ok({ ...IN_HOUSE, status: 'Completed' }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5038)).getByRole('button', { name: 'Complete' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Complete' }));

    expect(request).toHaveBeenCalledWith('/bookings/5038/status', { method: 'PUT', body: { status: 'Completed' } });
    expect(await screen.findByText('Booking #5038 is now completed.')).toBeInTheDocument();
  });

  it('only allows no-show after the start time has passed', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5035/status': async () => ok({ ...STARTED, status: 'NoShow' }),
    });
    renderAdminPage(<AdminBookings />);

    expect(within(await row(5042)).getByRole('button', { name: 'No-show' })).toBeDisabled();

    await user.click(within(await row(5035)).getByRole('button', { name: 'No-show' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Mark no-show' }));

    expect(request).toHaveBeenCalledWith('/bookings/5035/status', { method: 'PUT', body: { status: 'NoShow' } });
    expect(await screen.findByText('Booking #5035 is now no-show.')).toBeInTheDocument();
  });

  it('shows INVALID_STATUS_TRANSITION (409) in the dialog and reloads the list', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5042/status': async () => {
        throw apiError(409, 'INVALID_STATUS_TRANSITION', 'Cannot change a Cancelled booking to CheckedIn.');
      },
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Check in' }));
    const loadsBefore = request.mock.calls.filter(([p]) => p === '/bookings').length;
    await user.click(within(dialog()).getByRole('button', { name: 'Check in' }));

    expect(await within(dialog()).findByText('Cannot change a Cancelled booking to CheckedIn.')).toBeInTheDocument();
    await waitFor(() =>
      expect(request.mock.calls.filter(([p]) => p === '/bookings').length).toBeGreaterThan(loadsBefore)
    );
  });
});

describe('AdminBookings — cancel', () => {
  it('requires a reason before cancelling', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel booking' }));

    expect(within(dialog()).getByText('A reason is required when an Admin cancels a booking.')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/bookings/5042/cancel', expect.anything());
  });

  it('cancels with the reason and frees the slot', async () => {
    const user = userEvent.setup();
    mockApi({
      'POST /bookings/5042/cancel': async () => ok({ ...UPCOMING, status: 'Cancelled' }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Cancel' }));
    await user.type(within(dialog()).getByLabelText('Reason (required)'), '  Guest called to cancel  ');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel booking' }));

    expect(request).toHaveBeenCalledWith('/bookings/5042/cancel', { method: 'POST', body: { reason: 'Guest called to cancel' } });
    expect(await screen.findByText('Booking #5042 cancelled. The slot is free again.')).toBeInTheDocument();
    expect(within(await row(5042)).getByText('Cancelled')).toBeInTheDocument();
  });

  it('shows a refund warning returned by the API', async () => {
    const user = userEvent.setup();
    rows = [{ ...UPCOMING, paymentStatus: 'Paid' }];
    mockApi({
      'POST /bookings/5042/cancel': async () =>
        ok({ ...UPCOMING, status: 'Cancelled', paymentStatus: 'Paid' }, { warnings: ['This booking was already paid. An Admin must record the refund.'] }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Cancel' }));
    await user.type(within(dialog()).getByLabelText('Reason (required)'), 'Overbooked');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel booking' }));

    expect(await screen.findByText('This booking was already paid. An Admin must record the refund.')).toBeInTheDocument();
  });

  it('shows BOOKING_NOT_CANCELLABLE (409) in the dialog', async () => {
    const user = userEvent.setup();
    mockApi({
      'POST /bookings/5042/cancel': async () => {
        throw apiError(409, 'BOOKING_NOT_CANCELLABLE', 'A CheckedIn booking cannot be cancelled.');
      },
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Cancel' }));
    await user.type(within(dialog()).getByLabelText('Reason (required)'), 'Duplicate');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel booking' }));

    expect(await within(dialog()).findByText('A CheckedIn booking cannot be cancelled.')).toBeInTheDocument();
  });
});

describe('AdminBookings — payments', () => {
  it('rejects an amount that differs from the booking total', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Record payment' }));
    await user.type(within(dialog()).getByLabelText('Amount (PKR)'), '5000');
    await user.click(within(dialog()).getByRole('button', { name: 'Record payment' }));

    expect(within(dialog()).getByText(/Amount must equal the booking total/)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/bookings/5042/payment', expect.anything());
  });

  it('records a cash payment with the booking total and a note', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5042/payment': async () => ok({ ...UPCOMING, paymentStatus: 'Paid' }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Record payment' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Use booking total' }));
    await user.type(within(dialog()).getByLabelText('Note (optional)'), 'Receipt R-1002');
    await user.click(within(dialog()).getByRole('button', { name: 'Record payment' }));

    expect(request).toHaveBeenCalledWith('/bookings/5042/payment', {
      method: 'PUT',
      body: { paymentStatus: 'Paid', amount: 5481, note: 'Receipt R-1002' },
    });
    expect(await screen.findByText('Cash payment recorded for booking #5042.')).toBeInTheDocument();
    expect(within(await row(5042)).getByText('Paid')).toBeInTheDocument();
  });

  it('records a refund on a paid booking', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5038/payment': async () => ok({ ...IN_HOUSE, paymentStatus: 'Refunded' }),
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5038)).getByRole('button', { name: 'Record refund' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Use booking total' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Record refund' }));

    expect(request).toHaveBeenCalledWith('/bookings/5038/payment', {
      method: 'PUT',
      body: { paymentStatus: 'Refunded', amount: 3654 },
    });
    expect(await screen.findByText('Refund recorded for booking #5038.')).toBeInTheDocument();
  });

  it('shows INVALID_PAYMENT_TRANSITION (409) in the dialog', async () => {
    const user = userEvent.setup();
    mockApi({
      'PUT /bookings/5042/payment': async () => {
        throw apiError(409, 'INVALID_PAYMENT_TRANSITION', 'Cannot mark a Paid payment as Paid for a Confirmed booking.');
      },
    });
    renderAdminPage(<AdminBookings />);

    await user.click(within(await row(5042)).getByRole('button', { name: 'Record payment' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Use booking total' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Record payment' }));

    expect(await within(dialog()).findByText('Cannot mark a Paid payment as Paid for a Confirmed booking.')).toBeInTheDocument();
  });
});
