const STYLES = {
  error: 'border-red-200 bg-red-50 text-red-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  success: 'border-green-200 bg-green-50 text-green-700',
  info: 'border-blue-200 bg-blue-50 text-blue-700',
};

/** Inline banner for errors that belong to a page or form (not a toast). */
export default function Alert({ type = 'error', children, onClose, action }) {
  if (!children) return null;
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-md border px-3 py-2 text-sm ${STYLES[type]}`}>
      <div className="flex-1">{children}</div>
      {action}
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="leading-none opacity-60 hover:opacity-100">×</button>
      )}
    </div>
  );
}

/** Small error line under a form input. */
export function FieldError({ children }) {
  if (!children) return null;
  return <p className="mt-1 text-xs text-red-600">{children}</p>;
}
