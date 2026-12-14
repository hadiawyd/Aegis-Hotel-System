/**
 * In-browser mock of the Aegis API (v3.0.0 reference) for frontend demos
 * before the backend routes existed. Turn it on with VITE_USE_MOCK=true.
 * Data resets on page reload. The seed mirrors database/seed.sql (password: Password1).
 *
 * Covers: POST /auth/login, POST /auth/register, POST /auth/logout,
 *         GET/PUT /users/me, PUT /users/me/password,
 *         GET/POST /rooms, GET/PUT/DELETE /rooms/:id, GET /rooms/:id/availability,
 *         GET /bookings, POST /bookings/quote, PUT /bookings/:id/status,
 *         POST /bookings/:id/cancel, PUT /bookings/:id/payment, POST /bookings/:id/reviews,
 *         GET /hotels, GET/PUT /hotels/:id, GET/POST /hotels/:id/amenities,
 *         PUT/DELETE /amenities/:id, GET /hotels/:id/reviews, GET /reviews
 *
 * Shapes for the Sprint 3 endpoints follow the database columns in camelCase.
 * Check them against API Reference v3.0.0 (docs/) and adjust if the doc differs.
 */

const HOUR = 3600 * 1000;
const now = () => Date.now();
const iso = (ms) => new Date(ms).toISOString();

const users = [
  { user_id: 7, name: 'Admin Hotel A', email: 'admin.a@aegis.pk', phone: '03001110001', role: 'Admin', hotel_id: 1 },
  { user_id: 8, name: 'Admin Hotel B', email: 'admin.b@aegis.pk', phone: '03001110002', role: 'Admin', hotel_id: 2 },
  { user_id: 101, name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '03001234567', role: 'Guest', hotel_id: null, date_of_birth: '2000-04-12', cnic: '*********5674' },
  { user_id: 102, name: 'Bilal Ahmed', email: 'bilal@example.com', phone: '03211234567', role: 'Guest', hotel_id: null, date_of_birth: '1998-09-30', cnic: '*********6543' },
  { user_id: 103, name: 'Sara Malik', email: 'sara@example.com', phone: '03339876543', role: 'Guest', hotel_id: null },
];

