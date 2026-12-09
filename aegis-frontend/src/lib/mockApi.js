/**
 * In-browser mock of the Aegis API (v3.0.0 reference) for frontend demos
 * before the backend routes exist. Enabled with VITE_USE_MOCK=true.
 * Data resets on page reload. Seed mirrors database/seed.sql (password: Password1).
 *
 * Covers: POST /auth/login, POST /auth/register, GET /users/me,
 *         GET/POST /rooms, PUT/DELETE /rooms/:id,
 *         GET /bookings, PUT /bookings/:id/status, POST /bookings/:id/cancel,
 *         PUT /bookings/:id/payment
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
  { roomId: 405, hotelId: 1, roomNumber: '101A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: 'Sea-facing double room.', active: true },
  { roomId: 406, hotelId: 1, roomNumber: '102A', roomType: 'Double', capacity: 2, pricePerHour: 1500, description: 'Garden-facing double room.', active: true },
  { roomId: 407, hotelId: 1, roomNumber: '102B', roomType: 'Single', capacity: 1, pricePerHour: 1000, description: '', active: true },
  { roomId: 408, hotelId: 1, roomNumber: '205', roomType: 'Suite', capacity: 4, pricePerHour: 3500, description: 'Corner suite with lounge.', active: true },
  { roomId: 900, hotelId: 2, roomNumber: '201B', roomType: 'Double', capacity: 2, pricePerHour: 1800, description: 'City-view double room.', active: true },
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

const publicRoom = ({ active, ...r }) => r;

function adminBooking(b) {
  const room = rooms.find((r) => r.roomId === b.roomId);
  const g = users.find((u) => u.user_id === b.guestId);
  return {
    ...b,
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

  // --- auth (shape matches the current backend) ---
  if (method === 'POST' && path === '/auth/login') {
    const u = users.find((x) => x.email === String(body.email ?? '').toLowerCase());
    if (!u || body.password !== 'Password1') return respond(401, { error: 'Invalid credentials' });
    return respond(200, {
      token: `mock-token-${u.user_id}`,
      user: { user_id: u.user_id, name: u.name, email: u.email, role: u.role, hotel_id: u.hotel_id },
    });
  }
  if (method === 'POST' && path === '/auth/register') {
    if (users.some((x) => x.email === String(body.email).toLowerCase()))
      return respond(409, { error: 'Email already registered' });
    const u = { user_id: users.length + 200, role: 'Guest', hotel_id: null, ...body };
    users.push(u);
    return respond(201, { user: { user_id: u.user_id, role: 'Guest' } });
  }
  if (method === 'POST' && path === '/auth/logout') return ok({ message: 'Logged out.' });

  if (!me) return fail(401, 'UNAUTHORIZED', 'Authentication required.');

  if (method === 'GET' && path === '/users/me') return respond(200, me);

  // --- rooms ---
  if (path === '/rooms' && method === 'GET') {
    const hotelId = Number(params.get('hotelId')) || null;
    const list = rooms.filter((r) => r.active && (!hotelId || r.hotelId === hotelId)).map(publicRoom);
    return respond(200, { ...paginate(list, params), warnings: [] });
  }

  const isAdmin = me.role === 'Admin';
  if (!isAdmin) return fail(403, 'FORBIDDEN', 'Admins only.');

  if (path === '/rooms' && method === 'POST') {
    const details = validateRoom(body, false);
    if (details.length) return fail(422, 'VALIDATION_ERROR', 'Validation failed.', details);
    if (rooms.some((r) => r.active && r.hotelId === me.hotel_id && r.roomNumber === body.roomNumber.trim()))
      return fail(409, 'ROOM_NUMBER_EXISTS', 'Room number already exists in this hotel.', [{ field: 'roomNumber', issue: 'Room number already exists.' }]);
    const room = {
      roomId: nextRoomId++, hotelId: me.hotel_id, roomNumber: body.roomNumber.trim(), roomType: body.roomType,
      capacity: Number(body.capacity), pricePerHour: Number(body.pricePerHour), description: body.description ?? '', active: true,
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
