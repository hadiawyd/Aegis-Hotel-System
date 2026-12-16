// SCRUM-79 — Admin Reviews page.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminReviews from '../AdminReviews';
import { request } from '../../lib/apiClient';
import { ok, renderAdminPage } from '../../test/helpers';

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const REVIEWS = [
  { reviewId: 2, bookingId: 5031, hotelId: 1, rating: 4, comment: 'Great location.', guestName: 'Ayesha Khan', createdAt: '2026-12-10T09:30:00Z' },
  { reviewId: 1, bookingId: 5030, hotelId: 1, rating: 5, comment: null, guestName: 'Bilal Ahmed', createdAt: '2026-12-09T09:30:00Z' },
];

beforeEach(() => {
  request.mockImplementation(async (path, { query }) => {
    const rows = query.rating ? REVIEWS.filter((r) => r.rating === Number(query.rating)) : REVIEWS;
    return ok(rows, { meta: { page: query.page, limit: 10, totalItems: 25, totalPages: 3, isMore: query.page < 3 } });
  });
});

describe('AdminReviews', () => {
  it('lists reviews with stars, guest and booking', async () => {
    renderAdminPage(<AdminReviews />);
    expect(await screen.findByText('Great location.')).toBeInTheDocument();
    expect(screen.getByLabelText('4 out of 5 stars')).toBeInTheDocument();
    expect(screen.getByText(/Booking #5031/)).toBeInTheDocument();
    expect(screen.getByText('No comment left.')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/reviews', { query: { page: 1, limit: 10, rating: '' } });
  });

  it('filters by rating and goes back to page 1', async () => {
    const user = userEvent.setup();
    renderAdminPage(<AdminReviews />);
    await screen.findByText('Great location.');

    await user.click(screen.getByRole('button', { name: 'Next ›' }));
    expect(request).toHaveBeenLastCalledWith('/reviews', { query: { page: 2, limit: 10, rating: '' } });

    await user.selectOptions(screen.getByLabelText('Rating'), '5');
    expect(request).toHaveBeenLastCalledWith('/reviews', { query: { page: 1, limit: 10, rating: '5' } });
    await waitFor(() => expect(screen.queryByText('Great location.')).not.toBeInTheDocument());
    expect(await screen.findByText('Bilal Ahmed')).toBeInTheDocument();
    expect(screen.queryByText('Great location.')).not.toBeInTheDocument();
  });

  it('warns when the server ignores the rating filter', async () => {
    const user = userEvent.setup();
    request.mockImplementation(async () => ok(REVIEWS, { meta: { page: 1, limit: 10, totalItems: 2, totalPages: 1, isMore: false } }));
    renderAdminPage(<AdminReviews />);
    await screen.findByText('Great location.');

    await user.selectOptions(screen.getByLabelText('Rating'), '5');
    expect(await screen.findByText(/doesn't support filtering by rating yet/)).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    request.mockImplementation(async () => ok([], { meta: { page: 1, limit: 10, totalItems: 0, totalPages: 0, isMore: false } }));
    renderAdminPage(<AdminReviews />);
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
  });
});
