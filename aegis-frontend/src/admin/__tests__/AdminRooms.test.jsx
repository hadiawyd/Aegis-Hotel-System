// SCRUM-81 — a room with upcoming bookings can't be deleted; the Admin sees why.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminRooms from '../AdminRooms';
import { request } from '../../lib/apiClient';
import { apiError, ok, renderAdminPage } from '../../test/helpers';

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const ROOMS = [
  { roomId: 405, hotelId: 1, roomNumber: '101A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: 'Sea-facing double room.' },
  { roomId: 406, hotelId: 1, roomNumber: '102A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: '' },
];
const META = { page: 1, limit: 10, totalItems: 2, totalPages: 1, isMore: false };

async function deleteRoom(user, roomNumber) {
  const table = await screen.findByRole('table');
  const tr = within(table).getByText(roomNumber).closest('tr');
  await user.click(within(tr).getByRole('button', { name: 'Delete' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete room' }));
}

describe('AdminRooms — delete', () => {
  beforeEach(() => {
    request.mockImplementation(async (path, opts = {}) => {
      if (path === '/rooms' && !opts.method) return ok(ROOMS, { meta: META });
      if (path === '/rooms/405' && opts.method === 'DELETE') {
        throw apiError(409, 'ROOM_HAS_UPCOMING_BOOKINGS', 'Room 101A has upcoming bookings and cannot be deleted.');
      }
      if (path === '/rooms/406' && opts.method === 'DELETE') return ok({ message: 'Room deleted.' });
      throw new Error(`Unexpected request: ${opts.method ?? 'GET'} ${path}`);
    });
  });

  it('explains ROOM_HAS_UPCOMING_BOOKINGS (409) in a banner and keeps the room', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminRooms />);

    await deleteRoom(user, '101A');

    expect(
      await screen.findByText(/Room 101A has upcoming bookings, so it can't be deleted yet\. Cancel or complete those bookings first\./)
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('101A')).toBeInTheDocument();
  });

  it('deletes a room without upcoming bookings', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminRooms />);

    await deleteRoom(user, '102A');

    expect(request).toHaveBeenCalledWith('/rooms/406', { method: 'DELETE' });
    expect(await screen.findByText('Room 102A deleted.')).toBeInTheDocument();
  });
});
