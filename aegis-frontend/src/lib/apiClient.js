import { API_URL, USE_MOCK, clearToken, getToken } from '../api';
import { mockFetch } from './mockApi';

/**
 * Error thrown for any non-2xx response.
 *  - status:      HTTP status (0 = server unreachable)
 *  - code:        API errorCode, e.g. ROOM_UNAVAILABLE (can be undefined)
 *  - fieldErrors: { fieldName: message } built from error.details, so forms
 *                 can show it under the matching input (API ref 1.1)
 *  - retryAfter:  seconds from the Retry-After header on a 429
 */
export class ApiError extends Error {
  constructor({ status, code, message, fieldErrors = {}, retryAfter = null }) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.retryAfter = retryAfter;
  }
}

const FALLBACK_MESSAGES = {
  0: 'Cannot reach the server. Please check your connection and try again.',
  401: 'Your session has expired. Please log in again.',
  403: 'You do not have permission to do that.',
  404: 'Not found.',
  429: 'Too many requests. Please wait a moment and try again.',
  500: 'Something went wrong on our side. Please try again.',
  503: 'Service unavailable. Please try again in a moment.',
};

// Takes both the documented envelope { error: { code, errorCode, message, details } }
// and the older flat shape { error: 'text', details: ['text'] }.
function toApiError(status, body, retryAfter) {
  const err = body?.error;
  let message;
  let code;
  let rawDetails = [];

  if (err && typeof err === 'object') {
    message = err.message;
    code = err.errorCode;
    rawDetails = err.details ?? [];
  } else {
    message = typeof err === 'string' ? err : undefined;
    rawDetails = body?.details ?? [];
  }

  const fieldErrors = {};
  const loose = [];
  for (const d of rawDetails) {
    if (d && typeof d === 'object' && d.field) fieldErrors[d.field] = d.issue ?? d.message;
    else if (typeof d === 'string') loose.push(d);
  }
  if (loose.length && (!message || message === 'Validation failed')) {
    message = loose.join(', ');
  }

  return new ApiError({
    status,
    code,
    message: message || FALLBACK_MESSAGES[status] || `Request failed (${status})`,
    fieldErrors,
    retryAfter,
  });
}

/**
 * request('/rooms', { method: 'POST', body: {...}, query: {...}, keepSession })
 * Resolves to { data, meta, warnings } (envelope unwrapped, plain bodies come back
 * as data so the /auth and /users routes keep working).
 */
