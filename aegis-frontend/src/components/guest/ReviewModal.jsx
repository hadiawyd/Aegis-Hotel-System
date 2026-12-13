import { useState } from "react";
import { request } from "../../lib/apiClient";
import { useToast } from "../ui/Toast";

export default function ReviewModal({ booking, onClose, onSubmitted }) {
  const toast = useToast();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!booking) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      await request(`/bookings/${booking.bookingId}/reviews`, {
        method: "POST",
        body: {
          rating: Number(rating),
          comment: comment.trim(),
        },
      });

      toast.success("Thank you for your review!");
      onSubmitted(booking.bookingId);
      onClose();
    } catch (err) {
      if (err.code === "REVIEW_ALREADY_EXISTS") {
        setError("Already reviewed.");
        toast.info("This booking has already been reviewed.");
        onSubmitted(booking.bookingId);
      } else {
        // covers REVIEW_NOT_ALLOWED (booking not Completed) and 422 validation messages
        setError(err.fieldErrors?.rating || err.fieldErrors?.comment || err.message || "Failed to submit review.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-bold text-slate-800">
            Leave a Review — Room {booking.roomNumber || booking.roomId}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Rating (1–5 Stars)
            </label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setRating(star)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                    rating >= star
                      ? "border-amber-400 bg-amber-50 text-amber-600"
                      : "border-slate-200 text-slate-400"
                  }`}
                >
                  ★ {star}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <label htmlFor="review-comment" className="font-semibold uppercase text-slate-600">
                Comment
              </label>
              <span className="text-slate-400">{comment.length} / 1000</span>
            </div>
            <textarea
              id="review-comment"
              rows={4}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your experience..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Review"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
