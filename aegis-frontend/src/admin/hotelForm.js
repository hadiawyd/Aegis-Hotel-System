// Pure helpers for the Hotel Settings form (SCRUM-78), kept separate so they're easy to unit test.

const TEXT_FIELDS = ['name', 'description', 'contactNumber', 'policies'];
const NUMBER_FIELDS = ['cancellationWindowHours', 'serviceChargePercent', 'taxPercent'];

const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined);

/** Accepts the API's camelCase or the database's snake_case. */
export function normalizeHotel(h) {
  return {
    hotelId: pick(h, 'hotelId', 'hotel_id'),
    name: pick(h, 'name') ?? '',
    location: pick(h, 'location') ?? '',
    description: pick(h, 'description') ?? '',
    contactNumber: pick(h, 'contactNumber', 'contact_number') ?? '',
    policies: pick(h, 'policies') ?? '',
    cancellationWindowHours: Number(pick(h, 'cancellationWindowHours', 'cancellation_window_hours') ?? 24),
    serviceChargePercent: Number(pick(h, 'serviceChargePercent', 'service_charge_percent') ?? 0),
    taxPercent: Number(pick(h, 'taxPercent', 'tax_percent') ?? 0),
  };
}

export const toForm = (h) => ({
  name: h.name,
  description: h.description,
  contactNumber: h.contactNumber,
  policies: h.policies,
  cancellationWindowHours: String(h.cancellationWindowHours),
  serviceChargePercent: String(h.serviceChargePercent),
  taxPercent: String(h.taxPercent),
});

export function validateHotelForm(form) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Hotel name is required.';
  else if (name.length > 150) errors.name = 'At most 150 characters.';
  if (form.contactNumber.trim() && !/^[0-9+\-\s]{7,20}$/.test(form.contactNumber.trim()))
    errors.contactNumber = 'Use 7–20 digits (spaces, + and - allowed).';

  const hours = Number(form.cancellationWindowHours);
  if (form.cancellationWindowHours === '' || !Number.isInteger(hours) || hours < 0 || hours > 168)
    errors.cancellationWindowHours = 'Whole hours from 0 to 168 (7 days).';

  for (const [key, label] of [['serviceChargePercent', 'Service charge'], ['taxPercent', 'Tax']]) {
    const v = Number(form[key]);
    if (form[key] === '' || !Number.isFinite(v) || v < 0 || v > 100) errors[key] = `${label} must be from 0 to 100.`;
    else if (!/^\d+(\.\d{1,2})?$/.test(String(form[key]))) errors[key] = 'Use at most 2 decimal places.';
  }
  return errors;
}

/** Only the fields that differ from the saved hotel (the API takes any subset). */
export function changedFields(form, hotel) {
  const out = {};
  for (const k of TEXT_FIELDS) {
    const v = form[k].trim();
    if (v !== (hotel[k] ?? '')) out[k] = v === '' && k !== 'name' ? null : v;
  }
  for (const k of NUMBER_FIELDS) {
    if (Number(form[k]) !== hotel[k]) out[k] = Number(form[k]);
  }
  return out;
}