let rooms = [
  { roomId: 405, hotelId: 1, roomNumber: '101A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: 'Sea-facing double room.', images: ['/rooms/pk-pearl-king-1.jpg', '/rooms/pk-pearl-king-3.jpg', '/rooms/pk-pearl-king-4.jpg', '/rooms/pk-pearl-king-2.jpg'], amenityIds: [1, 3], active: true },
  { roomId: 406, hotelId: 1, roomNumber: '102A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: 'Garden-facing double room.', images: ['/rooms/pk-deluxe-queen-4.jpg', '/rooms/pk-deluxe-queen-3.jpg', '/rooms/pk-deluxe-queen-1.jpg', '/rooms/pk-deluxe-queen-2.jpg'], amenityIds: [1, 3], active: true },
  { roomId: 407, hotelId: 1, roomNumber: '102B', roomType: 'Single', capacity: 1, pricePerHour: 1000, description: '', images: ['/rooms/pk-pearl-queen-2.jpg', '/rooms/pk-pearl-queen-3.jpg', '/rooms/pk-pearl-queen-1.jpg'], amenityIds: [1], active: true },
  { roomId: 408, hotelId: 1, roomNumber: '205', roomType: 'Suite', capacity: 4, pricePerHour: 3500, description: 'Corner suite with lounge.', images: ['/rooms/pk-executive-suite-3.jpg', '/rooms/pk-executive-suite-4.jpg', '/rooms/pk-executive-suite-5.jpg', '/rooms/pk-executive-suite-7.jpg', '/rooms/pk-executive-suite-2.jpg', '/rooms/pk-executive-suite-1.jpg', '/rooms/pk-executive-suite-6.jpg', '/rooms/pk-executive-suite-8.jpg'], amenityIds: [1, 2, 3], active: true },
  { roomId: 900, hotelId: 2, roomNumber: '201B', roomType: 'Double', capacity: 2, pricePerHour: 1800, description: 'City-view double room.', images: ['/rooms/avari-double-1.jpg', '/rooms/avari-double-2.jpg', '/rooms/avari-double-3.jpg'], amenityIds: [4], active: true },
];
let nextRoomId = 1000;

const cost = (pph, hours) => {
  const room = pph * hours;
  const service = room * 0.05;
  return Math.round((room + service) * 1.16 * 100) / 100; // tax on room + service
};

const t0 = Math.floor(now() / HOUR) * HOUR;
let bookings = [
  { bookingId: 5042, hotelId: 1, roomId: 405, guestId: 101, startTime: iso(t0 + 48 * HOUR), endTime: iso(t0 + 51 * HOUR), status: 'Confirmed', paymentStatus: 'Pending', totalCost: cost(1500, 3) },
  { bookingId: 5038, hotelId: 1, roomId: 408, guestId: 102, startTime: iso(t0 - 1 * HOUR), endTime: iso(t0 + 1 * HOUR), status: 'CheckedIn', paymentStatus: 'Paid', totalCost: cost(3500, 2) },
  { bookingId: 5035, hotelId: 1, roomId: 407, guestId: 103, startTime: iso(t0 - 0.5 * HOUR), endTime: iso(t0 + 1.5 * HOUR), status: 'Confirmed', paymentStatus: 'Pending', totalCost: cost(1000, 2) },
  { bookingId: 5030, hotelId: 1, roomId: 406, guestId: 101, startTime: iso(t0 - 72 * HOUR), endTime: iso(t0 - 70 * HOUR), status: 'Completed', paymentStatus: 'Paid', totalCost: cost(1500, 2) },
  { bookingId: 5011, hotelId: 1, roomId: 408, guestId: 102, startTime: iso(t0 - 140 * HOUR), endTime: iso(t0 - 138 * HOUR), status: 'Cancelled', paymentStatus: 'Paid', totalCost: cost(3500, 2) },
  { bookingId: 5077, hotelId: 2, roomId: 900, guestId: 102, startTime: iso(t0 + 24 * HOUR), endTime: iso(t0 + 26 * HOUR), status: 'Confirmed', paymentStatus: 'Pending', totalCost: cost(1800, 2) },
];

// Sprint 3 data (SCRUM-56). Mirrors database/seed.sql where the seed has it.
const hotels = [
  {
    hotelId: 1, name: 'Pearl Continental', location: 'Karachi',
    description: '5-star hotel in the heart of the city.', contactNumber: '02135660000',
    policies: 'Check-in from 2 PM. No smoking in rooms.',
    cancellationWindowHours: 24, serviceChargePercent: 5, taxPercent: 16, rating: 4.5,
  },
  {
    hotelId: 2, name: 'Avari Lahore', location: 'Lahore',
    description: 'Classic luxury hotel on the Mall.', contactNumber: '04235363030',
    policies: 'Check-in from 2 PM. Pets not allowed.',
    cancellationWindowHours: 24, serviceChargePercent: 5, taxPercent: 16, rating: 4.2,
  },
];

const ICON_PREFIX = 'https://api.aegis.pk/assets/icons/';
let amenities = [
  { amenityId: 1, hotelId: 1, name: 'Free Wi-Fi', description: 'High-speed Wi-Fi in all rooms.', iconUrl: `${ICON_PREFIX}wifi.svg`, active: true },
  { amenityId: 2, hotelId: 1, name: 'Swimming Pool', description: 'Outdoor pool open 8 AM - 10 PM.', iconUrl: `${ICON_PREFIX}pool.svg`, active: true },
  { amenityId: 3, hotelId: 1, name: 'Parking', description: 'Free secure parking.', iconUrl: `${ICON_PREFIX}parking.svg`, active: true },
  { amenityId: 4, hotelId: 2, name: 'Free Wi-Fi', description: 'High-speed Wi-Fi in all rooms.', iconUrl: `${ICON_PREFIX}wifi.svg`, active: true },
];
let nextAmenityId = 100;

// Booking 5030 is the Completed stay in the seed, the rest are older stays so the
// Admin Reviews page has enough rows to paginate.
const REVIEW_COMMENTS = [
  'Clean room and a quick check-in.', 'Great location, a bit noisy at night.', 'Staff were very helpful.',
  'Wi-Fi was slow in the evening.', 'Lovely pool, would stay again.', 'Room was smaller than expected.',
  'Excellent value for a few hours.', 'Front desk took long to check us in.', null,
  'Spotless bathroom.', 'Air conditioning was too loud.', 'Perfect for a short stopover.',
];
let reviews = REVIEW_COMMENTS.map((comment, i) => ({
  reviewId: 12 - i,
  bookingId: i === 0 ? 5030 : 4900 + i,
  hotelId: 1,
  rating: [5, 4, 5, 3, 5, 3, 4, 2, 4, 5, 2, 4][i],
  comment,
  guestName: ['Ayesha Khan', 'Bilal Ahmed', 'Sara Malik'][i % 3],
  createdAt: iso(t0 - (i * 30 + 20) * HOUR),
}));
let nextReviewId = 13;

const centsRound = (n) => Math.round(n * 100) / 100;

/** Same formula as calculateCost() in backend/src/routes/bookings.js. */
function quoteFor(room, hotel, start, end) {
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  const roomCharge = centsRound((room.pricePerHour * minutes) / 60);
  const serviceCharge = centsRound((roomCharge * hotel.serviceChargePercent) / 100);
  const tax = centsRound(((roomCharge + serviceCharge) * hotel.taxPercent) / 100);
  return {
    roomId: room.roomId, durationHours: minutes / 60, pricePerHour: room.pricePerHour,
    roomCharge, serviceChargePercent: hotel.serviceChargePercent, serviceCharge,
    taxPercent: hotel.taxPercent, tax, totalCost: centsRound(roomCharge + serviceCharge + tax), currency: 'PKR',
  };
}

const publicAmenity = ({ active, ...a }) => a;

// GET/PUT /users/me shape (API Reference 3.1): camelCase, CNIC masked.
const toProfile = (u) => ({
  userId: u.user_id, name: u.name, email: u.email, phone: u.phone ?? null,
  dateOfBirth: u.date_of_birth ?? null, cnicNo: u.cnic ?? null, role: u.role, hotelId: u.hotel_id ?? null,
});
const ACTIVE_BOOKING = ['Confirmed', 'CheckedIn', 'Completed'];

function validateHotel(body) {
  const details = [];
  const has = (k) => body[k] !== undefined;
  const between = (k, lo, hi, label) => {
    if (has(k) && !(Number.isFinite(Number(body[k])) && Number(body[k]) >= lo && Number(body[k]) <= hi))
      details.push({ field: k, issue: `${label} must be between ${lo} and ${hi}.` });
  };
  if (has('name') && !String(body.name ?? '').trim()) details.push({ field: 'name', issue: 'Hotel name is required.' });
  if (has('contactNumber') && body.contactNumber && !/^[0-9+\-\s]{7,20}$/.test(body.contactNumber))
    details.push({ field: 'contactNumber', issue: 'Use 7-20 digits.' });
  between('cancellationWindowHours', 0, 168, 'Cancellation window');
  if (has('cancellationWindowHours') && !Number.isInteger(Number(body.cancellationWindowHours)))
    details.push({ field: 'cancellationWindowHours', issue: 'Cancellation window must be a whole number of hours.' });
  between('serviceChargePercent', 0, 100, 'Service charge');
  between('taxPercent', 0, 100, 'Tax');
  if (!Object.keys(body).length) details.push({ field: 'name', issue: 'Provide at least one field to update.' });
  return details;
}

function validateAmenity(body, partial) {
  const details = [];
  const has = (k) => body[k] !== undefined;
  if ((!partial || has('name')) && !String(body.name ?? '').trim())
    details.push({ field: 'name', issue: 'Amenity name is required.' });
  if (has('iconUrl') && body.iconUrl && !String(body.iconUrl).startsWith(ICON_PREFIX))
    details.push({ field: 'iconUrl', issue: `Icon URL must start with ${ICON_PREFIX}` });
  return details;
}

const amenityNameTaken = (hotelId, name, exceptId) =>
  amenities.some((a) => a.active && a.hotelId === hotelId && a.amenityId !== exceptId
    && a.name.toLowerCase() === String(name).trim().toLowerCase());

const duplicateAmenity = () =>
  fail(409, 'AMENITY_NAME_EXISTS', 'An amenity with this name already exists in this hotel.',
    [{ field: 'name', issue: 'Amenity name already exists.' }]);

// ---------- helpers ----------

const delay = () => new Promise((r) => setTimeout(r, 350 + Math.random() * 400));

const respond = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ok = (data, extra = {}) => respond(200, { data, warnings: [], ...extra });
const fail = (status, errorCode, message, details = []) =>
  respond(status, { error: { code: status, errorCode, message, details } });

function currentUser(init) {
  const token = init.headers?.['x-access-token'];
  const id = Number(String(token ?? '').replace('mock-token-', ''));
  return users.find((u) => u.user_id === id) ?? null;
}

function paginate(items, params) {
  const page = Math.max(1, Number(params.get('page')) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.get('limit')) || 10));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  return {
    data: items.slice((page - 1) * limit, page * limit),
    meta: { page, limit, totalItems, totalPages, isMore: page < totalPages, nextPageUrl: null, prevPageUrl: null },
  };
}

