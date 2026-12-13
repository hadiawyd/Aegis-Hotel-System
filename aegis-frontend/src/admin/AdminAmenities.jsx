import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { request } from '../lib/apiClient';
import Modal from '../components/ui/Modal';
import Alert, { FieldError } from '../components/ui/Alert';
import { LoadingBlock, LoadingButton } from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';
import {
  EMPTY_AMENITY,
  ICON_PREFIX,
  amenityPayload,
  changedAmenityFields,
  normalizeAmenity,
  validateAmenityForm,
} from './amenityForm';

// SCRUM-58 — Admin Amenities page.
// API: GET /hotels/{hotelId}/amenities, POST /hotels/{hotelId}/amenities,
//      PUT /amenities/{amenityId}, DELETE /amenities/{amenityId} (soft delete).
// Amenities belong to the hotel, so every room in it shows the same list.

const inputCls = 'w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none';

/** The icon, or the first letter when there is no icon or it fails to load. */
function AmenityIcon({ url, name }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  if (url && !broken) {
    return <img src={url} alt="" onError={() => setBroken(true)} className="h-8 w-8 shrink-0 rounded object-contain" />;
  }
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue-50 text-sm font-semibold text-blue-700">
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

export default function AdminAmenities() {
  const { admin } = useOutletContext();
  const toast = useToast();

  const [amenities, setAmenities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // null = closed, { mode: 'add' } or { mode: 'edit', amenity }
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(EMPTY_AMENITY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await request(`/hotels/${admin.hotelId}/amenities`, { query: { limit: 100 } });
      const list = (Array.isArray(data) ? data : data?.amenities ?? []).map(normalizeAmenity);
      setAmenities(list.sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [admin.hotelId]);

  useEffect(() => {
    load();
  }, [load]);

  function openAdd() {
    setForm(EMPTY_AMENITY);
    setErrors({});
    setEditor({ mode: 'add' });
  }

  function openEdit(amenity) {
    setForm({ name: amenity.name, description: amenity.description ?? '', iconUrl: amenity.iconUrl ?? '' });
    setErrors({});
    setEditor({ mode: 'edit', amenity });
  }

  const update = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined, _form: undefined }));
  };

  async function save(e) {
    e.preventDefault();
    const selfId = editor.mode === 'edit' ? editor.amenity.amenityId : null;
    const found = validateAmenityForm(form, amenities, selfId);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      if (editor.mode === 'add') {
        const body = amenityPayload(form);
        await request(`/hotels/${admin.hotelId}/amenities`, { method: 'POST', body });
        toast.success(`${body.name} added.`);
      } else {
        const body = changedAmenityFields(form, editor.amenity);
        if (Object.keys(body).length === 0) {
          toast.info('No changes to save.');
          setEditor(null);
          return;
        }
        await request(`/amenities/${selfId}`, { method: 'PUT', body });
        toast.success(`${form.name.trim()} updated.`);
      }
      setEditor(null);
      load();
    } catch (err) {
      if (err.status === 409) {
        setErrors({ name: err.fieldErrors.name ?? 'Your hotel already has an amenity with this name.' });
      } else if (Object.keys(err.fieldErrors).length) {
        setErrors(err.fieldErrors);
      } else {
        setErrors({ _form: err.message });
      }
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await request(`/amenities/${toDelete.amenityId}`, { method: 'DELETE' });
      toast.success(`${toDelete.name} removed.`);
      setToDelete(null);
      load();
    } catch (err) {
      toast.error(err.message);
      setToDelete(null);
      if (err.status === 404) load(); // someone else already removed it
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Amenities</h1>
          <p className="text-sm text-gray-500">Facilities guests see on every room and on your hotel page.</p>
        </div>
        <button onClick={openAdd} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          + Add amenity
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        {loading ? (
          <LoadingBlock message="Loading amenities…" />
        ) : loadError ? (
          <div className="p-6">
            <Alert type="error" action={<button onClick={load} className="font-medium underline">Try again</button>}>
              {loadError}
            </Alert>
          </div>
        ) : amenities.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium text-gray-800">No amenities yet</p>
            <p className="mt-1 text-sm text-gray-500">Add Wi-Fi, parking, a pool and so on, so guests know what you offer.</p>
            <button onClick={openAdd} className="mt-4 text-sm font-medium text-blue-600 hover:underline">+ Add amenity</button>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {amenities.map((a) => (
              <li key={a.amenityId} className="flex items-center gap-4 p-4">
                <AmenityIcon url={a.iconUrl} name={a.name} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900">{a.name}</p>
                  <p className="truncate text-sm text-gray-500">{a.description || 'No description'}</p>
                </div>
                <div className="flex shrink-0 gap-3 text-sm">
                  <button onClick={() => openEdit(a)} className="font-medium text-blue-600 hover:underline">Edit</button>
                  <button onClick={() => setToDelete(a)} className="font-medium text-red-600 hover:underline">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add / edit */}
      <Modal
        open={!!editor}
        busy={saving}
        title={editor?.mode === 'edit' ? `Edit ${editor.amenity.name}` : 'Add amenity'}
        onClose={() => setEditor(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditor(null)} disabled={saving}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              Cancel
            </button>
            <LoadingButton type="submit" form="amenity-form" loading={saving} loadingText="Saving…"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              {editor?.mode === 'edit' ? 'Save changes' : 'Add amenity'}
            </LoadingButton>
          </>
        }
      >
        <form id="amenity-form" onSubmit={save} noValidate className="space-y-4">
          <Alert type="error">{errors._form}</Alert>
          <div>
            <label htmlFor="amenity-name" className="mb-1 block text-sm text-gray-600">Name</label>
            <input id="amenity-name" name="name" value={form.name} onChange={update} maxLength={100}
              placeholder="e.g. Free Wi-Fi" className={inputCls} aria-invalid={!!errors.name} />
            <FieldError>{errors.name}</FieldError>
          </div>
          <div>
            <label htmlFor="amenity-description" className="mb-1 block text-sm text-gray-600">Description (optional)</label>
            <textarea id="amenity-description" name="description" rows={2} value={form.description} onChange={update}
              placeholder="High-speed Wi-Fi in all rooms." className={inputCls} />
            <FieldError>{errors.description}</FieldError>
          </div>
          <div>
            <label htmlFor="amenity-iconUrl" className="mb-1 block text-sm text-gray-600">Icon URL (optional)</label>
            <div className="flex items-center gap-3">
              <AmenityIcon url={form.iconUrl.trim().startsWith(ICON_PREFIX) ? form.iconUrl.trim() : ''} name={form.name} />
              <input id="amenity-iconUrl" name="iconUrl" value={form.iconUrl} onChange={update} maxLength={255}
                placeholder={`${ICON_PREFIX}wifi.svg`} className={inputCls} aria-invalid={!!errors.iconUrl} />
            </div>
            <FieldError>{errors.iconUrl}</FieldError>
            {!errors.iconUrl && (
              <p className="mt-1 text-xs text-gray-500">Must start with <code>{ICON_PREFIX}</code></p>
            )}
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!toDelete}
        busy={deleting}
        maxWidth="max-w-md"
        title={`Delete ${toDelete?.name ?? 'amenity'}?`}
        onClose={() => setToDelete(null)}
        footer={
          <>
            <button onClick={() => setToDelete(null)} disabled={deleting}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              Keep amenity
            </button>
            <LoadingButton onClick={confirmDelete} loading={deleting} loadingText="Deleting…"
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              Delete amenity
            </LoadingButton>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Guests will no longer see it on your rooms or hotel page. You can add it again later with the same name.
        </p>
      </Modal>
    </section>
  );
}