// rawBody is for file uploads, it goes out as is with its own content type instead of JSON.
export async function request(path, { method = 'GET', body, rawBody, query, headers = {}, keepSession = false } = {}) {
  const qs = query
    ? '?' +
      new URLSearchParams(
        Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')
      ).toString()
    : '';
  const url = `${API_URL}${path}${qs === '?' ? '' : qs}`;

  const token = getToken();
  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(rawBody ? { 'Content-Type': rawBody.type } : {}),
      // The API reference says x-access-token, the old backend read Authorization: Bearer.
      // Sending both works with either.
      ...(token ? { 'x-access-token': token, Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
  };

  let res;
  try {
    res = USE_MOCK ? await mockFetch(path + (qs === '?' ? '' : qs), init) : await fetch(url, init);
  } catch {
    throw new ApiError({ status: 0, message: FALLBACK_MESSAGES[0] });
  }

  const json = await res.json().catch(() => ({}));

  if (!res.ok) {
    const retryAfter = Number(res.headers?.get?.('Retry-After')) || null;
    // A 401 usually means the session is over. keepSession is for calls where it only means
    // "wrong value", like a mistyped current password.
    if (res.status === 401 && token && !keepSession) clearToken();
    throw toApiError(res.status, json, retryAfter);
  }

  const isEnvelope = json && typeof json === 'object' && 'data' in json;
  return {
    data: isEnvelope ? json.data : json,
    meta: isEnvelope ? json.meta ?? null : null,
    warnings: isEnvelope ? json.warnings ?? [] : [],
  };
}

// ---- Normalisers: take camelCase (API ref) or snake_case (DB/backend) ----

const pick = (o, ...keys) => {
  for (const k of keys) if (o?.[k] !== undefined) return o[k];
  return undefined;
};

// Room photos are either links, paths inside the frontend (/rooms/...) or files the API stores
// (/uploads/rooms/...), so those last ones need the API address in front.
export function resolveImageUrl(url) {
  if (!url) return null;
  return url.startsWith('/uploads/') ? `${API_URL}${url}` : url;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_ROOM_IMAGES = 8;

// Adds one photo to the end of a room's list and gives back the updated room.
export async function uploadRoomImage(roomId, file) {
  if (!UPLOAD_TYPES.includes(file.type)) {
    throw new ApiError({ status: 422, message: 'Please choose a JPEG, PNG or WebP image.' });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ApiError({ status: 422, message: 'That image is over 5 MB. Please pick a smaller one.' });
  }
  if (USE_MOCK) {
    // No real server in mock mode, so keep the picture as a data link on the room.
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const current = await request(`/rooms/${roomId}`);
    const { data } = await request(`/rooms/${roomId}`, {
      method: 'PUT',
      body: { images: [...(current.data.images ?? []), dataUrl] },
    });
    return normalizeRoom(data);
  }
  const { data } = await request(`/rooms/${roomId}/images`, { method: 'POST', rawBody: file });
  return normalizeRoom(data);
}

export function normalizeRoom(r) {
  return {
    roomId: pick(r, 'roomId', 'room_id'),
    hotelId: pick(r, 'hotelId', 'hotel_id'),
    roomNumber: pick(r, 'roomNumber', 'room_number') ?? '',
    roomType: pick(r, 'roomType', 'room_type') ?? '',
    capacity: Number(pick(r, 'capacity') ?? 0),
    pricePerHour: Number(pick(r, 'pricePerHour', 'price_per_hour') ?? 0),
    description: pick(r, 'description') ?? '',
    hotelName: pick(r, 'hotelName', 'hotel_name') ?? '',
    hotelLocation: pick(r, 'hotelLocation', 'hotel_location') ?? '',
    imageUrl: pick(r, 'imageUrl', 'image_url') ?? null,
    amenities: (pick(r, 'amenities') ?? []).map((a) => ({
      amenityId: pick(a, 'amenityId', 'amenity_id'),
      name: a.name ?? '',
      iconUrl: pick(a, 'iconUrl', 'icon_url') ?? '',
    })),
    images: pick(r, 'images') ?? (pick(r, 'imageUrl', 'image_url') ? [pick(r, 'imageUrl', 'image_url')] : []),
  };
}

export function normalizeBooking(b) {
  const guest = b.guest ?? {};
  return {
    bookingId: pick(b, 'bookingId', 'booking_id'),
    hotelId: pick(b, 'hotelId', 'hotel_id'),
    hotelName: pick(b, 'hotelName', 'hotel_name') ?? '',
    roomId: pick(b, 'roomId', 'room_id'),
    roomNumber: pick(b, 'roomNumber', 'room_number') ?? '',
    roomType: pick(b, 'roomType', 'room_type') ?? '',
    startTime: pick(b, 'startTime', 'start_time'),
    endTime: pick(b, 'endTime', 'end_time'),
    status: b.status,
    paymentStatus: pick(b, 'paymentStatus', 'payment_status'),
    totalCost: Number(pick(b, 'totalCost', 'total_cost') ?? 0),
    currency: b.currency ?? 'PKR',
    guest: {
      guestId: pick(guest, 'guestId', 'guest_id') ?? pick(b, 'guestId', 'guest_id'),
      name: guest.name ?? '',
      phone: guest.phone ?? '',
    },
  };
}

export const formatPKR = (n) => {
  const v = Number(n);
  const decimals = Number.isInteger(v) ? 0 : 2; // 1,500 but 4,200.50
  return `PKR ${v.toLocaleString('en-PK', { minimumFractionDigits: decimals, maximumFractionDigits: 2 })}`;
};
