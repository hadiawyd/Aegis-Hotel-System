// SCRUM-58 — Admin Amenities page.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAmenities from '../AdminAmenities';
import { request } from '../../lib/apiClient';
import { apiError, ok, renderAdminPage } from '../../test/helpers';

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const ICONS = 'https://api.aegis.pk/assets/icons/';
let list;

beforeEach(() => {
  list = [
    { amenityId: 1, hotelId: 1, name: 'Free Wi-Fi', description: 'High-speed Wi-Fi in all rooms.', iconUrl: `${ICONS}wifi.svg` },
    { amenityId: 3, hotelId: 1, name: 'Parking', description: 'Free secure parking.', iconUrl: `${ICONS}parking.svg` },
  ];
  request.mockImplementation(async (path, opts = {}) => {
    const key = `${opts.method ?? 'GET'} ${path}`;
    if (key === 'GET /hotels/1/amenities') return ok(list);
    if (key === 'POST /hotels/1/amenities') {
      list = [...list, { amenityId: 100, hotelId: 1, ...opts.body }];
      return ok(list.at(-1));
    }
    if (key === 'PUT /amenities/3') return ok({ ...list[1], ...opts.body });
    if (key === 'DELETE /amenities/3') {
      list = list.filter((a) => a.amenityId !== 3);
      return ok({ message: 'Amenity deleted.' });
    }
    throw new Error(`Unexpected request: ${key}`);
  });
});

const dialog = () => screen.getByRole('dialog');

async function openAdd(user) {
  await screen.findByText('Free Wi-Fi');
  await user.click(screen.getAllByRole('button', { name: '+ Add amenity' })[0]);
}

describe('AdminAmenities', () => {
  it("lists the hotel's amenities", async () => {
    renderAdminPage(<AdminAmenities />);
    expect(await screen.findByText('Free Wi-Fi')).toBeInTheDocument();
    expect(screen.getByText('Free secure parking.')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/hotels/1/amenities', expect.anything());
  });

  it('adds an amenity with trimmed values', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminAmenities />);
    await openAdd(user);

    await user.type(within(dialog()).getByLabelText('Name'), '  Swimming Pool ');
    await user.type(within(dialog()).getByLabelText('Icon URL (optional)'), `${ICONS}pool.svg`);
    await user.click(within(dialog()).getByRole('button', { name: 'Add amenity' }));

    expect(request).toHaveBeenCalledWith('/hotels/1/amenities', {
      method: 'POST',
      body: { name: 'Swimming Pool', description: null, iconUrl: `${ICONS}pool.svg` },
    });
    expect(await screen.findByText('Swimming Pool added.')).toBeInTheDocument();
  });

  it('rejects an icon URL outside the allowed folder before sending', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminAmenities />);
    await openAdd(user);

    await user.type(within(dialog()).getByLabelText('Name'), 'Gym');
    await user.type(within(dialog()).getByLabelText('Icon URL (optional)'), 'https://example.com/gym.svg');
    await user.click(within(dialog()).getByRole('button', { name: 'Add amenity' }));

    expect(within(dialog()).getByText(`Icon URL must start with ${ICONS}`)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/hotels/1/amenities', expect.objectContaining({ method: 'POST' }));
  });

  it('catches a duplicate name (any case) before sending', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminAmenities />);
    await openAdd(user);

    await user.type(within(dialog()).getByLabelText('Name'), 'free wi-fi');
    await user.click(within(dialog()).getByRole('button', { name: 'Add amenity' }));

    expect(within(dialog()).getByText('Your hotel already has an amenity with this name.')).toBeInTheDocument();
  });

  it('puts a server 409 on the name field and a server 422 on the icon field', async () => {
    const user = userEvent.setup();
    request.mockImplementation(async (path, opts = {}) => {
      if (!opts.method) return ok(list);
      if (opts.body.name === 'Gym') {
        throw apiError(409, 'AMENITY_NAME_EXISTS', 'An amenity with this name already exists in this hotel.', { name: 'Amenity name already exists.' });
      }
      throw apiError(422, 'VALIDATION_ERROR', 'Validation failed.', { iconUrl: 'Icon file not found.' });
    });
    renderAdminPage(<AdminAmenities />);
    await openAdd(user);

    await user.type(within(dialog()).getByLabelText('Name'), 'Gym');
    await user.click(within(dialog()).getByRole('button', { name: 'Add amenity' }));
    expect(await within(dialog()).findByText('Amenity name already exists.')).toBeInTheDocument();

    await user.clear(within(dialog()).getByLabelText('Name'));
    await user.type(within(dialog()).getByLabelText('Name'), 'Spa');
    await user.type(within(dialog()).getByLabelText('Icon URL (optional)'), `${ICONS}spa.svg`);
    await user.click(within(dialog()).getByRole('button', { name: 'Add amenity' }));
    expect(await within(dialog()).findByText('Icon file not found.')).toBeInTheDocument();
  });

  it('sends only the changed fields when editing', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminAmenities />);
    const item = (await screen.findByText('Parking')).closest('li');

    await user.click(within(item).getByRole('button', { name: 'Edit' }));
    await user.clear(within(dialog()).getByLabelText('Description (optional)'));
    await user.type(within(dialog()).getByLabelText('Description (optional)'), 'Valet parking 24/7.');
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    expect(request).toHaveBeenCalledWith('/amenities/3', { method: 'PUT', body: { description: 'Valet parking 24/7.' } });
  });

  it('deletes an amenity after confirmation', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminAmenities />);
    const item = (await screen.findByText('Parking')).closest('li');

    await user.click(within(item).getByRole('button', { name: 'Delete' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Delete amenity' }));

    expect(request).toHaveBeenCalledWith('/amenities/3', { method: 'DELETE' });
    expect(await screen.findByText('Parking removed.')).toBeInTheDocument();
  });
});
