/** Prev / next pager driven by the API's pagination meta (API ref 1.2). */
export default function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  const { page, totalPages, totalItems } = meta;
  const btn = 'rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-40';
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
      <span>{totalItems} total · page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>‹ Prev</button>
        <button className={btn} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next ›</button>
      </div>
    </div>
  );
}
