// SCRUM-78 — Admin Hotel Settings page.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminHotelSettings from '../AdminHotelSettings';
import { request } from '../../lib/apiClient';
import { apiError, ok, renderAdminPage } from '../../test/helpers';

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const HOTEL = {
  hotelId: 1, name: 'Pearl Continental', location: 'Karachi',
  description: '5-star hotel in the heart of the city.', contactNumber: '02135660000',
  policies: 'Check-in from 2 PM. No smoking in rooms.',
  cancellationWindowHours: 24, serviceChargePercent: 5, taxPercent: 16,
};

beforeEach(() => {
  request.mockImplementation(async (path, opts = {}) => {
    if (path === '/hotels/1' && !opts.method) return ok(HOTEL);
    if (path === '/hotels/1' && opts.method === 'PUT') return ok({ ...HOTEL, ...opts.body });
    throw new Error(`Unexpected request: ${opts.method ?? 'GET'} ${path}`);
  });
});

describe('AdminHotelSettings', () => {
  it("loads the Admin's own hotel and shows the price example", async () => {
    renderAdminPage(<AdminHotelSettings />);
    expect(await screen.findByLabelText('Hotel name')).toHaveValue('Pearl Continental');
    expect(screen.getByLabelText('Tax (%)')).toHaveValue(16);
    expect(request).toHaveBeenCalledWith('/hotels/1');
    // 3 h x 1,500 = 4,500 + 5% service (225) + 16% tax on 4,725 (756) = 5,481
    expect(screen.getByText('PKR 5,481')).toBeInTheDocument();
  });

  it('sends only the changed fields', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminHotelSettings />);
    const hours = await screen.findByLabelText('Cancellation window (hours)');

    await user.clear(hours);
    await user.type(hours, '48');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(request).toHaveBeenCalledWith('/hotels/1', { method: 'PUT', body: { cancellationWindowHours: 48 } });
    expect(await screen.findByText('Hotel settings saved.')).toBeInTheDocument();
  });

  it('blocks out-of-range values before sending', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminHotelSettings />);
    const tax = await screen.findByLabelText('Tax (%)');
    const hours = screen.getByLabelText('Cancellation window (hours)');

    await user.clear(tax);
    await user.type(tax, '120');
    await user.clear(hours);
    await user.type(hours, '200');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(screen.getByText('Tax must be from 0 to 100.')).toBeInTheDocument();
    expect(screen.getByText('Whole hours from 0 to 168 (7 days).')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/hotels/1', expect.objectContaining({ method: 'PUT' }));
  });

  it('shows field errors returned by the API', async () => {
    const user = userEvent.setup();
    request.mockImplementation(async (path, opts = {}) => {
      if (!opts.method) return ok(HOTEL);
      throw apiError(422, 'VALIDATION_ERROR', 'Validation failed.', { contactNumber: 'Contact number is not valid.' });
    });
    renderAdminPage(<AdminHotelSettings />);
    const phone = await screen.findByLabelText('Contact number');

    await user.clear(phone);
    await user.type(phone, '0300 1234567');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Contact number is not valid.')).toBeInTheDocument();
  });

  it('keeps Save disabled until something changes', async () => {
    renderAdminPage(<AdminHotelSettings />);
    expect(await screen.findByRole('button', { name: 'Save settings' })).toBeDisabled();
  });
});
