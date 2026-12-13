// Shared request/response helpers following the Aegis API Reference v3.0.0
// (Deliverable 4, sections 1.1 Response Shapes and 1.2 Pagination).

/** Error envelope: { error: { code, errorCode, message, details } } */
export function sendError(res, code, errorCode, message, details = []) {
  return res.status(code).json({ error: { code, errorCode, message, details } });
}

/** Success envelope: { data, warnings } */
export const sendData = (res, data, status = 200) =>
  res.status(status).json({ data, warnings: [] });

/** 422 with field-level details: [{ field, issue }] */
export const validationError = (res, details) =>
  sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed.', details);

export function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

/** Non-negative decimal from a number or numeric string, else null. */
export function parseNonNegativeNumber(value) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

/** Any parseable date-time string (used for loose filters such as from/to). */
export function parseIsoDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ISO-8601 date-time that carries an explicit UTC offset (Z or ±hh:mm).
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * Booking/search times: must include a UTC offset (API Reference 1.3, 422 "missing UTC offset").
 * Returns a Date or null.
 */
export function parseTimestampWithOffset(value) {
  if (typeof value !== 'string' || !ISO_WITH_OFFSET.test(value.trim())) return null;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Validates page/limit (default 1 and 10, limit at most 100). Pushes problems into `details`.
 */
export function parsePagination(query, details) {
  const page = query.page === undefined ? 1 : parsePositiveInt(query.page);
  if (!page) details.push({ field: 'page', issue: 'Must be a positive integer.' });
  const limit = query.limit === undefined ? 10 : parsePositiveInt(query.limit);
  if (!limit || limit > 100) details.push({ field: 'limit', issue: 'Must be between 1 and 100.' });
  return { page, limit, offset: page && limit ? (page - 1) * limit : 0 };
}

function pageUrl(req, page, limit) {
  const params = new URLSearchParams(req.query);
  params.set('page', String(page));
  params.set('limit', String(limit));
  return `${req.baseUrl}?${params.toString()}`;
}

/** Sends a paginated list: { data, meta, warnings }. */
export function sendPage(res, req, { data, page, limit, totalItems, warnings = [] }) {
  const totalPages = Math.ceil(totalItems / limit);
  const isMore = page < totalPages;
  return res.status(200).json({
    data,
    meta: {
      page,
      limit,
      totalItems,
      totalPages,
      isMore,
      nextPageUrl: isMore ? pageUrl(req, page + 1, limit) : null,
      prevPageUrl: page > 1 ? pageUrl(req, page - 1, limit) : null,
    },
    warnings,
  });
}
