const SIZES = { sm: 'h-4 w-4 border-2', md: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-4' };

/** Small rotating ring. Inherits text colour, so it works inside buttons. */
export default function Spinner({ size = 'sm', className = '', label = 'Loading' }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block animate-spin rounded-full border-current border-r-transparent ${SIZES[size]} ${className}`}
    />
  );
}

/** Centred spinner + message for whole-section loading states. */
export function LoadingBlock({ message = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-gray-500">
      <Spinner size="lg" className="text-blue-600" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

/** Button that shows a spinner and disables itself while `loading`. */
export function LoadingButton({ loading, loadingText, children, className = '', disabled, ...props }) {
  return (
    <button
      {...props}
      disabled={loading || disabled}
      className={`inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {loading && <Spinner />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
