// Guest review: 1-5 stars and an optional comment of up to 1000 characters.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewModal from '../ReviewModal';
import { ToastProvider } from '../../ui/Toast';
import { request } from '../../../lib/apiClient';
import { apiError, ok } from '../../../test/helpers';

vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal()),
  request: vi.fn(),
}));

const BOOKING = { bookingId: 5030, roomNumber: '301A' };
const setup = () => {
  const onSubmitted = vi.fn();
  const onClose = vi.fn();
  render(
    <ToastProvider>
      <ReviewModal booking={BOOKING} onClose={onClose} onSubmitted={onSubmitted} />
    </ToastProvider>
  );
  return { onSubmitted, onClose, user: userEvent.setup() };
};

beforeEach(() => {
  request.mockResolvedValue(ok({ reviewId: 1 }));
});

describe('ReviewModal', () => {
  it('sends the chosen star rating and the comment', async () => {
    const { user, onSubmitted, onClose } = setup();
    await user.click(screen.getByRole('button', { name: /★ 4/ }));
    await user.type(screen.getByLabelText('Comment'), '  Spotless room.  ');
    await user.click(screen.getByRole('button', { name: 'Submit Review' }));

    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(5030));
    expect(request).toHaveBeenCalledWith('/bookings/5030/reviews', {
      method: 'POST', body: { rating: 4, comment: 'Spotless room.' },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('allows a rating with no comment (the API treats the comment as optional)', async () => {
    const { user, onSubmitted } = setup();
    await user.click(screen.getByRole('button', { name: 'Submit Review' }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    expect(request.mock.calls[0][1].body).toEqual({ rating: 5, comment: '' });
  });

  it('accepts a full 1000 character comment', async () => {
    const { user } = setup();
    expect(screen.getByLabelText('Comment')).toHaveAttribute('maxLength', '1000');
    await user.click(screen.getByRole('button', { name: 'Submit Review' }));
    await waitFor(() => expect(request).toHaveBeenCalled());
  });

  it('shows "Already reviewed" for REVIEW_ALREADY_EXISTS', async () => {
    request.mockImplementation(async () => { throw apiError(409, 'REVIEW_ALREADY_EXISTS', 'This booking already has a review.'); });
    const { user, onSubmitted } = setup();
    await user.click(screen.getByRole('button', { name: 'Submit Review' }));
    expect(await screen.findByText('Already reviewed.')).toBeInTheDocument();
    expect(onSubmitted).toHaveBeenCalledWith(5030);
  });

  it('shows the server message (not "Already reviewed") for REVIEW_NOT_ALLOWED', async () => {
    request.mockImplementation(async () => { throw apiError(409, 'REVIEW_NOT_ALLOWED', 'Only a Completed booking can be reviewed.'); });
    const { user, onSubmitted } = setup();
    await user.click(screen.getByRole('button', { name: 'Submit Review' }));
    expect(await screen.findByText('Only a Completed booking can be reviewed.')).toBeInTheDocument();
    expect(screen.queryByText('Already reviewed.')).not.toBeInTheDocument();
    expect(onSubmitted).not.toHaveBeenCalled();
  });
});