function validateRoom(body, partial) {
  const details = [];
  const has = (k) => body[k] !== undefined;
  if ((!partial || has('roomNumber')) && !String(body.roomNumber ?? '').trim())
    details.push({ field: 'roomNumber', issue: 'Room number is required.' });
  if ((!partial || has('roomType')) && !['Single', 'Double', 'Suite'].includes(body.roomType))
    details.push({ field: 'roomType', issue: 'Must be Single, Double or Suite.' });
  if ((!partial || has('pricePerHour')) && !(Number(body.pricePerHour) > 0))
    details.push({ field: 'pricePerHour', issue: 'Price must be greater than 0.' });
  if ((!partial || has('capacity')) && !(Number.isInteger(Number(body.capacity)) && Number(body.capacity) >= 1))
    details.push({ field: 'capacity', issue: 'Capacity must be at least 1.' });
  return details;
}

const publicRoom = ({ active, images = [], amenityIds = [], ...r }) => {
  const h = hotels.find((x) => x.hotelId === r.hotelId);
  const roomAmenities = amenities
    .filter((a) => a.active && amenityIds.includes(a.amenityId))
    .map((a) => ({ amenityId: a.amenityId, name: a.name, iconUrl: a.iconUrl }));
  return { ...r, images, imageUrl: images[0] ?? null, amenities: roomAmenities, hotelName: h?.name, hotelLocation: h?.location };
};

