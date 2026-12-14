// Pure helpers for the Amenities page (SCRUM-58), kept separate so they're easy to unit test.

/** Every icon has to be in here (API Reference section 4, also a CHECK constraint on amenities.icon_url). */
export const ICON_PREFIX = 'https://api.aegis.pk/assets/icons/';

export const EMPTY_AMENITY = { name: '', description: '', iconUrl: '' };

const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined);

/** Accepts the API's camelCase or the database's snake_case. */
export function normalizeAmenity(a) {
  return {
    amenityId: pick(a, 'amenityId', 'amenity_id'),
    hotelId: pick(a, 'hotelId', 'hotel_id'),
    name: pick(a, 'name') ?? '',
    description: pick(a, 'description') ?? '',
    iconUrl: pick(a, 'iconUrl', 'icon_url') ?? '',
  };
}

/**
 * Client-side checks that mirror the API, so most mistakes get caught before a request goes out.
 * `existing` is the hotel's current list, `selfId` is the amenity being edited (if any).
 */
export function validateAmenityForm(form, existing = [], selfId = null) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Amenity name is required.';
  else if (name.length > 100) errors.name = 'At most 100 characters.';
  else if (existing.some((a) => a.amenityId !== selfId && a.name.trim().toLowerCase() === name.toLowerCase()))
    errors.name = 'Your hotel already has an amenity with this name.';

  const icon = form.iconUrl.trim();
  if (icon && !icon.startsWith(ICON_PREFIX)) errors.iconUrl = `Icon URL must start with ${ICON_PREFIX}`;
  else if (icon.length > 255) errors.iconUrl = 'At most 255 characters.';
  else if (icon && icon === ICON_PREFIX) errors.iconUrl = 'Add the icon file name after the folder, e.g. wifi.svg.';
  return errors;
}

/** Request body: trimmed values, empty optional fields sent as null. */
export function amenityPayload(form) {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    iconUrl: form.iconUrl.trim() || null,
  };
}

/** For PUT: just the fields that changed (the API takes any subset). */
export function changedAmenityFields(form, original) {
  const next = amenityPayload(form);
  const prev = amenityPayload(original);
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== prev[k]));
}
