// Guest screens: my bookings (status filter, cancellation window), the booking conflict message,
// and the room search location filter. The API client is mocked, so no network.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MyReservationsTab from '../MyReservationsTab';
import BookingModal from '../BookingModal';
import RoomBookingTab from '../RoomBookingTab';
import { ToastProvider } from '../../ui/Toast';
import { request } from '../../../lib/apiClient';
import { apiError, ok } from '../../../test/helpers';

vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const booking = (over) => ({
  bookingId: 1, hotelId: 1, roomId: 405, roomNumber: '101A', roomType: 'Double',
  startTime: hoursFromNow(48), endTime: hoursFromNow(51), status: 'Confirmed',
  paymentStatus: 'Pending', totalCost: 5481, ...over,
});

const renderWithToasts = (ui) => render(<ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider>);

describe('MyReservationsTab', () => {
  const BOOKINGS = [
    booking({ bookingId: 1, status: 'Confirmed', startTime: hoursFromNow(48), endTime: hoursFromNow(51) }),
    booking({ bookingId: 2, roomNumber: '102B', status: 'Confirmed', startTime: hoursFromNow(10), endTime: hoursFromNow(12) }),
    booking({ bookingId: 3, roomNumber: '205', status: 'Completed', startTime: hoursFromNow(-72), endTime: hoursFromNow(-70) }),
    booking({ bookingId: 4, roomNumber: '301A', status: 'Cancelled', startTime: hoursFromNow(-140), endTime: hoursFromNow(-138) }),
  ];

  beforeEach(() => {
    request.mockImplementation(async (path) => {
      if (path === '/bookings') return ok(BOOKINGS);
      if (path === '/hotels/1') return ok({ hotelId: 1, cancellationWindowHours: 24 });
      throw new Error(`unexpected request ${path}`);
    });
  });

  it('filters by status', async () => {
    const user = userEvent.setup();
    renderWithToasts(<MyReservationsTab />);
    expect(await screen.findByText(/Room 205/)).toBeInTheDocument();
    expect(screen.getByText(/Room 301A/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Completed' }));
    expect(screen.getByText(/Room 205/)).toBeInTheDocument();
    expect(screen.queryByText(/Room 301A/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Room 101A/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelled' }));
    expect(screen.getByText(/Room 301A/)).toBeInTheDocument();
    expect(screen.queryByText(/Room 205/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText(/Room 101A/)).toBeInTheDocument();
    expect(screen.getByText(/Room 205/)).toBeInTheDocument();
  });

  it('disables Cancel inside the hotel cancellation window and explains why', async () => {
    renderWithToasts(<MyReservationsTab />);
    expect(await screen.findByText(/Online cancellation closes 24 hours/)).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: 'Cancel Booking' });
    expect(buttons).toHaveLength(2);
    // booking 1 starts in 48 h (outside the 24 h window), booking 2 in 10 h (inside it)
    await waitFor(() => expect(buttons[0]).toBeEnabled());
    expect(buttons[1]).toBeDisabled();
  });
});

describe('BookingModal', () => {
  const room = { roomId: 405, roomNumber: '101A', roomType: 'Double', pricePerHour: 1500 };

  it('explains a ROOM_UNAVAILABLE conflict in plain words', async () => {
    const user = userEvent.setup();
    request.mockImplementation(async (path) => {
      if (path === '/bookings/quote') return ok({ roomCharge: 4500, serviceCharge: 225, tax: 756, totalCost: 5481 });
      throw apiError(409, 'ROOM_UNAVAILABLE', 'Room 405 is already booked for that slot.');
    });
    render(
      <BookingModal room={room} checkIn="2030-01-01T09:00:00Z" checkOut="2030-01-01T12:00:00Z" onClose={() => {}} onSuccess={() => {}} />
    );
    await screen.findByText(/5,481/);
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(await screen.findByText(/no longer available for the selected time range/i)).toBeInTheDocument();
  });
});

describe('RoomBookingTab location filter', () => {
  beforeEach(() => {
    request.mockImplementation(async (path, opts) => {
      if (path === '/hotels') return ok([{ hotelId: 1, location: 'Karachi' }, { hotelId: 2, location: 'Lahore' }, { hotelId: 3, location: 'Karachi' }]);
      if (path === '/rooms') return ok([], { meta: { page: 1, limit: 9, totalItems: 0, totalPages: 1 } });
      throw new Error(`unexpected request ${path} ${JSON.stringify(opts)}`);
    });
  });

  it('offers each city once and sends the chosen one to GET /rooms', async () => {
    const user = userEvent.setup();
    renderWithToasts(<RoomBookingTab onBookingCreated={() => {}} />);

    await user.click(screen.getByRole('button', { name: /show options/i }));
    const select = await screen.findByLabelText('Location');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Lahore' })).toBeInTheDocument());
    expect(screen.getAllByRole('option', { name: 'Karachi' })).toHaveLength(1);

    await user.selectOptions(select, 'Lahore');
    await waitFor(() => {
      const last = request.mock.calls.filter(([p]) => p === '/rooms').at(-1);
      expect(last[1].query.location).toBe('Lahore');
    });

    await user.selectOptions(select, 'All');
    await waitFor(() => {
      const last = request.mock.calls.filter(([p]) => p === '/rooms').at(-1);
      expect(last[1].query.location).toBeUndefined();
    });
  });
});
