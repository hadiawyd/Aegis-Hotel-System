import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MAX_ROOM_IMAGES, formatPKR, normalizeRoom, request, uploadRoomImage } from '../lib/apiClient';
import RoomImage from '../components/ui/RoomImage';
import Modal from '../components/ui/Modal';
import Alert, { FieldError } from '../components/ui/Alert';
import { LoadingBlock, LoadingButton } from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';
import Pagination from './Pagination';

// SCRUM-51 - Admin Room Management panel/modal (story "Manage Rooms").
// API: GET /rooms?hotelId, POST /rooms, PUT /rooms/{id}, DELETE /rooms/{id}

const ROOM_TYPES = ['Single', 'Double', 'Suite'];
const EMPTY_FORM = { roomNumber: '', roomType: 'Double', capacity: '1', pricePerHour: '', description: '' };
const PAGE_SIZE = 10;

const inputCls =
  'w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none';

function validate(form) {
  const errors = {};
  if (!form.roomNumber.trim()) errors.roomNumber = 'Room number is required.';
  else if (form.roomNumber.trim().length > 20) errors.roomNumber = 'At most 20 characters.';
  if (!ROOM_TYPES.includes(form.roomType)) errors.roomType = 'Choose Single, Double or Suite.';
  const cap = Number(form.capacity);
  if (!Number.isInteger(cap) || cap < 1) errors.capacity = 'Capacity must be a whole number, at least 1.';
  const price = Number(form.pricePerHour);
  if (form.pricePerHour === '' || !(price > 0)) errors.pricePerHour = 'Price must be greater than 0.';
  else if (!/^\d+(\.\d{1,2})?$/.test(String(form.pricePerHour))) errors.pricePerHour = 'Use at most 2 decimal places.';
  return errors;
}