function adminBooking(b) {
  const room = rooms.find((r) => r.roomId === b.roomId);
  const g = users.find((u) => u.user_id === b.guestId);
  return {
    ...b,
    hotelName: hotels.find((h) => h.hotelId === (b.hotelId ?? room?.hotelId))?.name,
    roomNumber: room?.roomNumber,
    roomType: room?.roomType,
    currency: 'PKR',
    guest: { guestId: g?.user_id, name: g?.name, phone: g?.phone },
  };
}

const STATUS_TRANSITIONS = { Confirmed: ['CheckedIn', 'NoShow'], CheckedIn: ['Completed'] };

// ---------- router ----------

export async function mockFetch(pathWithQuery, init) {
  await delay();
  const [path, qs = ''] = pathWithQuery.split('?');
  const params = new URLSearchParams(qs);
  const method = (init.method ?? 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : {};
  const me = currentUser(init);

  // --- auth (same shape as the real backend) ---
  if (method === 'POST' && path === '/auth/login') {
    const u = users.find((x) => x.email === String(body.email ?? '').toLowerCase());
    if (!u || body.password !== 'Password1') return fail(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
    return ok({
      token: `mock-token-${u.user_id}`, expiresIn: 3600, role: u.role,
      userId: u.user_id, hotelId: u.hotel_id, mustChangePassword: false,
    });
  }
  if (method === 'POST' && path === '/auth/register') {
    if (users.some((x) => x.email === String(body.email).toLowerCase()))
      return fail(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered.', [{ field: 'email', issue: 'Email is already registered.' }]);
    const u = { user_id: users.length + 200, role: 'Guest', hotel_id: null, ...body };
    users.push(u);
    return respond(201, { data: { userId: u.user_id, role: 'Guest' }, warnings: [] });
  }
  if (method === 'POST' && path === '/auth/logout') return ok({ message: 'Logged out.' });

  // --- public (no login needed) ---
  if (path === '/rooms' && method === 'GET') {
    const hotelId = Number(params.get('hotelId')) || null;
    const list = rooms.filter((r) => r.active && (!hotelId || r.hotelId === hotelId)).map(publicRoom);
    return respond(200, { ...paginate(list, params), warnings: [] });
  }

  // --- guest/public mocks (Sprint 3) ---
  if (method === 'GET' && path === '/hotels') {
    return respond(200, { ...paginate(hotels, params), warnings: [] });
  }
  let pm = path.match(/^\/hotels\/(\d+)(?:\/(amenities|reviews))?$/);
  if (pm && method === 'GET') {
    const hotel = hotels.find((h) => h.hotelId === Number(pm[1]));
    if (!hotel) return fail(404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    if (!pm[2]) return ok(hotel);
    if (pm[2] === 'amenities') {
      return ok(amenities.filter((a) => a.active && a.hotelId === hotel.hotelId).map(publicAmenity));
    }
    const list = reviews
      .filter((r) => r.hotelId === hotel.hotelId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return respond(200, { ...paginate(list, params), warnings: [] });
  }
  pm = path.match(/^\/rooms\/(\d+)(\/availability)?$/);
  if (pm && method === 'GET') {
    const room = rooms.find((r) => r.roomId === Number(pm[1]) && r.active);
    if (!room) return fail(404, 'ROOM_NOT_FOUND', 'Room not found.');
    if (pm[2]) {
      const bookedSlots = bookings
        .filter((b) => b.roomId === room.roomId && ACTIVE_BOOKING.includes(b.status))
        .map((b) => ({ startTime: b.startTime, endTime: b.endTime }));
      return ok({ roomId: room.roomId, bookedSlots });
    }
    return ok({
      ...publicRoom(room),
      amenities: amenities.filter((a) => a.active && a.hotelId === room.hotelId).map(publicAmenity),
    });
  }

  if (!me) return fail(401, 'UNAUTHORIZED', 'Authentication required.');

  if (method === 'GET' && path === '/users/me') return ok(toProfile(me));
  if (method === 'PUT' && path === '/users/me') {
    const details = [];
    const extra = Object.keys(body).filter((k) => !['name', 'phone'].includes(k));
    for (const k of extra) details.push({ field: k, issue: 'Only name and phone can be changed.' });
    if (body.name !== undefined && String(body.name).trim().length < 2)
      details.push({ field: 'name', issue: 'Name must be 2-100 characters.' });
    if (body.phone !== undefined && !/^[0-9+\-\s]{7,20}$/.test(body.phone))
      details.push({ field: 'phone', issue: 'Phone must be 7-20 characters.' });
    if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
    Object.assign(me, body.name !== undefined && { name: body.name.trim() }, body.phone !== undefined && { phone: body.phone });
    return ok(toProfile(me));
  }
  if (method === 'PUT' && path === '/users/me/password') {
    if (body.currentPassword !== 'Password1')
      return fail(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.', [{ field: 'currentPassword', issue: 'Current password is incorrect.' }]);
    if (!/^(?=.*[A-Z])(?=.*\d).{8,}$/.test(body.newPassword ?? ''))
      return fail(422, 'VALIDATION_ERROR', 'Validation failed.', [{ field: 'newPassword', issue: 'At least 8 characters with 1 uppercase letter and 1 digit.' }]);
    if (body.newPassword === body.currentPassword)
      return fail(422, 'VALIDATION_ERROR', 'Validation failed.', [{ field: 'newPassword', issue: 'Must differ from the current password.' }]);
    return ok({ message: 'Password updated.' });
  }

  const isAdmin = me.role === 'Admin';

  if (!isAdmin) {
    if (method === 'GET' && path === '/bookings') {
      const list = bookings.filter((b) => b.guestId === me.user_id).map(adminBooking).map(({ guest, ...b }) => b);
      return respond(200, { ...paginate(list, params), warnings: [] });
    }
    if (method === 'POST' && path === '/bookings/quote') {
      const room = rooms.find((r) => r.roomId === Number(body.roomId) && r.active);
      if (!room) return fail(404, 'ROOM_NOT_FOUND', 'Room not found.');
      const start = new Date(body.startTime);
      const end = new Date(body.endTime);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start)
        return fail(422, 'VALIDATION_ERROR', 'Validation failed.', [{ field: 'endTime', issue: 'endTime must be strictly greater than startTime.' }]);
      return ok(quoteFor(room, hotels.find((h) => h.hotelId === room.hotelId), start, end));
    }
    pm = path.match(/^\/bookings\/(\d+)\/reviews$/);
    if (pm && method === 'POST') {
      const b = bookings.find((x) => x.bookingId === Number(pm[1]) && x.guestId === me.user_id);
      if (!b) return fail(404, 'BOOKING_NOT_FOUND', 'Booking not found or does not belong to user.');
      if (b.status !== 'Completed') return fail(409, 'BOOKING_NOT_REVIEWABLE', 'Only completed stays can be reviewed.');
      if (reviews.some((r) => r.bookingId === b.bookingId))
        return fail(409, 'REVIEW_ALREADY_EXISTS', 'This booking has already been reviewed.');
      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5)
        return fail(422, 'VALIDATION_ERROR', 'Validation failed.', [{ field: 'rating', issue: 'Rating must be a whole number from 1 to 5.' }]);
      const review = {
        reviewId: nextReviewId++, bookingId: b.bookingId, hotelId: b.hotelId, rating,
        comment: body.comment?.trim() || null, guestName: me.name, createdAt: iso(now()),
      };
      reviews.push(review);
      return respond(201, { data: review, warnings: [] });
    }
    return fail(403, 'FORBIDDEN', 'Admins only.');
  }

  // --- admin: hotel settings, amenities, reviews (Sprint 3) ---
  pm = path.match(/^\/hotels\/(\d+)(\/amenities)?$/);
  if (pm && (method === 'PUT' || method === 'POST')) {
    const hotel = hotels.find((h) => h.hotelId === Number(pm[1]));
    if (!hotel) return fail(404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    if (hotel.hotelId !== me.hotel_id) return fail(403, 'FORBIDDEN', 'Admins can only manage their own hotel.');

    if (!pm[2] && method === 'PUT') {
      const details = validateHotel(body);
      if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
      for (const k of ['name', 'description', 'contactNumber', 'policies']) {
        if (body[k] !== undefined) hotel[k] = body[k] === null ? null : String(body[k]).trim();
      }
      for (const k of ['cancellationWindowHours', 'serviceChargePercent', 'taxPercent']) {
        if (body[k] !== undefined) hotel[k] = Number(body[k]);
      }
      return ok(hotel);
    }
    if (pm[2] && method === 'POST') {
      const details = validateAmenity(body, false);
      if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
      if (amenityNameTaken(hotel.hotelId, body.name)) return duplicateAmenity();
      const amenity = {
        amenityId: nextAmenityId++, hotelId: hotel.hotelId, name: body.name.trim(),
        description: body.description?.trim() || null, iconUrl: body.iconUrl || null, active: true,
      };
      amenities.push(amenity);
      return respond(201, { data: publicAmenity(amenity), warnings: [] });
    }
  }

  pm = path.match(/^\/amenities\/(\d+)$/);
  if (pm && (method === 'PUT' || method === 'DELETE')) {
    const amenity = amenities.find((a) => a.amenityId === Number(pm[1]) && a.active);
    if (!amenity) return fail(404, 'AMENITY_NOT_FOUND', 'Amenity not found.');
    if (amenity.hotelId !== me.hotel_id) return fail(403, 'FORBIDDEN', 'Admins can only manage their own hotel.');
    if (method === 'DELETE') {
      amenity.active = false;
      return ok({ message: 'Amenity deleted.' });
    }
    const details = validateAmenity(body, true);
    if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
    if (body.name !== undefined && amenityNameTaken(amenity.hotelId, body.name, amenity.amenityId)) return duplicateAmenity();
    if (body.name !== undefined) amenity.name = body.name.trim();
    if (body.description !== undefined) amenity.description = body.description?.trim() || null;
    if (body.iconUrl !== undefined) amenity.iconUrl = body.iconUrl || null;
    return ok(publicAmenity(amenity));
  }

  if (method === 'GET' && path === '/reviews') {
    let list = reviews.filter((r) => r.hotelId === me.hotel_id);
    if (params.get('rating')) list = list.filter((r) => r.rating === Number(params.get('rating')));
    list = [...list].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return respond(200, { ...paginate(list, params), warnings: [] });
  }

  if (path === '/rooms' && method === 'POST') {
    const details = validateRoom(body, false);
    if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
    if (rooms.some((r) => r.active && r.hotelId === me.hotel_id && r.roomNumber === body.roomNumber.trim()))
      return fail(409, 'ROOM_NUMBER_EXISTS', 'Room number already exists in this hotel.', [{ field: 'roomNumber', issue: 'Room number already exists.' }]);
    const room = {
      roomId: nextRoomId++, hotelId: me.hotel_id, roomNumber: body.roomNumber.trim(), roomType: body.roomType,
      capacity: Number(body.capacity), pricePerHour: Number(body.pricePerHour), description: body.description ?? '', images: body.images ?? [], amenityIds: body.amenityIds ?? [], active: true,
    };
    rooms.push(room);
    return respond(201, { data: publicRoom(room), warnings: [] });
  }

  let m = path.match(/^\/rooms\/(\d+)$/);
  if (m) {
    const room = rooms.find((r) => r.roomId === Number(m[1]) && r.active);
    if (!room) return fail(404, 'ROOM_NOT_FOUND', 'Room not found.');
    if (room.hotelId !== me.hotel_id) return fail(403, 'FORBIDDEN', 'Admins can only manage their own hotel.');

    if (method === 'PUT') {
      const details = validateRoom(body, true);
      if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
      if (body.roomNumber && rooms.some((r) => r.active && r !== room && r.hotelId === room.hotelId && r.roomNumber === body.roomNumber.trim()))
        return fail(409, 'ROOM_NUMBER_EXISTS', 'Room number already exists in this hotel.', [{ field: 'roomNumber', issue: 'Room number already exists.' }]);
      Object.assign(room, {
        ...(body.roomNumber !== undefined && { roomNumber: body.roomNumber.trim() }),
        ...(body.roomType !== undefined && { roomType: body.roomType }),
        ...(body.capacity !== undefined && { capacity: Number(body.capacity) }),
        ...(body.pricePerHour !== undefined && { pricePerHour: Number(body.pricePerHour) }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.images !== undefined && { images: body.images }),
        ...(body.amenityIds !== undefined && { amenityIds: body.amenityIds }),
      });
      return ok(publicRoom(room));
    }
    if (method === 'DELETE') {
      const upcoming = bookings.some(
        (b) => b.roomId === room.roomId && ['Confirmed', 'CheckedIn'].includes(b.status) && new Date(b.endTime) > new Date()
      );
      if (upcoming)
        return fail(409, 'ROOM_HAS_UPCOMING_BOOKINGS', `Room ${room.roomNumber} has upcoming bookings and cannot be deleted.`);
      room.active = false;
      return ok({ message: 'Room deleted.' });
    }
  }

  // --- bookings (admin view) ---
  if (path === '/bookings' && method === 'GET') {
    let list = bookings.filter((b) => b.hotelId === me.hotel_id);
    const f = (k) => params.get(k);
    if (f('status')) list = list.filter((b) => b.status === f('status'));
    if (f('paymentStatus')) list = list.filter((b) => b.paymentStatus === f('paymentStatus'));
    if (f('roomId')) list = list.filter((b) => b.roomId === Number(f('roomId')));
    if (f('from')) list = list.filter((b) => new Date(b.startTime) >= new Date(f('from')));
    if (f('to')) list = list.filter((b) => new Date(b.startTime) < new Date(f('to')));
    list = [...list].sort((a, b) => b.bookingId - a.bookingId).map(adminBooking);
    return respond(200, { ...paginate(list, params), warnings: [] });
  }

  m = path.match(/^\/bookings\/(\d+)\/(status|cancel|payment)$/);
  if (m) {
    const b = bookings.find((x) => x.bookingId === Number(m[1]));
    if (!b) return fail(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    if (b.hotelId !== me.hotel_id) return fail(403, 'FORBIDDEN', 'Admins can only manage their own hotel.');
    const action = m[2];

    if (action === 'status' && method === 'PUT') {
      const allowed = STATUS_TRANSITIONS[b.status] ?? [];
      if (!allowed.includes(body.status))
        return fail(409, 'INVALID_STATUS_TRANSITION', `Cannot change a ${b.status} booking to ${body.status}.`);
      if (body.status === 'NoShow' && new Date(b.startTime) > new Date())
        return fail(409, 'INVALID_STATUS_TRANSITION', 'No-show is only allowed after the start time has passed.');
      b.status = body.status;
      return ok(adminBooking(b));
    }

    if (action === 'cancel' && method === 'POST') {
      if (!String(body.reason ?? '').trim())
        return fail(422, 'VALIDATION_ERROR', 'A reason is required when an Admin cancels.', [{ field: 'reason', issue: 'Reason is required.' }]);
      if (b.status !== 'Confirmed') return fail(409, 'BOOKING_NOT_CANCELLABLE', `A ${b.status} booking cannot be cancelled.`);
      b.status = 'Cancelled';
      const warnings = b.paymentStatus === 'Paid' ? ['This booking was already paid. Record the refund.'] : [];
      return respond(200, { data: adminBooking(b), warnings });
    }

    if (action === 'payment' && method === 'PUT') {
      const want = body.paymentStatus;
      const okMove =
        (want === 'Paid' && b.paymentStatus === 'Pending' && ['Confirmed', 'CheckedIn', 'Completed'].includes(b.status)) ||
        (want === 'Refunded' && b.paymentStatus === 'Paid');
      if (!okMove)
        return fail(409, 'INVALID_PAYMENT_TRANSITION', `Cannot mark a ${b.paymentStatus} payment as ${want} for a ${b.status} booking.`);
      if (Number(body.amount) !== b.totalCost)
        return fail(422, 'VALIDATION_ERROR', 'Amount must equal the booking total.', [{ field: 'amount', issue: `Amount must equal the booking total (PKR ${b.totalCost.toFixed(2)}).` }]);
      b.paymentStatus = want;
      return ok(adminBooking(b));
    }
  }

  return fail(404, 'NOT_FOUND', `Mock API has no route for ${method} ${path}.`);
}