export default function AdminRooms() {
  const { admin } = useOutletContext();
  const toast = useToast();

  const [rooms, setRooms] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [banner, setBanner] = useState('');

  // modal state: null = closed, { mode: 'add' } or { mode: 'edit', room }
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  // Photos in the form, in display order (first is the cover). Saved ones have a url,
  // newly picked ones have a file and a local preview until they are uploaded on save.
  const [photos, setPhotos] = useState([]);
  // The hotel's amenities, and which of them are ticked for the room being edited.
  const [hotelAmenities, setHotelAmenities] = useState([]);
  const [amenityIds, setAmenityIds] = useState([]);

  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data, meta: m } = await request('/rooms', {
        query: { hotelId: admin.hotelId, page, limit: PAGE_SIZE },
      });
      setRooms((data ?? []).map(normalizeRoom));
      setMeta(m);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [admin.hotelId, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    request(`/hotels/${admin.hotelId}/amenities`, { query: { limit: 100 } })
      .then(({ data }) => setHotelAmenities(Array.isArray(data) ? data : []))
      .catch(() => setHotelAmenities([]));
  }, [admin.hotelId]);

  const toggleAmenity = (id) =>
    setAmenityIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  // Local previews are released when the form is closed or the page goes away.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), []);

  function resetPhotos(next) {
    photos.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
    setPhotos(next);
  }

  function pickPhotos(e) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    let error;
    const added = [];
    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) error = 'Only JPEG, PNG or WebP images are allowed.';
      else if (file.size > 5 * 1024 * 1024) error = `${file.name} is over 5 MB.`;
      else if (photos.length + added.length >= MAX_ROOM_IMAGES) error = `A room can have at most ${MAX_ROOM_IMAGES} photos.`;
      else added.push({ key: `new-${file.name}-${file.size}-${Math.random()}`, file, preview: URL.createObjectURL(file) });
    }
    setFieldErrors((fe) => ({ ...fe, photo: error }));
    if (added.length) setPhotos((list) => [...list, ...added]);
  }

  function removePhoto(index) {
    const gone = photos[index];
    if (gone.preview) URL.revokeObjectURL(gone.preview);
    setPhotos((list) => list.filter((_, i) => i !== index));
    setFieldErrors((fe) => ({ ...fe, photo: undefined }));
  }

  const makeCover = (index) => setPhotos((list) => [list[index], ...list.filter((_, i) => i !== index)]);

  function openAdd() {
    resetPhotos([]);
    setAmenityIds([]);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setEditor({ mode: 'add' });
  }

  function openEdit(room) {
    resetPhotos((room.images ?? []).map((url) => ({ key: url, url })));
    setAmenityIds((room.amenities ?? []).map((a) => a.amenityId));
    setForm({
      roomNumber: room.roomNumber,
      roomType: room.roomType,
      capacity: String(room.capacity),
      pricePerHour: String(room.pricePerHour),
      description: room.description ?? '',
    });
    setFieldErrors({});
    setEditor({ mode: 'edit', room });
  }

  const update = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setFieldErrors((fe) => ({ ...fe, [name]: undefined, _form: undefined }));
  };

  async function save(e) {
    e.preventDefault();
    const errors = validate(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    const payload = {
      roomNumber: form.roomNumber.trim(),
      roomType: form.roomType,
      capacity: Number(form.capacity),
      pricePerHour: Number(form.pricePerHour),
      description: form.description.trim(),
    };

    setSaving(true);
    try {
      let roomId;
      let savedImages = [];
      if (editor.mode === 'add') {
        const { data } = await request('/rooms', { method: 'POST', body: { ...payload, amenityIds } });
        roomId = data?.roomId;
        toast.success(`Room ${payload.roomNumber} added.`);
      } else {
        // only send fields that changed (API: all optional, at least one)
        const orig = editor.room;
        roomId = orig.roomId;
        savedImages = orig.images ?? [];
        const changed = Object.fromEntries(
          Object.entries(payload).filter(([k, v]) => String(v) !== String(orig[k] ?? ''))
        );
        // Saved photos that are still in the form, in their new order. New files get added after.
        const kept = photos.filter((p) => p.url).map((p) => p.url);
        const keptChanged = kept.join('|') !== savedImages.join('|');
        const oldIds = (orig.amenities ?? []).map((a) => a.amenityId).sort((a, b) => a - b).join(',');
        const amenitiesChanged = oldIds !== [...amenityIds].sort((a, b) => a - b).join(',');
        if (amenitiesChanged) changed.amenityIds = amenityIds;
        if (Object.keys(changed).length === 0 && !keptChanged && !photos.some((p) => p.file)) {
          toast.info('No changes to save.');
          setEditor(null);
          return;
        }
        if (keptChanged) changed.images = kept;
        if (Object.keys(changed).length > 0) {
          await request(`/rooms/${orig.roomId}`, { method: 'PUT', body: changed });
        }
        savedImages = kept;
        toast.success(`Room ${payload.roomNumber} updated.`);
      }

      const newFiles = photos.filter((p) => p.file);
      if (newFiles.length && roomId) {
        const urlFor = {};
        let failed = 0;
        for (const p of newFiles) {
          try {
            const room = await uploadRoomImage(roomId, p.file);
            urlFor[p.key] = room.images[room.images.length - 1];
            savedImages = room.images;
          } catch {
            failed += 1;
          }
        }
        if (failed) toast.error(`Room saved, but ${failed} photo${failed > 1 ? 's' : ''} did not upload.`);
        // Uploads land at the end, so put the photos back in the order the admin picked.
        const wanted = photos.map((p) => p.url ?? urlFor[p.key]).filter(Boolean);
        if (wanted.join('|') !== savedImages.join('|')) {
          try {
            await request(`/rooms/${roomId}`, { method: 'PUT', body: { images: wanted } });
          } catch {
            toast.error('Photos uploaded, but their order could not be saved.');
          }
        }
      }
      setEditor(null);
      load();
    } catch (err) {
      if (err.code === 'ROOM_NUMBER_EXISTS' || err.status === 409) {
        setFieldErrors({ roomNumber: err.fieldErrors.roomNumber ?? 'This room number already exists in your hotel.' });
      } else if (Object.keys(err.fieldErrors).length) {
        setFieldErrors(err.fieldErrors);
      } else {
        setFieldErrors({ _form: err.message });
      }
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setBanner('');
    try {
      await request(`/rooms/${toDelete.roomId}`, { method: 'DELETE' });
      toast.success(`Room ${toDelete.roomNumber} deleted.`);
      setToDelete(null);
      // go back a page if we just removed the last room on it
      if (rooms.length === 1 && page > 1) setPage((p) => p - 1);
      else load();
    } catch (err) {
      setToDelete(null);
      if (err.code === 'ROOM_HAS_UPCOMING_BOOKINGS') {
        setBanner(`Room ${toDelete.roomNumber} has upcoming bookings, so it can't be deleted yet. Cancel or complete those bookings first.`);
      } else {
        setBanner(err.message);
      }
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-bold">Rooms</h1>
            {meta?.totalItems !== undefined && (
              <span className="text-sm font-semibold text-gray-500">
                {meta.totalItems} {meta.totalItems === 1 ? 'room' : 'rooms'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Rooms guests can book. A room shows as available whenever it has no booking at that time.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="h-11 bg-blue-600 px-5 text-sm font-semibold uppercase tracking-wider text-white hover:bg-blue-700"
        >
          + Add room
        </button>
      </div>

      <div className="mb-4">
        <Alert type="error" onClose={() => setBanner('')}>{banner}</Alert>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        {loading ? (
          <LoadingBlock message="Loading rooms…" />
        ) : loadError ? (
          <div className="p-6">
            <Alert
              type="error"
              action={<button onClick={load} className="font-medium underline">Try again</button>}
            >
              {loadError}
            </Alert>
          </div>
        ) : rooms.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium text-gray-800">No rooms yet</p>
            <p className="mt-1 text-sm text-gray-500">Add your first room so guests can start booking.</p>
            <button onClick={openAdd} className="mt-4 text-sm font-medium text-blue-600 hover:underline">+ Add room</button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <table className="hidden w-full text-sm md:table">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Photo</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Capacity</th>
                  <th className="px-4 py-3">Price / hour</th>
                  <th className="px-4 py-3">Amenities</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rooms.map((r) => (
                  <tr key={r.roomId} className="hover:bg-gray-50">
                    <td className="px-4 py-2">
                      <RoomImage imageUrl={r.imageUrl} roomType={r.roomType} alt={`Room ${r.roomNumber}`}
                        className="h-12 w-20 rounded-md [&_svg]:h-5 [&_svg]:w-5 [&_span]:hidden" />
                    </td>
                    <td className="px-4 py-3 font-medium">{r.roomNumber}</td>
                    <td className="px-4 py-3">{r.roomType}</td>
                    <td className="px-4 py-3">{r.capacity} {r.capacity === 1 ? 'guest' : 'guests'}</td>
                    <td className="px-4 py-3">{formatPKR(r.pricePerHour)}</td>
                    <td className="px-4 py-3 text-gray-600">{(r.amenities ?? []).length}</td>
                    <td className="max-w-xs truncate px-4 py-3 text-gray-500">{r.description || '—'}</td>
                    <td className="space-x-3 px-4 py-3 text-right">
                      <button onClick={() => openEdit(r)} className="font-medium text-blue-600 hover:underline">Edit</button>
                      <button onClick={() => setToDelete(r)} className="font-medium text-red-600 hover:underline">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile cards */}
            <ul className="divide-y divide-gray-100 md:hidden">
              {rooms.map((r) => (
                <li key={r.roomId} className="flex items-center justify-between gap-3 p-4">
                  <RoomImage imageUrl={r.imageUrl} roomType={r.roomType} alt={`Room ${r.roomNumber}`}
                    className="h-14 w-20 shrink-0 rounded-md [&_svg]:h-5 [&_svg]:w-5 [&_span]:hidden" />
                  <div className="flex-1">
                    <p className="font-medium">{r.roomNumber} <span className="font-normal text-gray-500">{r.roomType}</span></p>
                    <p className="text-sm text-gray-500">Capacity {r.capacity} · {formatPKR(r.pricePerHour)} / h</p>
                  </div>
                  <div className="flex gap-3 text-sm">
                    <button onClick={() => openEdit(r)} className="font-medium text-blue-600">Edit</button>
                    <button onClick={() => setToDelete(r)} className="font-medium text-red-600">Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Pagination meta={meta} onPage={setPage} />

      {/* Add / edit room modal */}
      <Modal
        open={!!editor}
        busy={saving}
        title={editor?.mode === 'edit' ? `Edit room ${editor.room.roomNumber}` : 'Add room'}
        onClose={() => setEditor(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditor(null)} disabled={saving}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              Cancel
            </button>
            <LoadingButton type="submit" form="room-form" loading={saving} loadingText="Saving…"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              {editor?.mode === 'edit' ? 'Save changes' : 'Add room'}
            </LoadingButton>
          </>
        }
      >
        <form id="room-form" onSubmit={save} noValidate className="space-y-4">
          <Alert type="error">{fieldErrors._form}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="roomNumber" className="mb-1 block text-sm text-gray-600">Room number</label>
              <input id="roomNumber" name="roomNumber" value={form.roomNumber} onChange={update} maxLength={20}
                placeholder="e.g. 101A" className={inputCls} aria-invalid={!!fieldErrors.roomNumber} />
              <FieldError>{fieldErrors.roomNumber}</FieldError>
            </div>
            <div>
              <label htmlFor="roomType" className="mb-1 block text-sm text-gray-600">Room type</label>
              <select id="roomType" name="roomType" value={form.roomType} onChange={update} className={inputCls}>
                {ROOM_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <FieldError>{fieldErrors.roomType}</FieldError>
            </div>
            <div>
              <label htmlFor="capacity" className="mb-1 block text-sm text-gray-600">Capacity (guests)</label>
              <input id="capacity" name="capacity" type="number" min="1" step="1" value={form.capacity} onChange={update}
                className={inputCls} aria-invalid={!!fieldErrors.capacity} />
              <FieldError>{fieldErrors.capacity}</FieldError>
            </div>
            <div>
              <label htmlFor="pricePerHour" className="mb-1 block text-sm text-gray-600">Price per hour (PKR)</label>
              <input id="pricePerHour" name="pricePerHour" type="number" min="0.01" step="0.01" value={form.pricePerHour}
                onChange={update} placeholder="1500.00" className={inputCls} aria-invalid={!!fieldErrors.pricePerHour} />
              <FieldError>{fieldErrors.pricePerHour}</FieldError>
            </div>
          </div>
          <div>
            <label htmlFor="description" className="mb-1 block text-sm text-gray-600">Description (optional)</label>
            <textarea id="description" name="description" rows={3} value={form.description} onChange={update}
              placeholder="Sea-facing double room." className={inputCls} />
          </div>
          {hotelAmenities.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-sm text-gray-600">Amenities in this room</legend>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {hotelAmenities.map((a) => {
                  const id = a.amenityId ?? a.amenity_id;
                  return (
                    <label key={id} className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={amenityIds.includes(id)}
                        onChange={() => toggleAmenity(id)}
                        className="h-4 w-4 rounded border-gray-300"
                      />
                      {a.name}
                    </label>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-gray-500">Cheaper rooms usually offer fewer, like no pool or spa.</p>
            </fieldset>
          )}
          <div>
            <span className="mb-1 block text-sm text-gray-600">Photos (optional, up to {MAX_ROOM_IMAGES})</span>
            {photos.length > 0 && (
              <ul className="mb-2 grid grid-cols-3 gap-2">
                {photos.map((p, i) => (
                  <li key={p.key} className="relative">
                    {p.preview ? (
                      <img src={p.preview} alt={`New photo ${i + 1}`} className="h-20 w-full rounded-md object-cover" />
                    ) : (
                      <RoomImage imageUrl={p.url} roomType={form.roomType} alt={`Photo ${i + 1}`} className="h-20 w-full rounded-md" />
                    )}
                    {i === 0 ? (
                      <span className="absolute left-1 top-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">Cover</span>
                    ) : (
                      <button type="button" onClick={() => makeCover(i)}
                        className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-black/80">
                        Make cover
                      </button>
                    )}
                    <button type="button" onClick={() => removePhoto(i)} aria-label={`Remove photo ${i + 1}`}
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-black/60 text-xs text-white hover:bg-red-600">
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {photos.length < MAX_ROOM_IMAGES && (
              <label htmlFor="room-photos" className="inline-block cursor-pointer rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
                {photos.length ? 'Add more photos' : 'Choose photos'}
              </label>
            )}
            <input id="room-photos" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={pickPhotos} className="sr-only" />
            <p className="mt-1 text-xs text-gray-500">JPEG, PNG or WebP, up to 5 MB each. The cover shows first.</p>
            <FieldError>{fieldErrors.photo}</FieldError>
          </div>
          <p className="text-xs text-gray-500">
            Room number must be unique within the hotel. Changing the price only affects new bookings.
          </p>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!toDelete}
        busy={deleting}
        title={`Delete room ${toDelete?.roomNumber ?? ''}?`}
        onClose={() => setToDelete(null)}
        maxWidth="max-w-md"
        footer={
          <>
            <button onClick={() => setToDelete(null)} disabled={deleting}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              Keep room
            </button>
            <LoadingButton onClick={confirmDelete} loading={deleting} loadingText="Deleting…"
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              Delete room
            </LoadingButton>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Guests will no longer see this room. Past bookings are kept. A room with upcoming bookings can't be deleted.
        </p>
      </Modal>
    </section>
  );
}
